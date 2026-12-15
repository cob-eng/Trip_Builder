import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export type FreeAdapterBookability = 'live_bookable' | 'indicative_lead' | 'identity_only' | 'meta';
export type AdapterTruthTier = 'live' | 'cached' | 'stale';

export interface AdapterCapabilityMetadata {
  readonly providerId: string;
  readonly category: string;
  readonly keyRequired: boolean;
  readonly commercialSafe: boolean;
  readonly bookability: FreeAdapterBookability;
  readonly hasSla: boolean;
  readonly isReadOnlySearch: true;
}

export interface FrankfurterFxAdapterOptions {
  /** Official Frankfurter ECB API root (default: https://api.frankfurter.dev/v1). */
  readonly baseUrl?: string | undefined;
  /** Cache TTL in ms (default: 24 hours). */
  readonly ttlMs?: number | undefined;
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

export interface FxRatesRequest {
  readonly base: string;
  readonly symbols?: readonly string[] | undefined;
  /** Explicit opt-in for bounded read-only smoke verification when REFRESH_PAUSED=true. */
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface FxRatesData {
  readonly base: string;
  readonly date: string;
  readonly rates: Readonly<Record<string, number>>;
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export type FxRatesResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly data: FxRatesData;
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
      readonly staleFallback?: FxRatesData | undefined;
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
    };

interface FrankfurterPayload {
  readonly amount?: number;
  readonly base?: string;
  readonly date?: string;
  readonly rates?: Record<string, unknown>;
}

interface FxCacheEntry {
  readonly data: FxRatesData;
  readonly fetchedAtMs: number;
}

const DEFAULT_BASE_URL = 'https://api.frankfurter.dev/v1';
const ALLOWED_HOSTS = ['api.frankfurter.dev'] as const;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_USER_AGENT =
  'TripBuilderPort/1.0 (read-only FX reference rates; https://github.com/tripbuilderport)';
const SOURCE_LABEL = 'Frankfurter API (ECB Reference Rates)';

function normalizeCurrency(code: string): string | null {
  const upper = code.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(upper) ? upper : null;
}

/**
 * Official Frankfurter ECB FX adapter (MIT / open, zero API key, commercial-safe, 24h TTL).
 * Strictly read-only, cache-first, respects REFRESH_PAUSED and HTTP 429 cooldowns.
 */
export class FrankfurterFxAdapter {
  readonly providerId = 'frankfurter';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'frankfurter',
    category: 'fx',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'meta',
    hasSla: true,
    isReadOnlySearch: true,
  };

  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #userAgent: string;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<string, FxCacheEntry>();

  constructor(options: FrankfurterFxAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_BASE_URL,
      ALLOWED_HOSTS,
      'FrankfurterFxAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? DEFAULT_TTL_MS);
    this.#userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  async getLatestRates(request: FxRatesRequest): Promise<FxRatesResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const base = normalizeCurrency(request.base);

    if (!base) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Invalid 3-letter ISO base currency: "${request.base}".`,
        source: SOURCE_LABEL,
        fetchedAt: now.toISOString(),
      };
    }

    const normalizedSymbols: string[] = [];
    if (request.symbols && request.symbols.length > 0) {
      const unique = new Set<string>();
      for (const sym of request.symbols) {
        const norm = normalizeCurrency(sym);
        if (norm && norm !== base) {
          unique.add(norm);
        }
      }
      normalizedSymbols.push(...Array.from(unique).sort());
    }

    const cacheKey = `${base}:${normalizedSymbols.join(',')}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        data: {
          ...cached.data,
          truthTier: 'cached',
        },
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: {
            ...cached.data,
            truthTier: 'stale',
          },
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Frankfurter ECB FX lookup.',
        source: SOURCE_LABEL,
        fetchedAt: now.toISOString(),
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: {
            ...cached.data,
            truthTier: 'stale',
          },
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Frankfurter ECB FX provider is currently in HTTP 429 cooldown.',
        source: SOURCE_LABEL,
        fetchedAt: now.toISOString(),
      };
    }

    const query = new URLSearchParams({ base });
    if (normalizedSymbols.length > 0) {
      query.set('symbols', normalizedSymbols.join(','));
    }
    const sourceUrl = `${this.#baseUrl}/latest?${query.toString().replace(/%2C/g, ',')}`;

    try {
      const init: RequestInit = {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.#userAgent,
        },
        signal: withDefaultTimeout(request.signal),
      };

      const response = await this.#fetchFn(sourceUrl, init);

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          nowMs,
        );
        this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds,
          gapReason: 'provider_cooldown',
          detail: 'Frankfurter ECB FX API returned HTTP 429 rate limit.',
          source: SOURCE_LABEL,
          fetchedAt: now.toISOString(),
          ...(cached ? { staleFallback: { ...cached.data, truthTier: 'stale' as const } } : {}),
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Frankfurter ECB FX API returned HTTP ${response.status}.`,
          source: SOURCE_LABEL,
          fetchedAt: now.toISOString(),
        };
      }

      const payload = (await response.json()) as FrankfurterPayload;
      const ratesOut: Record<string, number> = {};
      if (payload.rates && typeof payload.rates === 'object') {
        for (const [k, v] of Object.entries(payload.rates)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            ratesOut[k.toUpperCase()] = v;
          }
        }
      }

      if (!payload.base || !payload.date || Object.keys(ratesOut).length === 0) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: 'Frankfurter ECB FX response lacked valid base, date, or numeric rates.',
          source: SOURCE_LABEL,
          fetchedAt: now.toISOString(),
        };
      }

      this.#cooldowns.recordSuccess(this.providerId);
      const data: FxRatesData = {
        base: payload.base.toUpperCase(),
        date: payload.date,
        rates: ratesOut,
        source: SOURCE_LABEL,
        sourceUrl,
        fetchedAt: now.toISOString(),
        truthTier: 'live',
      };

      this.#cache.set(cacheKey, { data, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        data,
      };
    } catch (err: unknown) {
      this.#cooldowns.releaseProbe(this.providerId);
      if (request.signal?.aborted) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Frankfurter ECB FX lookup failed cleanly: ${message}`,
        source: SOURCE_LABEL,
        fetchedAt: now.toISOString(),
      };
    }
  }
}
