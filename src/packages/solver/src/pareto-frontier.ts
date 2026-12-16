/**
 * Bi-Objective Cost-vs-Enjoyment Pareto Frontier Sweeper for Utility v3.
 * Pure TypeScript — zero Node/DOM/framework dependencies.
 *
 * Preserves Bellman exactness in solveDagDp by sweeping scalar cost multiplier alpha
 * over purely additive DP weights, applying 1-pass chordal refinement for >12% cost gaps,
 * filtering dominated points strictly on (totalCostCents, enjoymentUtils), and applying
 * exact outer quadratic soft-budget curvature:
 *   V_curved(x) = netUtilityDollars - kappa * max(0, C(x) - C_soft)^2
 */

import { solveDagDp, type DagDpOptions, type SolverGraph } from './dag-dp.js';
import type { SolveResult, TripSpec } from './types.js';
import {
  DEFAULT_UTILITY_V3_PARAMS,
  resolveUtilityV3Params,
  type UtilityV3Breakdown,
} from './utility-v3.js';

export const DEFAULT_PARETO_ALPHA_GRID: readonly number[] = Object.freeze([
  0.45, 0.65, 0.85, 1.0, 1.25, 1.6, 2.1, 3.0, 4.5,
]);

export const DEFAULT_CHORDAL_COST_GAP_THRESHOLD = 0.12;

export interface ParetoPointV3<TItinerary = SolveResult> {
  readonly alpha: number;
  readonly totalCostCents: number;
  readonly enjoymentUtils: number;
  /** Unscaled net utility: lambda * E(x) - FrictionDollars(x) - C(x) */
  readonly netUtilityDollars: number;
  /** Soft-budget curved value: netUtilityDollars - kappa * max(0, C - C_soft)^2 */
  readonly curvedUtilityDollars?: number;
  readonly signature?: string;
  readonly itinerary: TItinerary;
  readonly breakdown: UtilityV3Breakdown;
}

export interface ParetoFrontierResultV3<TItinerary = SolveResult> {
  readonly frontier: readonly ParetoPointV3<TItinerary>[];
  readonly budgetOptimal: ParetoPointV3<TItinerary> | null;
  readonly tradeOffs: readonly string[];
  readonly evaluatedAlphas: readonly number[];
}

export interface ParetoSweepExtraOptions {
  readonly alphaGrid?: readonly number[];
  readonly chordalRefinementThreshold?: number;
}

const EPS = 1e-9;

/**
 * Builds a canonical itinerary deduplication signature from city sequence,
 * stay night allocations, and selected hotel keys.
 */
export function canonicalItinerarySignature<TItinerary>(
  point: ParetoPointV3<TItinerary>
): string {
  if (point.signature !== undefined && point.signature.length > 0) {
    return point.signature;
  }
  if (point.breakdown.stops.length > 0) {
    return point.breakdown.stops
      .map((s) => `${s.cityId}:${String(s.nights)}:${s.selectedHotelKey ?? 'default'}`)
      .join('|');
  }
  return `${String(point.totalCostCents)}|${point.enjoymentUtils.toFixed(6)}`;
}

function deduplicateAndFilterFrontier<TItinerary>(
  candidates: readonly ParetoPointV3<TItinerary>[]
): ParetoPointV3<TItinerary>[] {
  const bySignature = new Map<string, ParetoPointV3<TItinerary>>();

  for (const pt of candidates) {
    const sig = canonicalItinerarySignature(pt);
    const existing = bySignature.get(sig);
    if (
      existing === undefined ||
      pt.enjoymentUtils > existing.enjoymentUtils + EPS ||
      (Math.abs(pt.enjoymentUtils - existing.enjoymentUtils) <= EPS &&
        pt.totalCostCents < existing.totalCostCents)
    ) {
      bySignature.set(sig, { ...pt, signature: sig });
    }
  }

  const unique = Array.from(bySignature.values());

  // Strict non-dominance filter on (totalCostCents ASC, enjoymentUtils DESC)
  const nonDominated = unique.filter((ptA, idxA) => {
    for (let idxB = 0; idxB < unique.length; idxB += 1) {
      if (idxA === idxB) {
        continue;
      }
      const ptB = unique[idxB];
      if (ptB === undefined) {
        continue;
      }
      const costLe = ptB.totalCostCents <= ptA.totalCostCents;
      const enjoyGe = ptB.enjoymentUtils >= ptA.enjoymentUtils - EPS;
      const strictlyBetter =
        ptB.totalCostCents < ptA.totalCostCents ||
        ptB.enjoymentUtils > ptA.enjoymentUtils + EPS;
      if (costLe && enjoyGe && strictlyBetter) {
        return false;
      }
    }
    return true;
  });

  // Sort by totalCostCents ASC, tie-break by enjoymentUtils DESC
  nonDominated.sort((a, b) => {
    const costDiff = a.totalCostCents - b.totalCostCents;
    if (costDiff !== 0) {
      return costDiff;
    }
    return b.enjoymentUtils - a.enjoymentUtils;
  });

  // Guard against equal-cost ties: keep strictly highest enjoyment for any identical cost
  const strictlySorted: ParetoPointV3<TItinerary>[] = [];
  for (const pt of nonDominated) {
    const prev = strictlySorted[strictlySorted.length - 1];
    if (prev !== undefined && prev.totalCostCents === pt.totalCostCents) {
      continue;
    }
    strictlySorted.push(pt);
  }

  return strictlySorted;
}

