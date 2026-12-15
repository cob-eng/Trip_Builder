import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseAmountToCents, parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export interface TravelpayoutsIndicativeFlightLead {
  readonly originIata: string;
  readonly destinationIata: string;
  readonly airline: string;
  readonly flightNumber: string | null;
  readonly departureAt: string;
  readonly returnAt: string | null;
  readonly transfers: number;
  readonly valueCents: number;
  readonly currency: string;
  readonly deepLink: string | null;
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  /** Strictly cached or stale historical search prices — NEVER live checkout quotes! */
  readonly truthStatus: 'cached' | 'stale';
  /** Strictly indicative_lead — NEVER live_bookable! */
  readonly bookability: 'indicative_lead';
  readonly quarantinedFromBookableTotals: true;
}

export interface TravelpayoutsSearchRequest {
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departDate: string;
  readonly returnDate?: string | undefined;
  readonly currency?: string | undefined;
  readonly limit?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type TravelpayoutsSearchResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly rows: readonly TravelpayoutsIndicativeFlightLead[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly rows: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly valueCents: null;
      readonly rows: readonly [];
    };

export interface TravelpayoutsFlightsAdapterOptions {
  /** Key-gated via TRAVELPAYOUTS_API_TOKEN. Never hardcode! */
  readonly apiToken?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly baseUrl?: string | undefined;
  /** Enforced <= 24h TTL per Travelpayouts Data API v3 guidelines. */
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface TravelpayoutsItem {
  readonly origin?: string;
  readonly destination?: string;
  readonly airline?: string;
  readonly flight_number?: string | number;
  readonly departure_at?: string;
  readonly return_at?: string;
  readonly transfers?: number;
  readonly price?: number | string;
  readonly link?: string;
}

interface TravelpayoutsResponse {
  readonly success?: boolean;
  readonly currency?: string;
  readonly data?: readonly TravelpayoutsItem[];
}

const DEFAULT_TP_BASE = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const TP_ALLOWED_HOSTS = ['api.travelpayouts.com'] as const;
const MAX_TTL_MS = 24 * 60 * 60 * 1000;
const TP_SOURCE = 'Travelpayouts / Aviasales Data API v3 (cached indicative leads)';

/**
 * Key-gated Travelpayouts Data API v3 adapter (`TRAVELPAYOUTS_API_TOKEN`).
 * Fail-closed `portal_gated` when key unset. Enforces <=24h TTL and strictly tags
 * every returned row as `truthStatus: 'cached'` + `bookability: 'indicative_lead'` (NEVER `live_bookable`).
 */
export class TravelpayoutsFlightsAdapter {
  readonly providerId = 'travelpayouts';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'travelpayouts',
    category: 'flight',
    keyRequired: true,
    commercialSafe: true,
    bookability: 'indicative_lead',
    hasSla: true,
    isReadOnlySearch: true,
  };

  readonly #apiToken: string | undefined;
  readonly #env: Readonly<Record<string, string | undefined>>;
  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<
    string,
    { rows: readonly TravelpayoutsIndicativeFlightLead[]; fetchedAtMs: number }
  >();

  constructor(options: TravelpayoutsFlightsAdapterOptions = {}) {
    this.#apiToken = options.apiToken;
    this.#env = options.env ?? process.env;
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_TP_BASE,
      TP_ALLOWED_HOSTS,
      'TravelpayoutsFlightsAdapter',
    );
    this.#ttlMs = Math.min(MAX_TTL_MS, Math.max(1_000, options.ttlMs ?? MAX_TTL_MS));
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  #resolveToken(): string | undefined {
    const raw = this.#apiToken ?? this.#env['TRAVELPAYOUTS_API_TOKEN'];
    const trimmed = raw?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    return this.#resolveToken() !== undefined;
  }

  async searchIndicativeLeads(
    request: TravelpayoutsSearchRequest,
  ): Promise<TravelpayoutsSearchResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const token = this.#resolveToken();

