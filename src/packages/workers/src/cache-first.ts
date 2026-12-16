import {
  attachFreshness,
  DEFAULT_OBSERVATION_MAX_AGE_MS,
  isEarlyArrivalTime,
  readFreshBookableHotels,
  readStage0CacheSnapshot,
  upsertBookableFlightsBatch,
  upsertBookableHotelsBatch,
  type BatchUpsertResult,
  type CacheLookupQuery,
  type CachedFlightArcRow,
  type CachedHotelStayRow,
  type CachedPriceGapRow,
  type FreshnessOptions,
  type GapReason,
  type HotelCacheLookupKey,
  type InsertGapObservationInput,
  type InsertObservationInput,
  type ManagedPool,
  type ObservationWithFreshness,
  type PriceObservationRow,
  type QueryExecutor,
  type Stage0CacheQuery,
  type Stage0CacheSnapshot,
  type UpsertFlightArcInput,
  type UpsertHotelStayInput,
} from '@tripbuilder/db';
import type { FetchRequest, ProviderAdapter } from './adapter.js';
import type { ProviderCooldownTracker } from './cooldown.js';

/**
 * Minimal storage contract satisfied by ObservationsRepository from @tripbuilder/db
 * and easily stubbed in unit tests.
 */
export interface ObservationStore {
  findCacheFirst(
    query: CacheLookupQuery,
    options?: FreshnessOptions,
  ): Promise<ObservationWithFreshness | null>;
  insertObservation(input: InsertObservationInput): Promise<PriceObservationRow>;
}

export type CacheFirstAction =
  | 'cache_hit'
  | 'live_refreshed'
  | 'preserved_paused'
  | 'preserved_stale'
  | 'gap_recorded';

export interface CacheFirstOutcome {
  readonly action: CacheFirstAction;
  readonly observation: ObservationWithFreshness;
  readonly preservedPrior: boolean;
  readonly http429Count: number;
  readonly note?: string | undefined;
}

export interface CacheFirstExecutorOptions {
  readonly store: ObservationStore;
  readonly cooldowns: ProviderCooldownTracker;
  /** Override pause gate (defaults to fail-closed isRefreshPausedFromEnv()). */
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly defaultMaxAgeMs?: number | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

export interface ExecuteFetchOptions {
  readonly refreshRunId?: string | null | undefined;
  readonly maxAgeMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * Fail-closed REFRESH_PAUSED environment gate.
 * Returns true (paused) unless REFRESH_PAUSED is explicitly set to "false".
 */
export function isRefreshPausedFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const raw = env['REFRESH_PAUSED'];
  if (raw === undefined) {
    return true;
  }
  return raw.trim().toLowerCase() !== 'false';
}

/**
 * Cache-first observation executor enforcing TripBuilderPort truth discipline:
 *  1. Always checks persisted cache first; fresh real rows return 'cached' without network calls.
 *  2. When REFRESH_PAUSED=true or providers are in HTTP 429 cooldown, preserves prior real
 *     cached/stale observations with their exact original sourceLabel & fetchedAt.
 *  3. Never overwrites real live/cached/stale observations with 'estimate' or 'gap' rows.
 *  4. When no prior real observation exists and refresh cannot complete, records an explicit
 *     named 'gap' row (valueCents: null, non-null gapReason).
 */
export class CacheFirstExecutor {
  readonly #store: ObservationStore;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #defaultMaxAgeMs: number;
  readonly #nowFn: () => Date;

