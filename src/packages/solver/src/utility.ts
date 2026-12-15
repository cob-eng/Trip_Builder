import type {
  PacePreset,
  SatiationForm,
  UtilityBreakdown,
  UtilityConfig,
} from './types.js';

/**
 * Tuned utility v2 coefficients (UTILITY_TUNING_STATS.md, seed 20261215).
 * Display-rounded canonical defaults.
 */
export const TUNED_UTILITY_CONFIG: Readonly<UtilityConfig> = Object.freeze({
  lambdaUsdPerUtil: 66,
  varietyB2: 1.14,
  varietyDecay: 0.48,
  hopPenaltyUsd: 241,
  anchorDepthWeight: 1.59,
  tauScale: 1.29,
  routePriorWeight: 1.51,
  frictionUsdPerHour: 34,
  satiationForm: 'normalized_exp',
});

/**
 * Exact unrounded tuned coefficients matching verify_utility_parity.py & china-rankings.csv.
 */
export const TUNED_UTILITY_CONFIG_EXACT: Readonly<UtilityConfig> = Object.freeze({
  lambdaUsdPerUtil: 65.55,
  varietyB2: 1.14,
  varietyDecay: 0.48,
  hopPenaltyUsd: 240.6,
  anchorDepthWeight: 1.59,
  tauScale: 1.29,
  routePriorWeight: 1.51,
  frictionUsdPerHour: 34.3,
  satiationForm: 'normalized_exp',
});

export interface PaceMultipliers {
  readonly varietyScale: number;
  readonly muScale: number;
  readonly anchorDepthScale: number;
}

export const PACE_PRESET_MULTIPLIERS: Readonly<Record<PacePreset, PaceMultipliers>> =
  Object.freeze({
    slow: Object.freeze({
      varietyScale: 0.45,
      muScale: 1.4,
      anchorDepthScale: 1.7,
    }),
    balanced: Object.freeze({
      varietyScale: 1.0,
      muScale: 1.0,
      anchorDepthScale: 1.0,
    }),
    fast: Object.freeze({
      varietyScale: 1.5,
      muScale: 0.6,
      anchorDepthScale: 0.6,
    }),
  });

/**
 * Returns a new UtilityConfig with pace preset applied.
 * Invariant: NEVER mutates input config and NEVER modifies tauScale.
 */
export function applyPacePreset(
  config: UtilityConfig,
  pace: PacePreset
): UtilityConfig {
  const m = PACE_PRESET_MULTIPLIERS[pace];
  return {
    ...config,
    varietyB2: config.varietyB2 * m.varietyScale,
    hopPenaltyUsd: config.hopPenaltyUsd * m.muScale,
    anchorDepthWeight: config.anchorDepthWeight * m.anchorDepthScale,
    // Explicitly preserve tauScale untouched
    tauScale: config.tauScale,
  };
}

/**
 * Per-city concave satiation utility for staying `nights` nights.
 * - 'normalized_exp': A_i * (1 - exp(-n / tau')) / (1 - exp(-1 / tau'))  (first night = A_i utils)
 * - 'asymptotic_exp': A_i * tau' * (1 - exp(-n / tau'))
 */
export function citySatiationUtils(
  qualityA: number,
  tau: number,
  nights: number,
  tauScale: number,
  form: SatiationForm = 'normalized_exp'
): number {
  if (nights <= 0) {
    return 0;
  }
  const tauPrime = tau * tauScale;
  if (!Number.isFinite(tauPrime) || tauPrime <= 0) {
    throw new RangeError(`tau * tauScale must be > 0, received ${String(tauPrime)}`);
  }

  if (form === 'asymptotic_exp') {
    return qualityA * tauPrime * (1 - Math.exp(-nights / tauPrime));
  }

  const denom = 1 - Math.exp(-1 / tauPrime);
  return (qualityA * (1 - Math.exp(-nights / tauPrime))) / denom;
}

/**
 * Geometric variety bonus across stops k = 2..stopCount:
 *   sum_{k=2..stopCount} varietyB2 * varietyDecay^(k-2)
 * For tuned defaults (1.14, 0.48): B_2=1.14, B_3=0.55, B_4=0.26, B_5=0.13...
 */
export function varietyBonusUtils(
  stopCount: number,
  varietyB2: number,
  varietyDecay: number
): number {
  if (stopCount <= 1) {
    return 0;
  }
  let total = 0;
  for (let k = 2; k <= stopCount; k += 1) {
    total += varietyB2 * Math.pow(varietyDecay, k - 2);
  }
  return total;
}

export interface AnchorDepthStopInput {
  readonly isAnchor: boolean;
  readonly nights: number;
}

/**
 * Anchor depth bonus term:
 *   sum_{i in anchors, n_i > 3} log2(n_i / 3)
 */
export function anchorDepthTerm(stops: readonly AnchorDepthStopInput[]): number {
  let total = 0;
  for (const stop of stops) {
    if (stop.isAnchor && stop.nights > 3) {
      total += Math.log2(stop.nights / 3);
    }
  }
  return total;
}

export interface ScorableStop {
  readonly cityId: string;
  readonly cityName?: string;
  readonly nights: number;
  readonly qualityA: number;
  readonly tau: number;
  readonly isAnchor: boolean;
}

export interface ScorableArc {
  readonly durationHours: number;
}

