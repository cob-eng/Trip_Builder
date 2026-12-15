import { solveDagDp, type SolverGraph } from './dag-dp.js';
import type {
  ExtensionMarginal,
  GiveUp,
  SolveResult,
  TripSpec,
  UtilityConfig,
} from './types.js';
import { TUNED_UTILITY_CONFIG } from './utility.js';

export interface ExtensionMarginalsOptions {
  /**
   * Optional set of departure dates over which BOTH bestWithout and bestWith
   * are jointly re-optimized (dates x allocations x ordering x gateways).
   * Defaults to [spec.startDate].
   */
  readonly candidateStartDates?: readonly string[];
  /** Optional explicit list of candidate extension city IDs to evaluate */
  readonly extensionCityIds?: readonly string[];
  /** Beam width passed to solveDagDp (default 200) */
  readonly beamWidth?: number;
}

export interface InfeasibleExtension {
  readonly cityId: string;
  readonly cityName: string;
  readonly reason: string;
}

export interface ExtensionMarginalsReport {
  readonly baseline: SolveResult;
  readonly marginals: readonly ExtensionMarginal[];
  readonly infeasibleExtensions: readonly InfeasibleExtension[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function solveBestAcrossDates(
  spec: TripSpec,
  graph: SolverGraph,
  config: UtilityConfig,
  startDates: readonly string[],
  beamWidth: number
): SolveResult | undefined {
  let best: SolveResult | undefined;
  for (const startDate of startDates) {
    const datedSpec: TripSpec = { ...spec, startDate };
    const results = solveDagDp(datedSpec, graph, {
      config,
      beamWidth,
      maxResults: 1,
    });
    const top = results[0];
    if (top === undefined) {
      continue;
    }
    if (best === undefined || top.valueUsd > best.valueUsd) {
      best = top;
    }
  }
  return best;
}

/**
 * Computes explicit night-allocation give-ups between baseline (without extension)
 * and re-optimized itinerary (with extension), e.g.:
 *   "takes 2n from Lisbon (6->4)"
 */
export function computeNightGiveUps(
  bestWithout: SolveResult,
  bestWith: SolveResult
): GiveUp[] {
  const newNightsByCity = new Map<string, number>();
  for (const s of bestWith.stops) {
    newNightsByCity.set(s.cityId, s.nights);
  }

  const giveUps: GiveUp[] = [];
  for (const baseStop of bestWithout.stops) {
    const newNights = newNightsByCity.get(baseStop.cityId) ?? 0;
    const deltaNights = newNights - baseStop.nights;
    if (deltaNights === 0) {
      continue;
    }
    const description =
      deltaNights < 0
        ? `takes ${String(Math.abs(deltaNights))}n from ${baseStop.cityName} (${String(baseStop.nights)}->${String(newNights)})`
        : `adds ${String(deltaNights)}n to ${baseStop.cityName} (${String(baseStop.nights)}->${String(newNights)})`;

    giveUps.push({
      cityId: baseStop.cityId,
      cityName: baseStop.cityName,
      baselineNights: baseStop.nights,
      newNights,
      deltaNights,
      description,
    });
  }

  return giveUps;
}

/**
 * Computes true re-optimized extension marginals:
 *   marginalCostUsd  = bestWith.totalCostUsd - bestWithout.totalCostUsd
 *   marginalValueUsd = bestWith.valueUsd - bestWithout.valueUsd
 *
 * Both bestWithout and bestWith are fully re-optimized over dates, night allocations,
 * stop orderings, and gateways, catching asymmetric return-hop spikes and hotel deltas
 * that naive outbound-hop pricing misses.
 */
export function computeExtensionMarginals(
  spec: TripSpec,
  graph: SolverGraph,
  config: UtilityConfig = TUNED_UTILITY_CONFIG,
  options: ExtensionMarginalsOptions = {}
): ExtensionMarginalsReport {
  const startDates =
    options.candidateStartDates !== undefined && options.candidateStartDates.length > 0
      ? options.candidateStartDates
      : [spec.startDate];
  const beamWidth = options.beamWidth ?? 200;

  const effectiveAnchorIds =
    spec.anchorIds.length > 0
      ? spec.anchorIds
      : graph.cities.filter((c) => c.isAnchor).map((c) => c.id);
  const anchorSet = new Set<string>(effectiveAnchorIds);
  const existingIncludeSet = new Set<string>(spec.mustIncludeIds ?? []);
  const existingExcludeSet = new Set<string>(spec.mustExcludeIds ?? []);

  const explicitExtIds = options.extensionCityIds;
  const candidateExtensions =
    explicitExtIds !== undefined
      ? graph.cities.filter((c) => explicitExtIds.includes(c.id))
      : graph.cities.filter(
          (c) =>
            !anchorSet.has(c.id) &&
            !existingIncludeSet.has(c.id) &&
            !existingExcludeSet.has(c.id)
        );

  const allCandidateIds = candidateExtensions.map((c) => c.id);

  // 1. Solve anchors-only baseline (bestWithout) across all candidate dates
  const baselineSpec: TripSpec = {
    ...spec,
    maxExtensions: 0,
    mustExcludeIds: Array.from(new Set([...existingExcludeSet, ...allCandidateIds])),
  };
  const baseline = solveBestAcrossDates(
    baselineSpec,
    graph,
    config,
    startDates,
    beamWidth
  );
  if (baseline === undefined) {
    throw new Error(
      'computeExtensionMarginals: no feasible anchors-only baseline itinerary found'
    );
  }

  const marginals: ExtensionMarginal[] = [];
  const infeasibleExtensions: InfeasibleExtension[] = [];

  // 2. For each extension candidate, fully re-optimize bestWith
  for (const ext of candidateExtensions) {
    const otherCandidateIds = allCandidateIds.filter((id) => id !== ext.id);
    const withSpec: TripSpec = {
      ...spec,
      maxExtensions: Math.max(1, spec.maxExtensions),
      mustIncludeIds: Array.from(new Set([...existingIncludeSet, ext.id])),
      mustExcludeIds: Array.from(new Set([...existingExcludeSet, ...otherCandidateIds])),
    };

    const bestWith = solveBestAcrossDates(
      withSpec,
      graph,
      config,
      startDates,
      beamWidth
    );

    if (bestWith === undefined) {
      infeasibleExtensions.push({
        cityId: ext.id,
        cityName: ext.name,
        reason: 'No feasible itinerary satisfies night floors and dated arcs with this extension',
      });
      continue;
    }

    const giveUps = computeNightGiveUps(baseline, bestWith);

    marginals.push({
      extensionCityId: ext.id,
      extensionCityName: ext.name,
      bestWith,
      bestWithout: baseline,
      marginalCostUsd: round2(bestWith.totalCostUsd - baseline.totalCostUsd),
      marginalValueUsd: round2(bestWith.valueUsd - baseline.valueUsd),
      marginalUtils: round2(bestWith.utils - baseline.utils),
      marginalDoorHours: round2(bestWith.doorHours - baseline.doorHours),
      giveUps,
    });
  }

  // Sort by highest marginalValueUsd first
  marginals.sort((a, b) => b.marginalValueUsd - a.marginalValueUsd);

  return {
    baseline,
    marginals,
    infeasibleExtensions,
  };
}