  constructor(options: CacheFirstExecutorOptions) {
    this.#store = options.store;
    this.#cooldowns = options.cooldowns;
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#defaultMaxAgeMs = options.defaultMaxAgeMs ?? DEFAULT_OBSERVATION_MAX_AGE_MS;
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  async execute(
    request: FetchRequest,
    adapters: readonly ProviderAdapter[],
    options: ExecuteFetchOptions = {},
  ): Promise<CacheFirstOutcome> {
    const now = this.#nowFn();
    const maxAgeMs = options.maxAgeMs ?? this.#defaultMaxAgeMs;
    const freshnessOpts: FreshnessOptions = { now, maxAgeMs };

    // 1. Always look up real cached observations first (excluding gaps & estimates).
    const lookupQuery: CacheLookupQuery = {
      cityId: request.cityId,
      destinationCityId: request.destinationCityId ?? null,
      component: request.component,
      departDate: request.departDate,
      returnDate: request.returnDate ?? null,
      travelers: request.travelers,
      excludeGaps: true,
      excludeEstimates: true,
    };

    const cached = await this.#store.findCacheFirst(lookupQuery, freshnessOpts);

    if (cached !== null && cached.isFresh) {
      return {
        action: 'cache_hit',
        observation: cached,
        preservedPrior: false,
        http429Count: 0,
      };
    }

    // 2. Respect REFRESH_PAUSED safety gate before making any live network call.
    if (this.#isRefreshPaused()) {
      if (cached !== null) {
        return {
          action: 'preserved_paused',
          observation: cached,
          preservedPrior: true,
          http429Count: 0,
          note: 'REFRESH_PAUSED active; preserved prior observation and original truth labels.',
        };
      }

      const gapRow = await this.#store.insertObservation(
        this.#buildGapDraft(request, now, {
          provider: 'scheduler',
          sourceLabel: 'Cache-first worker (REFRESH_PAUSED)',
          gapReason: 'not_researched',
          gapDetail: 'Live extraction paused by REFRESH_PAUSED gate; no cached observation found.',
          refreshRunId: options.refreshRunId ?? null,
        }),
      );

      return {
        action: 'gap_recorded',
        observation: attachFreshness(gapRow, freshnessOpts),
        preservedPrior: false,
        http429Count: 0,
        note: 'REFRESH_PAUSED active; recorded explicit not_researched gap.',
      };
    }

    // 3. Filter adapters supporting this component and attempt live refresh with failover.
    const eligibleAdapters = adapters.filter((adapter) =>
      adapter.supportedComponents.includes(request.component),
    );

    let http429Count = 0;
    let blockedByCooldown = false;
    let lastGapDraft: InsertGapObservationInput | null = null;