export interface ItineraryScoreResult {
  readonly utils: number;
  readonly valueUsd: number;
  readonly effectiveCostUsd: number;
  readonly breakdown: UtilityBreakdown;
}

function normalizeCityToken(token: string): string {
  return token.trim().toLowerCase();
}

/**
 * Returns true if the itinerary visits all cities in at least one established route.
 */
export function matchesEstablishedRoute(
  stops: readonly Pick<ScorableStop, 'cityId' | 'cityName'>[],
  establishedRoutes?: readonly (readonly string[])[]
): boolean {
  if (establishedRoutes === undefined || establishedRoutes.length === 0) {
    return false;
  }
  const visited = new Set<string>();
  for (const s of stops) {
    visited.add(normalizeCityToken(s.cityId));
    if (s.cityName !== undefined) {
      visited.add(normalizeCityToken(s.cityName));
    }
  }
  for (const route of establishedRoutes) {
    if (route.length === 0) {
      continue;
    }
    let allPresent = true;
    for (const member of route) {
      if (!visited.has(normalizeCityToken(member))) {
        allPresent = false;
        break;
      }
    }
    if (allPresent) {
      return true;
    }
  }
  return false;
}

/**
 * Scores a complete itinerary under the tuned utility v2 model.
 */
export function scoreItinerary(
  stops: readonly ScorableStop[],
  arcs: readonly ScorableArc[],
  totalCostUsd: number,
  config: UtilityConfig = TUNED_UTILITY_CONFIG,
  establishedRoutes?: readonly (readonly string[])[]
): ItineraryScoreResult {
  let cityUtils = 0;
  for (const stop of stops) {
    cityUtils += citySatiationUtils(
      stop.qualityA,
      stop.tau,
      stop.nights,
      config.tauScale,
      config.satiationForm
    );
  }

  const varietyUtils = varietyBonusUtils(
    stops.length,
    config.varietyB2,
    config.varietyDecay
  );
  const anchorDepthUtils = config.anchorDepthWeight * anchorDepthTerm(stops);
  const routePriorMatched = matchesEstablishedRoute(stops, establishedRoutes);
  const routePriorUtils = routePriorMatched ? config.routePriorWeight : 0;

  const totalUtils = cityUtils + varietyUtils + anchorDepthUtils + routePriorUtils;

  const hops = Math.max(0, stops.length - 1);
  let doorHours = 0;
  for (const arc of arcs) {
    doorHours += arc.durationHours;
  }

  const transitFrictionUsd = config.frictionUsdPerHour * doorHours;
  const hopPenaltyUsd = config.hopPenaltyUsd * hops;
  const effectiveCostUsd = totalCostUsd + transitFrictionUsd + hopPenaltyUsd;
  const grossUtilityUsd = config.lambdaUsdPerUtil * totalUtils;
  const valueUsd = grossUtilityUsd - effectiveCostUsd;

  const breakdown: UtilityBreakdown = {
    cityUtils,
    varietyUtils,
    anchorDepthUtils,
    routePriorUtils,
    totalUtils,
    grossUtilityUsd,
    transitFrictionUsd,
    hopPenaltyUsd,
    totalCostUsd,
    effectiveCostUsd,
    valueUsd,
    hops,
    doorHours,
    routePriorMatched,
  };

  return {
    utils: totalUtils,
    valueUsd,
    effectiveCostUsd,
    breakdown,
  };
}

export interface LambdaComparable {
  readonly utils: number;
  readonly effectiveCostUsd: number;
}

export interface LambdaBreakpointResult {
  /** Exact lambda ($/util) where itinerary A and B tie, or null if one dominates for all lambda > 0 */
  readonly lambdaBreakpoint: number | null;
  readonly relation: 'crossing' | 'a_dominates' | 'b_dominates' | 'identical';
  /** Which option wins strictly above lambdaBreakpoint (when relation === 'crossing') */
  readonly winnerAboveBreakpoint?: 'a' | 'b';
}

/**
 * Computes the exact lambda ($/util) at which two itineraries tie:
 *   lambda * a.utils - a.effectiveCostUsd === lambda * b.utils - b.effectiveCostUsd
 *   => lambda* = (a.effectiveCostUsd - b.effectiveCostUsd) / (a.utils - b.utils)
 */
export function computeLambdaBreakpoint(
  a: LambdaComparable,
  b: LambdaComparable
): LambdaBreakpointResult {
  const deltaUtils = a.utils - b.utils;
  const deltaEffCost = a.effectiveCostUsd - b.effectiveCostUsd;
  const EPS = 1e-12;

  if (Math.abs(deltaUtils) <= EPS) {
    if (Math.abs(deltaEffCost) <= EPS) {
      return { lambdaBreakpoint: null, relation: 'identical' };
    }
    return {
      lambdaBreakpoint: null,
      relation: deltaEffCost < 0 ? 'a_dominates' : 'b_dominates',
    };
  }

  const rawLambda = deltaEffCost / deltaUtils;
  if (rawLambda <= 0) {
    // Higher utility AND lower (or equal) effective cost => dominates for all lambda > 0
    return {
      lambdaBreakpoint: null,
      relation: deltaUtils > 0 ? 'a_dominates' : 'b_dominates',
    };
  }

  return {
    lambdaBreakpoint: rawLambda,
    relation: 'crossing',
    winnerAboveBreakpoint: deltaUtils > 0 ? 'a' : 'b',
  };
}
