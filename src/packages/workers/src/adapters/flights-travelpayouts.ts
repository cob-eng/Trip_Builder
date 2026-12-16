import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseAmountToCents, parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export type TravelpayoutsMatchGranularity = 'exact_date' | 'month_window' | 'split_one_way';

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
  readonly matchGranularity?: TravelpayoutsMatchGranularity | undefined;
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
  /** Default true: if exact-date search returns 0 cached leads, fall back to YYYY-MM month window and split one-way legs. */
  readonly allowMonthFallback?: boolean | undefined;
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
const TP_MONTH_SOURCE = 'Travelpayouts / Aviasales Data API v3 (cached month-window lead)';
const TP_SPLIT_SOURCE = 'Travelpayouts / Aviasales Data API v3 (2x one-way cached leads)';

function isoDayDiffMs(departIso: string, targetIso: string): number {
  const a = Date.parse(`${departIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${targetIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.MAX_SAFE_INTEGER;
  return Math.abs(a - b);
}

function sortByClosestDateThenPrice(
  rows: readonly TravelpayoutsIndicativeFlightLead[],
  targetDepartDate: string,
): TravelpayoutsIndicativeFlightLead[] {
  return [...rows].sort((a, b) => {
    const diffA = isoDayDiffMs(a.departureAt, targetDepartDate);
    const diffB = isoDayDiffMs(b.departureAt, targetDepartDate);
    if (diffA !== diffB) return diffA - diffB;
    return a.valueCents - b.valueCents;
  });
}

type RawFetchOutcome =
  | {
      readonly ok: true;
      readonly httpStatus: number;
      readonly rows: TravelpayoutsIndicativeFlightLead[];
    }
  | {
      readonly ok: false;
      readonly result: TravelpayoutsSearchResult;
    };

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

  async #fetchRawLeads(args: {
    readonly token: string;
    readonly origin: string;
    readonly destination: string;
    readonly departParam: string;
    readonly returnParam?: string | undefined;
    readonly currency: string;
    readonly limit: number;
    readonly matchGranularity: TravelpayoutsMatchGranularity;
    readonly source: string;
    readonly now: Date;
    readonly signal?: AbortSignal | undefined;
    readonly deferCooldownRecord?: boolean | undefined;
  }): Promise<RawFetchOutcome> {
    const {
      token,
      origin,
      destination,
      departParam,
      returnParam,
      currency,
      limit,
      matchGranularity,
      source,
      now,
      signal,
    } = args;
    const nowMs = now.getTime();
    const params = new URLSearchParams({
      origin,
      destination,
      departure_at: departParam,
      currency: currency.toLowerCase(),
      limit: String(limit),
      sorting: 'price',
    });
    if (returnParam) {
      params.set('return_at', returnParam);
    }
    const sourceUrl = `${this.#baseUrl}?${params.toString()}`;

    const deferCooldownRecord: boolean = args.deferCooldownRecord === true;
    try {
      const response = await this.#fetchFn(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Access-Token': token,
        },
        signal: withDefaultTimeout(signal),
      });

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          nowMs,
        );
        if (!deferCooldownRecord) {
          this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        }
        return {
          ok: false,
          result: {
            status: 'rate_limited',
            httpStatus: 429,
            retryAfterSeconds,
            gapReason: 'provider_cooldown',
            detail: 'Travelpayouts Data API v3 returned HTTP 429.',
            rows: [],
          },
        };
      }

      if (response.status === 401 || response.status === 403) {
        if (!deferCooldownRecord) {
          this.#cooldowns.releaseProbe(this.providerId);
        }
        return {
          ok: false,
          result: {
            status: 'gap',
            httpStatus: response.status,
            gapReason: 'portal_gated',
            detail: `Travelpayouts rejected X-Access-Token with HTTP ${response.status}.`,
            valueCents: null,
            rows: [],
          },
        };
      }

      if (!response.ok) {
        if (!deferCooldownRecord) {
          this.#cooldowns.releaseProbe(this.providerId);
        }
        return {
          ok: false,
          result: {
            status: 'gap',
            httpStatus: response.status,
            gapReason: 'no_coverage',
            detail: `Travelpayouts Data API v3 returned HTTP ${response.status}.`,
            valueCents: null,
            rows: [],
          },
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
          source,
          sourceUrl,
          fetchedAt: now.toISOString(),
          matchGranularity,
          truthStatus: 'cached',
          bookability: 'indicative_lead',
          quarantinedFromBookableTotals: true,
        });
      }

      return {
        ok: true,
        httpStatus: response.status,
        rows,
      };
    } catch (err: unknown) {
      if (!deferCooldownRecord) {
        this.#cooldowns.releaseProbe(this.providerId);
      }
      if (signal?.aborted) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        result: {
          status: 'gap',
          gapReason: 'no_coverage',
          detail: `Travelpayouts request failed cleanly: ${message}`,
          valueCents: null,
          rows: [],
        },
      };
    }
  }

  async #fetchOneWayWithMonthFallback(args: {
    readonly token: string;
    readonly origin: string;
    readonly destination: string;
    readonly departDate: string;
    readonly currency: string;
    readonly limit: number;
    readonly now: Date;
    readonly signal?: AbortSignal | undefined;
    readonly deferCooldownRecord?: boolean | undefined;
  }): Promise<RawFetchOutcome> {
    const exact = await this.#fetchRawLeads({
      token: args.token,
      origin: args.origin,
      destination: args.destination,
      departParam: args.departDate,
      currency: args.currency,
      limit: args.limit,
      matchGranularity: 'exact_date',
      source: TP_SOURCE,
      now: args.now,
      signal: args.signal,
      deferCooldownRecord: args.deferCooldownRecord,
    });
    if (!exact.ok || exact.rows.length > 0) {
      return exact;
    }

    if (args.departDate.length >= 7) {
      const monthRes = await this.#fetchRawLeads({
        token: args.token,
        origin: args.origin,
        destination: args.destination,
        departParam: args.departDate.slice(0, 7),
        currency: args.currency,
        limit: Math.max(args.limit, 10),
        matchGranularity: 'month_window',
        source: TP_MONTH_SOURCE,
        now: args.now,
        signal: args.signal,
        deferCooldownRecord: args.deferCooldownRecord,
      });
      if (!monthRes.ok) {
        return monthRes;
      }
      if (monthRes.rows.length > 0) {
        return {
          ok: true,
          httpStatus: monthRes.httpStatus,
          rows: sortByClosestDateThenPrice(monthRes.rows, args.departDate),
        };
      }
    }

    return exact;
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
    const cacheKey = `${origin}-${destination}:${request.departDate}:${request.returnDate ?? ''}:${currency}:${limit}:${request.allowMonthFallback === false ? 'exact' : 'fb'}`;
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

    // Attempt 1: Exact departure_at (+ return_at if roundtrip)
    const exactOutcome = await this.#fetchRawLeads({
      token,
      origin,
      destination,
      departParam: request.departDate,
      returnParam: request.returnDate,
      currency,
      limit,
      matchGranularity: 'exact_date',
      source: TP_SOURCE,
      now,
      signal: request.signal,
    });
    if (!exactOutcome.ok) {
      return exactOutcome.result;
    }

    let finalHttpStatus = exactOutcome.httpStatus;
    let finalRows: TravelpayoutsIndicativeFlightLead[] = exactOutcome.rows;
    const allowFallback = request.allowMonthFallback !== false;

    // Attempt 2: YYYY-MM month window fallback (only after HTTP 200 with 0 exact leads)
    if (finalRows.length === 0 && allowFallback && request.departDate.length >= 7) {
      const departMonth = request.departDate.slice(0, 7);
      const returnMonth =
        request.returnDate && request.returnDate.length >= 7
          ? request.returnDate.slice(0, 7)
          : undefined;
      const monthOutcome = await this.#fetchRawLeads({
        token,
        origin,
        destination,
        departParam: departMonth,
        returnParam: returnMonth,
        currency,
        limit: Math.max(limit, 10),
        matchGranularity: 'month_window',
        source: TP_MONTH_SOURCE,
        now,
        signal: request.signal,
      });
      if (!monthOutcome.ok) {
        return monthOutcome.result;
      }
      finalHttpStatus = monthOutcome.httpStatus;
      if (monthOutcome.rows.length > 0) {
        finalRows = sortByClosestDateThenPrice(monthOutcome.rows, request.departDate);
      }
    }

    // Attempt 3: Split roundtrip into parallel outbound + return one-way lookups (with month fallback)
    if (finalRows.length === 0 && allowFallback && request.returnDate) {
      const [outOutcome, retOutcome] = await Promise.all([
        this.#fetchOneWayWithMonthFallback({
          token,
          origin,
          destination,
          departDate: request.departDate,
          currency,
          limit: Math.max(limit, 10),
          now,
          signal: request.signal,
          deferCooldownRecord: true,
        }),
        this.#fetchOneWayWithMonthFallback({
          token,
          origin: destination,
          destination: origin,
          departDate: request.returnDate,
          currency,
          limit: Math.max(limit, 10),
          now,
          signal: request.signal,
          deferCooldownRecord: true,
        }),
      ]);

      // Propagate 429 rate limits cleanly with a single recordRateLimit call (prioritizing 429 over gap)
      const rateLimited = [outOutcome, retOutcome]
        .filter((o): o is Extract<RawFetchOutcome, { ok: false }> => !o.ok && o.result.status === 'rate_limited');
      if (rateLimited.length > 0) {
        const retrySecs = rateLimited
          .map((o) => (o.result.status === 'rate_limited' ? o.result.retryAfterSeconds : undefined))
          .filter((v): v is number => typeof v === 'number');
        const maxRetry = retrySecs.length > 0 ? Math.max(...retrySecs) : undefined;
        this.#cooldowns.recordRateLimit(this.providerId, maxRetry);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          ...(maxRetry !== undefined ? { retryAfterSeconds: maxRetry } : {}),
          gapReason: 'provider_cooldown',
          detail: 'Travelpayouts Data API v3 returned HTTP 429.',
          rows: [],
        };
      }

      if (!outOutcome.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return outOutcome.result;
      }
      if (!retOutcome.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return retOutcome.result;
      }

      finalHttpStatus = outOutcome.httpStatus;
      // Pair chronologically valid outbound + return rows (return departure day >= outbound departure day)
      let outBest: TravelpayoutsIndicativeFlightLead | undefined;
      let retBest: TravelpayoutsIndicativeFlightLead | undefined;
      for (const candidateOut of outOutcome.rows) {
        const outDay = candidateOut.departureAt.slice(0, 10);
        const matchingRet = retOutcome.rows.find(
          (r) => r.currency === candidateOut.currency && r.departureAt.slice(0, 10) >= outDay,
        );
        if (matchingRet) {
          outBest = candidateOut;
          retBest = matchingRet;
          break;
        }
      }

      if (outBest && retBest) {
        const combinedAirline =
          outBest.airline === retBest.airline
            ? outBest.airline
            : `${outBest.airline}/${retBest.airline}`;
        finalRows = [
          {
            originIata: origin,
            destinationIata: destination,
            airline: combinedAirline,
            flightNumber: outBest.flightNumber,
            departureAt: outBest.departureAt,
            returnAt: retBest.departureAt,
            transfers: Math.max(outBest.transfers, retBest.transfers),
            valueCents: outBest.valueCents + retBest.valueCents,
            currency: outBest.currency,
            deepLink: outBest.deepLink,
            source: TP_SPLIT_SOURCE,
            sourceUrl: outBest.sourceUrl,
            fetchedAt: now.toISOString(),
            matchGranularity: 'split_one_way',
            truthStatus: 'cached',
            bookability: 'indicative_lead',
            quarantinedFromBookableTotals: true,
          },
        ];
      }
    }

    this.#cooldowns.recordSuccess(this.providerId);

    if (finalRows.length === 0) {
      return {
        status: 'gap',
        httpStatus: finalHttpStatus,
        gapReason: 'no_coverage',
        detail: `Travelpayouts returned 0 cached leads for ${origin}->${destination} around ${request.departDate}.`,
        valueCents: null,
        rows: [],
      };
    }

    this.#cache.set(cacheKey, { rows: finalRows, fetchedAtMs: nowMs });
    return {
      status: 'ok',
      httpStatus: finalHttpStatus,
      cached: false,
      rows: finalRows,
    };
  }
}