function buildTradeOffStrings<TItinerary>(
  frontier: readonly ParetoPointV3<TItinerary>[]
): string[] {
  const tradeOffs: string[] = [];
  for (let i = 1; i < frontier.length; i += 1) {
    const prev = frontier[i - 1];
    const curr = frontier[i];
    if (prev === undefined || curr === undefined) {
      continue;
    }
    const deltaCostUsd = (curr.totalCostCents - prev.totalCostCents) / 100;
    const deltaUtils = curr.enjoymentUtils - prev.enjoymentUtils;
    const dollarsPerUtil = deltaUtils > EPS ? deltaCostUsd / deltaUtils : 0;

    const prevHotels = prev.breakdown.stops.map((s) => s.selectedHotelKey ?? 'default').join('/');
    const currHotels = curr.breakdown.stops.map((s) => s.selectedHotelKey ?? 'default').join('/');
    const prevRoute = prev.breakdown.stops.map((s) => `${s.cityId}(${String(s.nights)}n)`).join(' -> ');
    const currRoute = curr.breakdown.stops.map((s) => `${s.cityId}(${String(s.nights)}n)`).join(' -> ');

    const detail =
      prevRoute !== currRoute
        ? `route shift (${currRoute})`
        : prevHotels !== currHotels
          ? `hotel upgrade (${currHotels})`
          : 'allocation refinement';

    tradeOffs.push(
      `+$${Math.round(deltaCostUsd)} for +${deltaUtils.toFixed(1)} utils ($${dollarsPerUtil.toFixed(1)}/util) via ${detail}`
    );
  }
  return tradeOffs;
}

/**
 * Extracts the bi-objective (Cost, Enjoyment) Pareto frontier via alpha sweep +
 * 1-pass chordal refinement (when adjacent relative cost delta > 12%), deduplicates
 * by canonical itinerary signature, filters dominated points strictly, and applies
 * exact outer quadratic soft-budget curvature to select budgetOptimal.
 */