    for (const adapter of eligibleAdapters) {
      if (!adapter.isConfigured()) {
        lastGapDraft ??= this.#buildGapDraft(request, now, {
          provider: adapter.providerId,
          sourceLabel: `${adapter.providerId} (unconfigured)`,
          gapReason: 'portal_gated',
          gapDetail: `Provider ${adapter.providerId} API credentials are not configured.`,
          refreshRunId: options.refreshRunId ?? null,
        });
        continue;
      }

      if (!this.#cooldowns.tryAcquireAttempt(adapter.providerId)) {
        blockedByCooldown = true;
        continue;
      }

      try {
        const result = await adapter.fetch(request, options.signal);

        if (result.kind === 'rate_limited') {
          http429Count += 1;
          blockedByCooldown = true;
          this.#cooldowns.recordRateLimit(result.provider, result.retryAfterSeconds);
          continue;
        }

        if (result.kind === 'observation') {
          // Guardrail: NEVER allow an 'estimate' to overwrite a real cached/stale observation.
          if (result.observation.status === 'estimate' && cached !== null) {
            this.#cooldowns.releaseProbe(adapter.providerId);
            continue;
          }

          this.#cooldowns.recordSuccess(result.provider);
          const saved = await this.#store.insertObservation({
            ...result.observation,
            refreshRunId: options.refreshRunId ?? result.observation.refreshRunId ?? null,
          });
          const withFreshness: ObservationWithFreshness = {
            ...saved,
            effectiveStatus: saved.status,
            isFresh: saved.status === 'live' || saved.status === 'cached',
            ageMs: Math.max(0, now.getTime() - saved.fetchedAt.getTime()),
          };

          return {
            action: 'live_refreshed',
            observation: withFreshness,
            preservedPrior: false,
            http429Count,
          };
        }

        // result.kind === 'gap'
        if (
          result.observation.gapReason === 'provider_cooldown' ||
          result.observation.gapReason === 'rate_limited'
        ) {
          blockedByCooldown = true;
        } else {
          this.#cooldowns.releaseProbe(adapter.providerId);
        }

        lastGapDraft = {
          ...result.observation,
          refreshRunId: options.refreshRunId ?? result.observation.refreshRunId ?? null,
        };
      } catch (err: unknown) {
        this.#cooldowns.releaseProbe(adapter.providerId);
        if (options.signal?.aborted) {
          throw err;
        }
        const message = err instanceof Error ? err.message : String(err);
        lastGapDraft = this.#buildGapDraft(request, now, {
          provider: adapter.providerId,
          sourceLabel: `${adapter.providerId} (request error)`,
          gapReason: 'no_coverage',
          gapDetail: `Provider search failed cleanly: ${message}`,
          refreshRunId: options.refreshRunId ?? null,
        });
      }
    }

    // 4. Degraded fallback: preserve existing real cached/stale observation if present!
    if (cached !== null) {
      return {
        action: 'preserved_stale',
        observation: cached,
        preservedPrior: true,
        http429Count,
        note: blockedByCooldown
          ? 'Provider in cooldown; preserved prior observation with original source & fetchedAt.'
          : 'No live replacement available; preserved prior observation with original source & fetchedAt.',
      };
    }

    // 5. No prior real observation exists — persist an explicit named gap (valueCents: null).
    const finalGapDraft: InsertGapObservationInput = blockedByCooldown
      ? this.#buildGapDraft(request, now, {
          provider: eligibleAdapters[0]?.providerId ?? 'scheduler',
          sourceLabel: 'Cache-first worker (provider cooldown)',
          gapReason: 'provider_cooldown',
          gapDetail: 'All eligible providers are currently in HTTP 429 cooldown.',
          refreshRunId: options.refreshRunId ?? null,
        })
      : (lastGapDraft ??
        this.#buildGapDraft(request, now, {
          provider: eligibleAdapters[0]?.providerId ?? 'scheduler',
          sourceLabel: 'Cache-first worker (no coverage)',
          gapReason: 'no_coverage',
          gapDetail: `No configured provider adapter returned coverage for component=${request.component}.`,
          refreshRunId: options.refreshRunId ?? null,
        }));

    const savedGap = await this.#store.insertObservation(finalGapDraft);
    return {
      action: 'gap_recorded',
      observation: attachFreshness(savedGap, freshnessOpts),
      preservedPrior: false,
      http429Count,
    };
  }

  #buildGapDraft(
    request: FetchRequest,
    now: Date,
    meta: {
      readonly provider: string;
      readonly sourceLabel: string;
      readonly gapReason: GapReason;
      readonly gapDetail: string;
      readonly refreshRunId: string | null;
    },
  ): InsertGapObservationInput {
    return {
      cityId: request.cityId,
      destinationCityId: request.destinationCityId ?? null,
      component: request.component,
      provider: meta.provider,
      sourceLabel: meta.sourceLabel,
      fetchedAt: now,
      expiresAt: null,
      departDate: request.departDate,
      returnDate: request.returnDate ?? null,
      arrivalLocalDate: request.arrivalLocalDate ?? null,
      nights: request.nights ?? null,
      travelers: request.travelers,
      valueCents: null,
      currency: (request.currency ?? 'USD').toUpperCase(),
      status: 'gap',
      gapReason: meta.gapReason,
      gapDetail: meta.gapDetail,
      isMemberPrice: false,
      isRefundable: null,
      optionName: null,
      fareOrRoomSpec: {},
      deepLink: null,
      refreshRunId: meta.refreshRunId,
    };
  }
}

// ============================================================================
// Tiered Price Cache (003) Stage 0 Precedence & Stage 2a -> 2b Handoff Helpers
// ============================================================================

