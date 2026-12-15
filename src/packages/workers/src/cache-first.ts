import {
  attachFreshness,
  DEFAULT_OBSERVATION_MAX_AGE_MS,
  type CacheLookupQuery,
  type FreshnessOptions,
  type GapReason,
  type InsertGapObservationInput,
  type InsertObservationInput,
  type ObservationWithFreshness,
  type PriceObservationRow,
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