export function solveParetoFrontierV3<TInput, TItinerary = SolveResult>(
  input: TInput,
  solveFn: (input: TInput, alpha: number) => ParetoPointV3<TItinerary> | null,
  softBudgetCents?: number,
  kappa: number = DEFAULT_UTILITY_V3_PARAMS.kappa,
  extraOptions: ParetoSweepExtraOptions = {}
): ParetoFrontierResultV3<TItinerary> {
  const alphaGrid = extraOptions.alphaGrid ?? DEFAULT_PARETO_ALPHA_GRID;
  const gapThreshold =
    extraOptions.chordalRefinementThreshold ?? DEFAULT_CHORDAL_COST_GAP_THRESHOLD;

  const candidates: ParetoPointV3<TItinerary>[] = [];
  const evaluatedAlphas: number[] = [];
  const seenAlphas = new Set<string>();

  function probeAlpha(alpha: number): void {
    if (!Number.isFinite(alpha) || alpha <= 0) {
      return;
    }
    const key = alpha.toFixed(6);
    if (seenAlphas.has(key)) {
      return;
    }
    seenAlphas.add(key);
    evaluatedAlphas.push(alpha);
    const pt = solveFn(input, alpha);
    if (pt !== null) {
      candidates.push(pt);
    }
  }

  for (const alpha of alphaGrid) {
    probeAlpha(alpha);
  }

  const initialFrontier = deduplicateAndFilterFrontier(candidates);

  // 1-pass chordal refinement for adjacent frontier gaps exceeding relative cost threshold (default 12%)
  if (initialFrontier.length >= 2) {
    for (let i = 1; i < initialFrontier.length; i += 1) {
      const ptA = initialFrontier[i - 1];
      const ptB = initialFrontier[i];
      if (ptA === undefined || ptB === undefined) {
        continue;
      }
      const relCostDelta =
        ptA.totalCostCents > 0
          ? (ptB.totalCostCents - ptA.totalCostCents) / ptA.totalCostCents
          : ptB.totalCostCents > 0
            ? 1
            : 0;
      if (relCostDelta <= gapThreshold) {
        continue;
      }

      const deltaCostDollars = (ptB.totalCostCents - ptA.totalCostCents) / 100;
      let chordAlpha =
        deltaCostDollars > EPS
          ? 1 + (ptB.netUtilityDollars - ptA.netUtilityDollars) / deltaCostDollars
          : (ptA.alpha + ptB.alpha) / 2;

      const lowAlpha = Math.min(ptA.alpha, ptB.alpha);
      const highAlpha = Math.max(ptA.alpha, ptB.alpha);
      if (
        !Number.isFinite(chordAlpha) ||
        chordAlpha <= 0 ||
        seenAlphas.has(chordAlpha.toFixed(6))
      ) {
        chordAlpha = (lowAlpha + highAlpha) / 2;
      }

      probeAlpha(chordAlpha);
    }
  }

  const finalFrontierRaw = deduplicateAndFilterFrontier(candidates);

  // Score outer quadratic soft budget curvature V_curved(x) = netUtilityDollars - kappa * max(0, C - C_soft)^2
  const scoredFrontier: ParetoPointV3<TItinerary>[] = finalFrontierRaw.map((pt) => {
    const costDollars = pt.totalCostCents / 100;
    const overage =
      softBudgetCents !== undefined
        ? Math.max(0, costDollars - softBudgetCents / 100)
        : 0;
    const curvedUtilityDollars = pt.netUtilityDollars - kappa * overage * overage;
    return {
      ...pt,
      curvedUtilityDollars,
    };
  });

  let budgetOptimal: ParetoPointV3<TItinerary> | null = null;
  let bestScore = -Infinity;

  for (const pt of scoredFrontier) {
    const score = pt.curvedUtilityDollars ?? pt.netUtilityDollars;
    if (
      budgetOptimal === null ||
      score > bestScore + EPS ||
      (Math.abs(score - bestScore) <= EPS && pt.totalCostCents < budgetOptimal.totalCostCents)
    ) {
      bestScore = score;
      budgetOptimal = pt;
    }
  }

  const tradeOffs = buildTradeOffStrings(scoredFrontier);

  return {
    frontier: scoredFrontier,
    budgetOptimal,
    tradeOffs,
    evaluatedAlphas,
  };
}

/**
 * Convenience entry point wiring Utility v3 solveDagDp directly into solveParetoFrontierV3.
 */
export function solveTripParetoFrontierV3(
  spec: TripSpec,
  graph: SolverGraph,
  options: DagDpOptions = {},
  extraOptions: ParetoSweepExtraOptions = {}
): ParetoFrontierResultV3<SolveResult> {
  const params = resolveUtilityV3Params(options.utilityV3Params);
  const softBudgetCents = options.softBudgetCents;

  return solveParetoFrontierV3<{ spec: TripSpec; graph: SolverGraph }, SolveResult>(
    { spec, graph },
    (input, alpha) => {
      const results = solveDagDp(input.spec, input.graph, {
        ...options,
        utilityVersion: 'v3',
        utilityV3Params: params,
        costMultiplierAlpha: alpha,
        maxResults: Math.max(1, options.maxResults ?? 5),
      });
      const top = results[0];
      if (top === undefined || top.utilityV3Breakdown === undefined) {
        return null;
      }
      const b = top.utilityV3Breakdown;
      return {
        alpha,
        totalCostCents: b.totalCashCostCents,
        enjoymentUtils: b.enjoymentUtils,
        netUtilityDollars: b.netUtilityDollars,
        itinerary: top,
        breakdown: b,
      };
    },
    softBudgetCents,
    params.kappa,
    extraOptions
  );
}