export type Stage0PrecedenceResult<TBookable, TModeled> =
  | {
      readonly kind: 'bookable';
      readonly truthStatus: 'cached';
      readonly items: readonly TBookable[];
    }
  | {
      readonly kind: 'gap';
      readonly truthStatus: 'gap';
      readonly gap: CachedPriceGapRow;
    }
  | {
      readonly kind: 'modeled';
      readonly truthStatus: 'estimate';
      readonly items: readonly TModeled[];
    }
  | {
      readonly kind: 'miss';
      readonly truthStatus: 'gap';
      readonly gapReason: 'not_researched';
    };

/**
 * Enforces strict Stage 0 tiered-cache read precedence:
 *   fresh BookableMoney > active price_gap_cache > fresh ModeledMoney > cache miss.
 */
export function resolveStage0SlotPrecedence<TBookable, TModeled>(input: {
  readonly bookableRows: readonly TBookable[];
  readonly activeGaps: readonly CachedPriceGapRow[];
  readonly modeledRows: readonly TModeled[];
}): Stage0PrecedenceResult<TBookable, TModeled> {
  if (input.bookableRows.length > 0) {
    return {
      kind: 'bookable',
      truthStatus: 'cached',
      items: input.bookableRows,
    };
  }

  if (input.activeGaps.length > 0) {
    const sortedGaps = [...input.activeGaps].sort(
      (a, b) => b.observedAt.getTime() - a.observedAt.getTime(),
    );
    const freshestGap = sortedGaps[0];
    if (freshestGap) {
      return {
        kind: 'gap',
        truthStatus: 'gap',
        gap: freshestGap,
      };
    }
  }

  if (input.modeledRows.length > 0) {
    return {
      kind: 'modeled',
      truthStatus: 'estimate',
      items: input.modeledRows,
    };
  }

  return {
    kind: 'miss',
    truthStatus: 'gap',
    gapReason: 'not_researched',
  };
}

export interface Stage0ReadResult {
  readonly paused: boolean;
  readonly snapshot: Stage0CacheSnapshot;
}

/**
 * Executes Stage 0 tiered-cache read sequentially over ONE pool client via readStage0CacheSnapshot.
 * Respects REFRESH_PAUSED=true (zero outbound calls).
 */
export async function executeStage0TieredCacheRead(
  pool: ManagedPool,
  query: Stage0CacheQuery,
  options: { readonly isRefreshPaused?: (() => boolean) | undefined } = {},
): Promise<Stage0ReadResult> {
  const paused = (options.isRefreshPaused ?? (() => isRefreshPausedFromEnv()))();
  const snapshot = await readStage0CacheSnapshot(pool, query);
  return { paused, snapshot };
}

export interface FlightArrivalAlignment {
  readonly checkInDate: string;
  readonly arrivalLocalTime: string | null;
  readonly earlyArrivalWarning: boolean;
  readonly earlyArrivalNote: string | null;
}

/**
 * Derives hotel check_in_date strictly from observed flight arrival_local_date (never mutating
 * checkInDate silently) and flags arrivals before 06:00:00 local time.
 */
export function deriveHotelAlignmentFromFlight(
  flight: Pick<CachedFlightArcRow, 'arrivalLocalDate' | 'arrivalLocalTime'>,
): FlightArrivalAlignment {
  const arrivalLocalTime = flight.arrivalLocalTime ?? null;
  const earlyArrivalWarning = isEarlyArrivalTime(arrivalLocalTime);
  return {
    checkInDate: flight.arrivalLocalDate,
    arrivalLocalTime,
    earlyArrivalWarning,
    earlyArrivalNote: earlyArrivalWarning
      ? `Pre-dawn arrival (${arrivalLocalTime}) on ${flight.arrivalLocalDate} precedes standard 15:00 hotel check-in; consider early check-in or daytime transit buffer.`
      : null,
  };
}

export interface Stage2HotelSlotRequest {
  readonly flight: Pick<CachedFlightArcRow, 'arrivalLocalDate' | 'arrivalLocalTime'>;
  readonly citySlug: string;
  readonly checkOutDate: string;
  readonly adults?: number | undefined;
  readonly tierBand?: HotelCacheLookupKey['tierBand'] | undefined;
  readonly currencyCode?: string | undefined;
}

