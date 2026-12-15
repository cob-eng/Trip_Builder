import type {
  GapReason,
  InsertGapObservationInput,
  InsertObservationInput,
  InsertPricedObservationInput,
  PriceComponent,
} from '@tripbuilder/db';
import type { CooldownSnapshot } from './cooldown.js';

export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

export type HotelTier = 'budget' | 'mid_range' | 'luxury';

/**
 * Read-only search request passed into CacheFirstExecutor and ProviderAdapters.
 * Contains strictly generic trip parameters — never personal account data or credentials.
 */
export interface FetchRequest {
  readonly cityId: string;
  readonly destinationCityId?: string | null | undefined;
  readonly originIata?: string | undefined;
  readonly destinationIata?: string | undefined;
  readonly component: PriceComponent;
  readonly departDate: string; // ISO YYYY-MM-DD
  readonly returnDate?: string | null | undefined; // ISO YYYY-MM-DD
  readonly arrivalLocalDate?: string | null | undefined; // ISO YYYY-MM-DD
  readonly nights?: number | null | undefined;
  readonly travelers: number;
  readonly currency?: string | undefined;
  readonly cabin?: CabinClass | undefined;
  readonly checkedBags?: number | undefined;
  readonly maxStops?: number | undefined;
  readonly hotelTier?: HotelTier | undefined;
  readonly excursionSlug?: string | undefined;
}

export type PricedObservationDraft = InsertPricedObservationInput;
export type GapObservationDraft = InsertGapObservationInput;
export type ObservationDraft = InsertObservationInput;

export interface ProviderObservationResult {
  readonly kind: 'observation';
  readonly provider: string;
  readonly observation: PricedObservationDraft;
  readonly httpStatus: number;
  readonly retryAfterSeconds?: number | undefined;
}

export interface ProviderRateLimitedResult {
  readonly kind: 'rate_limited';
  readonly provider: string;
  readonly httpStatus: 429;
  readonly retryAfterSeconds?: number | undefined;
  readonly detail: string;
}

export interface ProviderGapResult {
  readonly kind: 'gap';
  readonly provider: string;
  readonly observation: GapObservationDraft;
  readonly httpStatus?: number | undefined;
}

export type ProviderFetchResult =
  | ProviderObservationResult
  | ProviderRateLimitedResult
  | ProviderGapResult;

/**
 * Contract for official/partner read-only search adapters.
 * Adapters MUST NEVER initiate bookings, holds, checkouts, order creation,
 * credential pooling, or login-wall / Google Flights scraping.
 */
export interface ProviderAdapter {
  readonly providerId: string;
  readonly supportedComponents: readonly PriceComponent[];
  readonly isReadOnlySearch: true;
  isConfigured(): boolean;
  fetch(request: FetchRequest, signal?: AbortSignal): Promise<ProviderFetchResult>;
}

export interface LaneExecutionReport {
  readonly laneId: number;
  readonly laneType: 'general' | 'flight_topup';
  readonly batchesExecuted: number;
  readonly tasksProcessed: number;
  readonly cacheHits: number;
  readonly liveRefreshed: number;
  readonly preservedStale: number;
  readonly gapsRecorded: number;
  readonly http429Count: number;
}

export interface CoverageReport {
  readonly epochId: string;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly pausedByEnv: boolean;
  readonly totalTasks: number;
  readonly cacheHits: number;
  readonly liveRefreshed: number;
  readonly preservedStale: number;
  readonly gapsRecorded: number;
  readonly rateLimitedEvents: number;
  readonly laneReports: readonly LaneExecutionReport[];
  readonly providerStates: Readonly<Record<string, CooldownSnapshot>>;
  readonly gapBreakdown: Readonly<Partial<Record<GapReason, number>>>;
}
