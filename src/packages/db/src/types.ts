// Strict TypeScript models mirroring PostgreSQL 16 tables and views in migrations/001 & 002.

export type CityRole = 'anchor' | 'extension' | 'day_trip' | 'gateway';

export type QualitySource = 'hand_prior' | 'measured_excursion_z' | 'blended';

export type ExcursionVerdict = 'anchor' | 'recommended' | 'optional' | 'skip' | 'unverified';

export type PriceComponent = 'flight' | 'hotel' | 'hop' | 'excursion' | 'ground';

export type ObservationStatus = 'live' | 'cached' | 'stale' | 'estimate' | 'gap';

export type GapReason =
  | 'no_coverage'
  | 'provider_cooldown'
  | 'portal_gated'
  | 'origin_mismatch'
  | 'sold_out'
  | 'not_yet_on_sale'
  | 'unverified_date_slot'
  | 'not_researched'
  | 'login_wall'
  | 'rate_limited';

export type SnapshotTemplate = 'robbie' | 'five_cities' | 'china' | 'dream' | 'custom';

export type RefreshRunStatus =
  | 'running'
  | 'completed'
  | 'partial'
  | 'cooldown'
  | 'paused'
  | 'failed';

export type BookabilityTrack = 'track_a_artifact' | 'track_b_market';

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: JsonValue }
  | readonly JsonValue[];

export type JsonObject = { readonly [key: string]: JsonValue };

// ============================================================================
// Core Table Models
// ============================================================================

