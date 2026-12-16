/**
 * Pure TypeScript core domain types for @tripbuilder/solver.
 * Zero Node/DOM/framework dependencies.
 */

import type {
  CityProfileV3,
  HotelOptionV3,
  ScheduleTrapFlags,
  TransitMode,
  UtilityV3Breakdown,
} from './utility-v3.js';

export type SolverTruthStatus = 'live' | 'cached' | 'stale' | 'estimate' | 'gap';

export type SatiationForm = 'normalized_exp' | 'asymptotic_exp';

export type PacePreset = 'slow' | 'balanced' | 'fast';

export interface CityNode {
  readonly id: string;
  readonly name: string;
  readonly country: string;
  readonly lat: number;
  readonly lon: number;
  readonly qualityA: number;
  readonly tau: number;
  readonly isAnchor: boolean;
  readonly minNights: number;
  readonly maxNights: number;
  readonly isIsland?: boolean;
  readonly defaultHotelUsdPerNight?: number;
  readonly truthStatus?: SolverTruthStatus;
  readonly source?: string;
  readonly v3Profile?: CityProfileV3;
  readonly hotelOptionsV3?: readonly HotelOptionV3[];
}

export interface DatedArc {
  readonly fromId: string;
  readonly toId: string;
  /** Departure local date YYYY-MM-DD */
  readonly date: string;
  readonly priceUsd: number;
  /** Optional explicit door-to-door duration override in hours */
  readonly durationHours?: number;
  readonly mode?: 'ground' | 'flight';
  readonly truthStatus?: SolverTruthStatus;
  readonly v3TransitMode?: TransitMode;
  readonly scheduleTraps?: ScheduleTrapFlags;
}

export interface HotelRate {
  readonly cityId: string;
  /** Night local date YYYY-MM-DD */
  readonly date: string;
  readonly priceUsd: number;
  readonly truthStatus?: SolverTruthStatus;
}

export interface TripSpec {
  readonly totalNights: number;
  /** Trip check-in start local date YYYY-MM-DD */
  readonly startDate: string;
  readonly anchorIds: readonly string[];
  readonly maxExtensions: number;
  readonly mustIncludeIds?: readonly string[];
  readonly mustExcludeIds?: readonly string[];
  /** Optional per-anchor night floor overrides (e.g. { lisbon: 4, athens: 3 }) */
  readonly anchorMinNights?: Readonly<Record<string, number>>;
  /** Optional minimum nights override for non-anchor extension cities (default 2) */
  readonly extensionMinNights?: number;
  readonly pace?: PacePreset;
  /** Established multi-city routes (lists of city IDs or names) eligible for routePriorWeight */
  readonly establishedRoutes?: readonly (readonly string[])[];
}

export interface UtilityConfig {
  readonly lambdaUsdPerUtil: number;
  readonly varietyB2: number;
  readonly varietyDecay: number;
  readonly hopPenaltyUsd: number;
  readonly anchorDepthWeight: number;
  readonly tauScale: number;
  readonly routePriorWeight: number;
  readonly frictionUsdPerHour: number;
  readonly satiationForm: SatiationForm;
}

export interface DayTripArc {
  readonly anchorCityId: string;
  readonly destinationCityId: string;
  readonly destinationName: string;
  readonly distanceKm: number;
  readonly oneWayDoorHours: number;
  readonly roundTripDoorHours: number;
  /** Day trips strictly consume 0 overnight stays */
  readonly nights: 0;
  readonly mode: 'ground' | 'flight';
  readonly roundTripCostUsd?: number;
  readonly utilityBonus?: number;
  readonly truthStatus?: SolverTruthStatus;
}

export interface ItineraryStop {
  readonly cityId: string;
  readonly cityName: string;
  readonly nights: number;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly isAnchor: boolean;
  readonly hotelCostUsd: number;
  readonly selectedHotelKey?: string;
  /** Optional 0-night day trips attached to this anchor stay (<= 121 km / ~75 mi) */
  readonly dayTrips?: readonly DayTripArc[];
}

export type ItineraryLabel =
  | 'best_value'
  | 'cheapest'
  | 'fastest'
  | 'fewest_hops'
  | 'deepest_anchors'
  | 'pareto';

export interface UtilityBreakdown {
  readonly cityUtils: number;
  readonly varietyUtils: number;
  readonly anchorDepthUtils: number;
  readonly routePriorUtils: number;
  readonly totalUtils: number;
  readonly grossUtilityUsd: number;
  readonly transitFrictionUsd: number;
  readonly hopPenaltyUsd: number;
  readonly totalCostUsd: number;
  readonly effectiveCostUsd: number;
  readonly valueUsd: number;
  readonly hops: number;
  readonly doorHours: number;
  readonly routePriorMatched: boolean;
}

export interface SolveResult {
  readonly startDate: string;
  readonly totalNights: number;
  readonly stops: readonly ItineraryStop[];
  readonly arcs: readonly DatedArc[];
  readonly totalCostUsd: number;
  readonly gatewayCostUsd: number;
  readonly hotelCostUsd: number;
  readonly hopCostUsd: number;
  readonly doorHours: number;
  readonly utils: number;
  readonly valueUsd: number;
  readonly effectiveCostUsd: number;
  readonly breakdown: UtilityBreakdown;
  readonly utilityV3Breakdown?: UtilityV3Breakdown;
  readonly labels: readonly ItineraryLabel[];
}

export type ClassicOverlapKind = 'classic_match' | 'reveal' | 'unmatched';

export interface ClassicOverlapAnnotation {
  readonly kind: ClassicOverlapKind;
  readonly matchedClassicRoute?: readonly string[];
  readonly jaccardOverlap: number;
  readonly addedCities: readonly string[];
  readonly droppedCities: readonly string[];
  readonly reason: string;
}

export interface RankedItinerary extends SolveResult {
  readonly rank: number;
  readonly divergence: ClassicOverlapAnnotation;
}

export interface TripDpResult {
  /** Top 3–4 ranked distinct itineraries annotated with classic-overlap vs reveal divergences */
  readonly topItineraries: readonly RankedItinerary[];
  readonly allSolutions: readonly SolveResult[];
}

export interface GiveUp {
  readonly cityId: string;
  readonly cityName: string;
  readonly baselineNights: number;
  readonly newNights: number;
  readonly deltaNights: number;
  /** Human-readable shift description, e.g. "takes 2n from Lisbon (6->4)" */
  readonly description: string;
}

export interface ExtensionMarginal {
  readonly extensionCityId: string;
  readonly extensionCityName: string;
  readonly bestWith: SolveResult;
  readonly bestWithout: SolveResult;
  readonly marginalCostUsd: number;
  readonly marginalValueUsd: number;
  readonly marginalUtils: number;
  readonly marginalDoorHours: number;
  readonly giveUps: readonly GiveUp[];
}