    if (!token) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'TRAVELPAYOUTS_API_TOKEN is not configured; skipped Travelpayouts Data API v3.',
        valueCents: null,
        rows: [],
      };
    }

    const origin = request.originIata.trim().toUpperCase();
    const destination = request.destinationIata.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Invalid IATA pair for Travelpayouts: ${origin} -> ${destination}.`,
        valueCents: null,
        rows: [],
      };
    }

    const currency = (request.currency ?? 'USD').trim().toUpperCase();
    const limit = Math.min(30, Math.max(1, request.limit ?? 10));
    const cacheKey = `${origin}-${destination}:${request.departDate}:${request.returnDate ?? ''}:${currency}:${limit}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        rows: cached.rows,
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          rows: cached.rows.map((r) => ({ ...r, truthStatus: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Travelpayouts Data API v3 lookup.',
        valueCents: null,
        rows: [],
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          rows: cached.rows.map((r) => ({ ...r, truthStatus: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Travelpayouts Data API v3 is currently in HTTP 429 cooldown.',
        valueCents: null,
        rows: [],
      };
    }

    const params = new URLSearchParams({
      origin,
      destination,
      departure_at: request.departDate,
      currency: currency.toLowerCase(),
      limit: String(limit),
      sorting: 'price',
    });
    if (request.returnDate) {
      params.set('return_at', request.returnDate);
    }
    const sourceUrl = `${this.#baseUrl}?${params.toString()}`;

    try {
      const response = await this.#fetchFn(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Access-Token': token,
        },
        signal: withDefaultTimeout(request.signal),
      });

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
          detail: 'Travelpayouts Data API v3 returned HTTP 429.',
          rows: [],
        };
      }

      if (response.status === 401 || response.status === 403) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'portal_gated',
          detail: `Travelpayouts rejected X-Access-Token with HTTP ${response.status}.`,
          valueCents: null,
          rows: [],
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Travelpayouts Data API v3 returned HTTP ${response.status}.`,
          valueCents: null,
          rows: [],
        };
      }

      const payload = (await response.json()) as TravelpayoutsResponse;
      const respCurrency = (payload.currency ?? currency).toUpperCase();
      const rows: TravelpayoutsIndicativeFlightLead[] = [];

      for (const item of payload.data ?? []) {
        const rawPrice =
          typeof item.price === 'number'
            ? String(item.price)
            : typeof item.price === 'string'
              ? item.price
              : null;
        const valueCents = parseAmountToCents(rawPrice);
        if (valueCents === null || !item.departure_at) {
          continue;
        }
        const deepLink =
          item.link && item.link.startsWith('/')
            ? `https://www.aviasales.com${item.link}`
            : item.link && item.link.startsWith('https://')
              ? item.link
              : null;

        rows.push({
          originIata: (item.origin ?? origin).toUpperCase(),
          destinationIata: (item.destination ?? destination).toUpperCase(),
          airline: (item.airline ?? 'Unknown').toUpperCase(),
          flightNumber:
            item.flight_number !== undefined ? String(item.flight_number) : null,
          departureAt: item.departure_at,
          returnAt: item.return_at ?? null,
          transfers: typeof item.transfers === 'number' && item.transfers >= 0 ? item.transfers : 0,
          valueCents,
          currency: respCurrency,
          deepLink,
          source: TP_SOURCE,
          sourceUrl,
          fetchedAt: now.toISOString(),
          truthStatus: 'cached',
          bookability: 'indicative_lead',
          quarantinedFromBookableTotals: true,
        });
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (rows.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Travelpayouts returned 0 cached leads for ${origin}->${destination} on ${request.departDate}.`,
          valueCents: null,
          rows: [],
        };
      }

      this.#cache.set(cacheKey, { rows, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        rows,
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
        detail: `Travelpayouts request failed cleanly: ${message}`,
        valueCents: null,
        rows: [],
      };
    }
  }
}