export interface CityRow {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly region: string;
  readonly iataCodes: readonly string[];
  readonly lat: number;
  readonly lon: number;
  readonly role: CityRole;
  readonly qualityA: number;
  readonly capacityTau: number;
  readonly nEff: number | null;
  readonly qualitySource: QualitySource;
  readonly zOffsetCell: string | null;
  readonly modeledHotelCents: number | null;
  readonly bestSeasonNote: string | null;
  readonly heroPhotoPath: string | null;
  readonly heroPhotoCredit: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UpsertCityInput {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly region: string;
  readonly iataCodes: readonly string[];
  readonly lat: number;
  readonly lon: number;
  readonly role: CityRole;
  readonly qualityA: number;
  readonly capacityTau: number;
  readonly nEff?: number | null | undefined;
  readonly qualitySource: QualitySource;
  readonly zOffsetCell?: string | null | undefined;
  readonly modeledHotelCents?: number | null | undefined;
  readonly bestSeasonNote?: string | null | undefined;
  readonly heroPhotoPath?: string | null | undefined;
  readonly heroPhotoCredit?: string | null | undefined;
}

export interface ExcursionRow {
  readonly id: string;
  readonly cityId: string;
  readonly name: string;
  readonly category: string;
  readonly verdict: ExcursionVerdict;
  readonly platform: string;
  readonly reviewerOriginCell: string | null;
  readonly rawRating: number | null;
  readonly reviewCount: number;
  readonly shrunkRating: number | null;
  readonly calibratedZ: number | null;
  readonly durationHours: number | null;
  readonly forumVerified: boolean;
  readonly officialVerified: boolean;
  readonly photoPath: string | null;
  readonly photoCredit: string | null;
  readonly bookingUrl: string | null;
  readonly bookingNotes: string | null;
  readonly createdAt: Date;
}

export interface UpsertExcursionInput {
  readonly id: string;
  readonly cityId: string;
  readonly name: string;
  readonly category: string;
  readonly verdict: ExcursionVerdict;
  readonly platform: string;
  readonly reviewerOriginCell?: string | null | undefined;
  readonly rawRating?: number | null | undefined;
  readonly reviewCount?: number | undefined;
  readonly shrunkRating?: number | null | undefined;
  readonly calibratedZ?: number | null | undefined;
  readonly durationHours?: number | null | undefined;
  readonly forumVerified?: boolean | undefined;
  readonly officialVerified?: boolean | undefined;
  readonly photoPath?: string | null | undefined;
  readonly photoCredit?: string | null | undefined;
  readonly bookingUrl?: string | null | undefined;
  readonly bookingNotes?: string | null | undefined;
}

export interface PriceObservationRow {
  readonly id: string;
  readonly cityId: string;
  readonly destinationCityId: string | null;
  readonly component: PriceComponent;
  readonly provider: string;
  readonly sourceLabel: string;
  readonly fetchedAt: Date;
  readonly expiresAt: Date | null;
  readonly departDate: string; // ISO YYYY-MM-DD
  readonly returnDate: string | null; // ISO YYYY-MM-DD
  readonly arrivalLocalDate: string | null; // ISO YYYY-MM-DD
  readonly nights: number | null;
  readonly travelers: number;
  readonly valueCents: number | null;
  readonly taxesFeesCents: number | null;
  readonly atPropertyCents: number | null;
  readonly currency: string;
  readonly status: ObservationStatus;
  readonly gapReason: GapReason | null;
  readonly gapDetail: string | null;
  readonly isMemberPrice: boolean;
  readonly isRefundable: boolean | null;
  readonly optionName: string | null;
  readonly fareOrRoomSpec: JsonObject;
  readonly deepLink: string | null;
  readonly refreshRunId: string | null;
}

export interface ObservationWithFreshness extends PriceObservationRow {
  readonly effectiveStatus: ObservationStatus;
  readonly isFresh: boolean;
  readonly ageMs: number;
}

interface InsertObservationBase {
  readonly cityId: string;
  readonly destinationCityId?: string | null | undefined;
  readonly component: PriceComponent;
  readonly provider: string;
  readonly sourceLabel: string;
  readonly fetchedAt: Date;
  readonly expiresAt?: Date | null | undefined;
  readonly departDate: string;
  readonly returnDate?: string | null | undefined;
  readonly arrivalLocalDate?: string | null | undefined;
  readonly nights?: number | null | undefined;
  readonly travelers?: number | undefined;
  readonly taxesFeesCents?: number | null | undefined;
  readonly atPropertyCents?: number | null | undefined;
  readonly currency?: string | undefined;
  readonly gapDetail?: string | null | undefined;
  readonly isMemberPrice?: boolean | undefined;
  readonly isRefundable?: boolean | null | undefined;
  readonly optionName?: string | null | undefined;
  readonly fareOrRoomSpec?: JsonObject | undefined;
  readonly deepLink?: string | null | undefined;
  readonly refreshRunId?: string | null | undefined;
}

export interface InsertPricedObservationInput extends InsertObservationBase {
  readonly status: Exclude<ObservationStatus, 'gap'>;
  readonly valueCents: number;
  readonly gapReason?: null | undefined;
}

export interface InsertGapObservationInput extends InsertObservationBase {
  readonly status: 'gap';
  readonly valueCents: null;
  readonly gapReason: GapReason;
}

export type InsertObservationInput = InsertPricedObservationInput | InsertGapObservationInput;

export interface TruthSummary {
  readonly liveCount: number;
  readonly cachedCount: number;
  readonly staleCount: number;
  readonly estimateCount: number;
  readonly gapCount: number;
  readonly estimatesExcludedFromTotals: boolean;
  readonly oldestFetchedAt: string | null;
  readonly namedGaps: readonly string[];
  readonly [key: string]: JsonValue;
}

export interface TripSnapshotRow {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly template: SnapshotTemplate;
  readonly isShareable: boolean;
  readonly specJson: JsonObject;
  readonly solutionJson: JsonObject;
  readonly bookableTotalCents: number | null;
  readonly isPartialTotal: boolean;
  readonly truthSummary: JsonObject;
  readonly exportedHtml: string | null;
  readonly createdAt: Date;
}

export interface CreateSnapshotInput {
  readonly slug: string;
  readonly title: string;
  readonly template: SnapshotTemplate;
  readonly isShareable: boolean;
  readonly specJson: JsonObject;
  readonly solutionJson: JsonObject;
  readonly bookableTotalCents?: number | null | undefined;
  readonly isPartialTotal?: boolean | undefined;
  readonly truthSummary: JsonObject;
  readonly exportedHtml?: string | null | undefined;
}

export interface ProviderRefreshRunRow {
  readonly id: string;
  readonly epochId: string;
  readonly laneId: number;
  readonly provider: string;
  readonly batchIndex: number;
  readonly status: RefreshRunStatus;
  readonly rowsWritten: number;
  readonly gapsRecorded: number;
  readonly http429Count: number;
  readonly cooldownUntil: Date | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly notes: string | null;
}

export interface StartRefreshRunInput {
  readonly epochId: string;
  readonly laneId: number;
  readonly provider: string;
  readonly batchIndex: number;
  readonly status?: RefreshRunStatus | undefined;
  readonly notes?: string | null | undefined;
}

export interface FinishRefreshRunInput {
  readonly id: string;
  readonly status: Exclude<RefreshRunStatus, 'running'>;
  readonly rowsWritten: number;
  readonly gapsRecorded: number;
  readonly http429Count: number;
  readonly cooldownUntil?: Date | null | undefined;
  readonly finishedAt?: Date | undefined;
  readonly notes?: string | null | undefined;
}

// ============================================================================
// View Model: v_aligned_summer_destinations
// ============================================================================

export interface AlignedSummerDestinationRow {
  readonly cityId: string;
  readonly cityName: string;
  readonly countryCode: string;
  readonly region: string;
  readonly flightObservationId: string;
  readonly hotelObservationId: string;
  readonly flightDepartDate: string;
  readonly arrivalLocalDate: string;
  readonly hotelCheckinDate: string;
  readonly returnDate: string;
  readonly nights: number;
  readonly travelers: number;
  readonly flightCents: number;
  readonly hotelCents: number;
  readonly atPropertyCents: number;
  readonly alignedTotalCents: number;
  readonly currency: string;
  readonly flightStatus: Exclude<ObservationStatus, 'estimate' | 'gap'>;
  readonly hotelStatus: Exclude<ObservationStatus, 'estimate' | 'gap'>;
  readonly flightProvider: string;
  readonly hotelProvider: string;
  readonly flightSourceLabel: string;
  readonly hotelSourceLabel: string;
  readonly flightFetchedAt: Date;
  readonly hotelFetchedAt: Date;
  readonly oldestFetchedAt: Date;
  readonly isMemberPrice: boolean;
  readonly flightOptionName: string | null;
  readonly hotelOptionName: string | null;
  readonly flightDeepLink: string | null;
  readonly hotelDeepLink: string | null;
}

// ============================================================================
// Dev / Validation Table Models (migrations/002_validation_tables.sql)
// ============================================================================

export interface ExpertRouteRow {
  readonly routeId: string;
  readonly source: string;
  readonly operatorOrPublisher: string;
  readonly routeName: string;
  readonly region: string;
  readonly countries: readonly string[];
  readonly citySequence: readonly string[];
  readonly nightsSequence: readonly number[] | null;
  readonly totalNights: number | null;
  readonly stops: number;
  readonly season: string | null;
  readonly budgetTier: string | null;
  readonly sourceUrl: string;
  readonly accessedDate: string;
  readonly notes: string | null;
  readonly routeFamilyId: string;
  readonly familySize: number;
  readonly corpusPart: string;
  readonly createdAt: Date;
}

export interface BookabilityAuditRow {
  readonly id: string;
  readonly auditLabel: string;
  readonly track: BookabilityTrack;
  readonly preregisteredAt: Date;
  readonly executedAt: Date;
  readonly totalLineItems: number;
  readonly bookableCount: number;
  readonly within2pctCount: number;
  readonly inBandDenominator: number;
  readonly inBandCount: number;
  readonly medianAbsErrorPct: number | null;
  readonly maxAbsErrorPct: number | null;
  readonly p0DefectCount: number;
  readonly p0Defects: readonly JsonValue[];
  readonly failureTaxonomy: JsonObject;
  readonly lineItemsJson: readonly JsonValue[];
  readonly passed: boolean;
  readonly checkerNotes: string | null;
  readonly createdAt: Date;
}