export interface Stage2HandoffInput {
  readonly verifiedFlights: readonly UpsertFlightArcInput[];
  readonly hotelSlots: readonly Stage2HotelSlotRequest[];
  readonly verifyMissingHotels?:
    | ((missingKeys: readonly HotelCacheLookupKey[]) => Promise<readonly UpsertHotelStayInput[]>)
    | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
}

export interface Stage2HandoffResult {
  readonly paused: boolean;
  readonly flightUpsert: BatchUpsertResult | null;
  readonly hotelUpsert: BatchUpsertResult | null;
  readonly cachedHotels: readonly CachedHotelStayRow[];
  readonly missingHotelKeys: readonly HotelCacheLookupKey[];
  readonly alignments: readonly (FlightArrivalAlignment & { readonly citySlug: string })[];
}

/**
 * Wires Stage 2a -> Stage 2b alignment handoff:
 *  1. Flushes Stage 2a verified flights via upsertBookableFlightsBatch (clears matching flight_arc gaps).
 *  2. Derives hotel check_in_date strictly from arrival_local_date + attaches <06:00 early-arrival warnings.
 *  3. Reads fresh BookableMoney hotels (top-3 overall + top-2 card-program), verifies only misses
 *     when REFRESH_PAUSED=false, and flushes via upsertBookableHotelsBatch.
 */
export async function runStage2aTo2bHandoff(
  db: QueryExecutor,
  input: Stage2HandoffInput,
): Promise<Stage2HandoffResult> {
  const paused = (input.isRefreshPaused ?? (() => isRefreshPausedFromEnv()))();

  const flightUpsert =
    input.verifiedFlights.length > 0
      ? await upsertBookableFlightsBatch(db, input.verifiedFlights, { bestEffort: true })
      : null;

  const alignments = input.hotelSlots.map((slot) => ({
    citySlug: slot.citySlug,
    ...deriveHotelAlignmentFromFlight(slot.flight),
  }));

  const hotelKeys: HotelCacheLookupKey[] = input.hotelSlots.map((slot, idx) => ({
    citySlug: slot.citySlug,
    checkInDate: alignments[idx]!.checkInDate,
    checkOutDate: slot.checkOutDate,
    adults: slot.adults ?? 2,
    tierBand: slot.tierBand ?? 'mid',
    currencyCode: slot.currencyCode ?? 'USD',
  }));

  const cachedHotels =
    hotelKeys.length > 0 ? await readFreshBookableHotels(db, hotelKeys) : [];

  const hitKeys = new Set(
    cachedHotels.map(
      (h) =>
        `${h.citySlug}:${h.checkInDate}:${h.checkOutDate}:${h.adults}:${h.tierBand}:${h.currencyCode}`,
    ),
  );

  const missingHotelKeys = hotelKeys.filter((k) => {
    const key = `${k.citySlug.trim().toLowerCase()}:${k.checkInDate}:${k.checkOutDate}:${k.adults ?? 2}:${k.tierBand ?? 'mid'}:${(k.currencyCode ?? 'USD').trim().toUpperCase()}`;
    return !hitKeys.has(key);
  });

  if (paused || missingHotelKeys.length === 0 || !input.verifyMissingHotels) {
    return {
      paused,
      flightUpsert,
      hotelUpsert: null,
      cachedHotels,
      missingHotelKeys,
      alignments,
    };
  }

  const newlyVerified = await input.verifyMissingHotels(missingHotelKeys);
  const hotelUpsert =
    newlyVerified.length > 0
      ? await upsertBookableHotelsBatch(db, newlyVerified, { bestEffort: true })
      : null;

  const refreshedHotels =
    newlyVerified.length > 0 ? await readFreshBookableHotels(db, hotelKeys) : cachedHotels;

  return {
    paused,
    flightUpsert,
    hotelUpsert,
    cachedHotels: refreshedHotels,
    missingHotelKeys,
    alignments,
  };
}
