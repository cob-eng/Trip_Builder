import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseAmountToCents, parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import {
  assertSafeHttpsBaseUrl,
  SerialRateLimiter,
  withDefaultTimeout,
} from './http-safety.js';

export interface TicketmasterPriceGap {
  readonly status: 'gap';
  readonly valueCents: null;
  readonly gapReason: 'no_coverage';
  readonly detail: string;
}

export interface TicketmasterEventItem {
  readonly id: string;
  readonly name: string;
  readonly localDate: string | null;
  readonly localTime: string | null;
  readonly venue: string | null;
  readonly city: string | null;
  readonly url: string;
  readonly currency: string | null;
  readonly minCents: number | null;
  readonly maxCents: number | null;
  readonly priceGap: TicketmasterPriceGap | null;
  readonly source: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
  readonly bookability: 'indicative_lead' | 'identity_only';
}

export interface TicketmasterSearchRequest {
  readonly city: string;
  readonly keyword?: string | undefined;
  readonly startDateTime?: string | undefined;
  readonly endDateTime?: string | undefined;
  readonly size?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type TicketmasterSearchResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly sourceUrl: string;
      readonly events: readonly TicketmasterEventItem[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly events: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly events: readonly [];
    };

export interface TicketmasterEventsAdapterOptions {
  /** Key-gated via TICKETMASTER_API_KEY. Never hardcode! */
  readonly apiKey?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly baseUrl?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
  readonly sleepFn?: ((ms: number) => Promise<void>) | undefined;
}

interface TicketmasterRawEvent {
  readonly id?: string;
  readonly name?: string;
  readonly url?: string;
  readonly dates?: {
    readonly start?: {
      readonly localDate?: string;
      readonly localTime?: string;
    };
  };
  readonly _embedded?: {
    readonly venues?: readonly {
      readonly name?: string;
      readonly city?: { readonly name?: string };
    }[];
  };
  readonly priceRanges?: readonly {
    readonly currency?: string;
    readonly min?: number;
    readonly max?: number;
  }[];
}

interface TicketmasterResponse {
  readonly _embedded?: {
    readonly events?: readonly TicketmasterRawEvent[];
  };
}

const DEFAULT_TM_BASE = 'https://app.ticketmaster.com/discovery/v2/events.json';
const TM_ALLOWED_HOSTS = ['app.ticketmaster.com'] as const;
const TM_SOURCE = 'Ticketmaster Discovery API v2';
/** Ticketmaster Discovery quota is 5 req/s => >=200ms spacing guard. */
const TM_MIN_INTERVAL_MS = 200;

/**
 * Key-gated Ticketmaster Discovery API v2 adapter (`TICKETMASTER_API_KEY`).
 * Fail-closed `portal_gated` when key unset; enforces 5 req/s rate guard, redacts key from sourceUrl,
 * and emits explicit named priceGap when `priceRanges` is missing.
 */
export class TicketmasterEventsAdapter {
  readonly providerId = 'ticketmaster';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'ticketmaster',
    category: 'event',
    keyRequired: true,
    commercialSafe: true,
    bookability: 'indicative_lead',
    hasSla: true,
    isReadOnlySearch: true,
  };

  readonly #apiKey: string | undefined;
  readonly #env: Readonly<Record<string, string | undefined>>;
  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #rateLimiter: SerialRateLimiter;
  readonly #cache = new Map<
    string,
    { events: readonly TicketmasterEventItem[]; sourceUrl: string; fetchedAtMs: number }
  >();

  constructor(options: TicketmasterEventsAdapterOptions = {}) {
    this.#apiKey = options.apiKey;
    this.#env = options.env ?? process.env;
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_TM_BASE,
      TM_ALLOWED_HOSTS,
      'TicketmasterEventsAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 24 * 60 * 60 * 1000);
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
    this.#rateLimiter = new SerialRateLimiter({
      minIntervalMs: TM_MIN_INTERVAL_MS,
      nowFn: () => this.#nowFn().getTime(),
      sleepFn: options.sleepFn,
    });
  }

  #resolveApiKey(): string | undefined {
    const raw = this.#apiKey ?? this.#env['TICKETMASTER_API_KEY'];
    const trimmed = raw?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    return this.#resolveApiKey() !== undefined;
  }

  async searchEvents(request: TicketmasterSearchRequest): Promise<TicketmasterSearchResult> {
    const apiKey = this.#resolveApiKey();
    if (!apiKey) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'TICKETMASTER_API_KEY is not configured; skipped Ticketmaster Discovery API v2.',
        events: [],
      };
    }

    const city = request.city.trim();
    if (!city) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'City is required for Ticketmaster event search.',
        events: [],
      };
    }

    const size = Math.min(50, Math.max(1, request.size ?? 10));
    const nowMs = this.#nowFn().getTime();
    const cacheKey = `${city.toLowerCase()}::${request.keyword ?? ''}::${request.startDateTime ?? ''}::${request.endDateTime ?? ''}::${size}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        sourceUrl: cached.sourceUrl,
        events: cached.events.map((e) => ({ ...e, truthTier: 'cached' as const })),
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          sourceUrl: cached.sourceUrl,
          events: cached.events.map((e) => ({ ...e, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Ticketmaster Discovery lookup.',
        events: [],
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          sourceUrl: cached.sourceUrl,
          events: cached.events.map((e) => ({ ...e, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Ticketmaster Discovery API is currently in HTTP 429 cooldown.',
        events: [],
      };
    }

    // Promise-queue serialized 5 req/s spacing guard
    await this.#rateLimiter.waitTurn();
    const callNow = this.#nowFn();

    const safeParams = new URLSearchParams({
      city,
      size: String(size),
    });
    if (request.keyword) {
      safeParams.set('keyword', request.keyword.trim());
    }
    if (request.startDateTime) {
      safeParams.set('startDateTime', request.startDateTime);
    }
    if (request.endDateTime) {
      safeParams.set('endDateTime', request.endDateTime);
    }
    // Redacted URL for provenance (never exposes apikey!)
    const redactedSourceUrl = `${this.#baseUrl}?${safeParams.toString()}`;

    const fetchParams = new URLSearchParams(safeParams);
    fetchParams.set('apikey', apiKey);
    const fetchUrl = `${this.#baseUrl}?${fetchParams.toString()}`;

    try {
      const response = await this.#fetchFn(fetchUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: withDefaultTimeout(request.signal),
      });

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          callNow.getTime(),
        );
        this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds,
          gapReason: 'provider_cooldown',
          detail: 'Ticketmaster Discovery API returned HTTP 429.',
          events: [],
        };
      }

      if (response.status === 401 || response.status === 403) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'portal_gated',
          detail: `Ticketmaster rejected API key with HTTP ${response.status}.`,
          events: [],
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Ticketmaster Discovery API returned HTTP ${response.status}.`,
          events: [],
        };
      }

      const payload = (await response.json()) as TicketmasterResponse;
      const events: TicketmasterEventItem[] = [];

      for (const raw of payload._embedded?.events ?? []) {
        const id = raw.id?.trim();
        const name = raw.name?.trim();
        const url = raw.url?.trim();
        if (!id || !name || !url || !url.startsWith('https://')) {
          continue;
        }

        const venueObj = raw._embedded?.venues?.[0];
        const range = raw.priceRanges?.[0];
        const minCents =
          range?.min !== undefined ? parseAmountToCents(String(range.min)) : null;
        const maxCents =
          range?.max !== undefined ? parseAmountToCents(String(range.max)) : null;
        const hasPrice = minCents !== null || maxCents !== null;

        events.push({
          id,
          name,
          localDate: raw.dates?.start?.localDate ?? null,
          localTime: raw.dates?.start?.localTime ?? null,
          venue: venueObj?.name ?? null,
          city: venueObj?.city?.name ?? city,
          url,
          currency: hasPrice ? (range?.currency ?? 'USD').toUpperCase() : null,
          minCents,
          maxCents,
          priceGap: hasPrice
            ? null
            : {
                status: 'gap',
                valueCents: null,
                gapReason: 'no_coverage',
                detail:
                  'Ticketmaster event omitted priceRanges; verify live pricing on official event URL.',
              },
          source: TM_SOURCE,
          fetchedAt: callNow.toISOString(),
          truthTier: 'live',
          bookability: hasPrice ? 'indicative_lead' : 'identity_only',
        });
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (events.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Ticketmaster returned 0 matching events for "${city}".`,
          events: [],
        };
      }

      this.#cache.set(cacheKey, {
        events,
        sourceUrl: redactedSourceUrl,
        fetchedAtMs: callNow.getTime(),
      });

      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        sourceUrl: redactedSourceUrl,
        events,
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
        detail: `Ticketmaster request failed cleanly: ${message}`,
        events: [],
      };
    }
  }
}
