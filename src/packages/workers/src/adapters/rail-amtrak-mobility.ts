import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export interface OpenGtfsFeedMetadata {
  readonly providerId: 'amtrak_gtfs' | 'mobility_database';
  readonly name: string;
  readonly gtfsUrl: string;
  readonly catalogUrl: string;
  readonly keyRequired: false;
  readonly commercialSafe: true;
  readonly bookability: 'identity_only';
  readonly hasSla: false;
  readonly licenseNote: string;
  readonly fareGapReason: 'no_coverage';
}

const OPEN_RAIL_FEEDS: readonly OpenGtfsFeedMetadata[] = [
  {
    providerId: 'amtrak_gtfs',
    name: 'Amtrak Official Static GTFS Schedule Feed',
    gtfsUrl: 'https://content.amtrak.com/content/gtfs/GTFS.zip',
    catalogUrl: 'https://www.amtrak.com/gtfs',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'identity_only',
    hasSla: false,
    licenseNote: 'Public GTFS static schedules; local caching encouraged; schedules only (no live fares).',
    fareGapReason: 'no_coverage',
  },
  {
    providerId: 'mobility_database',
    name: 'MobilityData Mobility Database GTFS Catalog',
    gtfsUrl: 'https://api.mobilitydatabase.org/v1/gtfs_feeds',
    catalogUrl: 'https://mobilitydatabase.org/',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'identity_only',
    hasSla: false,
    licenseNote: 'Open global transit GTFS catalog; per-agency transit feed license applies; schedules only.',
    fareGapReason: 'no_coverage',
  },
];

/**
 * Open schedule / GTFS metadata helper for Amtrak GTFS and Mobility Database.
 * Strictly schedule/identity metadata only — NEVER fabricates rail fares.
 */
export class AmtrakMobilityCatalog {
  static getFeeds(): readonly OpenGtfsFeedMetadata[] {
    return OPEN_RAIL_FEEDS;
  }

  static getFeed(providerId: OpenGtfsFeedMetadata['providerId']): OpenGtfsFeedMetadata | undefined {
    return OPEN_RAIL_FEEDS.find((feed) => feed.providerId === providerId);
  }
}

export interface RailSchedulePriceGap {
  readonly status: 'gap';
  readonly valueCents: null;
  readonly gapReason: 'no_coverage';
  readonly detail: string;
}

export interface RailScheduleDurationRow {
  readonly originName: string;
  readonly destinationName: string;
  readonly departureIso: string;
  readonly arrivalIso: string;
  readonly durationMinutes: number;
  readonly transfers: number;
  readonly lines: readonly string[];
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
  readonly hasSla: false;
  readonly bookability: 'identity_only';
  /** Strictly null — DB transport.rest never provides bookable checkout fares. */
  readonly price: null;
  readonly priceGap: RailSchedulePriceGap;
}

export interface DbScheduleRequest {
  readonly fromStationId: string;
  readonly toStationId: string;
  readonly departureIso?: string | undefined;
  readonly results?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type DbScheduleResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly hasSla: false;
      readonly bookability: 'identity_only';
      readonly schedules: readonly RailScheduleDurationRow[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly hasSla: false;
      readonly bookability: 'identity_only';
      readonly schedules: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly hasSla: false;
      readonly bookability: 'identity_only';
      readonly schedules: readonly [];
    };

export interface DbTransportRestAdapterOptions {
  readonly baseUrl?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface DbJourneyLeg {
  readonly origin?: { readonly name?: string };
  readonly destination?: { readonly name?: string };
  readonly departure?: string;
  readonly arrival?: string;
  readonly line?: { readonly name?: string };
}

interface DbJourneysResponse {
  readonly journeys?: readonly {
    readonly legs?: readonly DbJourneyLeg[];
  }[];
}

const DEFAULT_DB_BASE = 'https://v6.db.transport.rest';
const DB_ALLOWED_HOSTS = ['v6.db.transport.rest'] as const;
const DB_SOURCE = 'DB transport.rest (community schedule wrapper, no SLA)';
const DEFAULT_USER_AGENT =
  'TripBuilderPort/1.0 (read-only rail schedule durations; https://github.com/tripbuilderport)';

/**
 * Optional DB `transport.rest` schedule-duration helper.
 * Explicitly flagged `hasSla: false, bookability: 'identity_only'`.
 * NEVER fabricates fares — emits explicit `gapReason: 'no_coverage'` for price.
 */
export class DbTransportRestScheduleAdapter {
  readonly providerId = 'db_transport_rest';
  readonly isReadOnlySearch = true as const;
  readonly hasSla = false as const;
  readonly bookability = 'identity_only' as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'db_transport_rest',
    category: 'ground',
    keyRequired: false,
    commercialSafe: false,
    bookability: 'identity_only',
    hasSla: false,
    isReadOnlySearch: true,
  };

  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #userAgent: string;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<
    string,
    { schedules: readonly RailScheduleDurationRow[]; fetchedAtMs: number }
  >();

  constructor(options: DbTransportRestAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_DB_BASE,
      DB_ALLOWED_HOSTS,
      'DbTransportRestScheduleAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 24 * 60 * 60 * 1000);
    this.#userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  async getScheduleDurations(request: DbScheduleRequest): Promise<DbScheduleResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const from = request.fromStationId.trim();
    const to = request.toStationId.trim();
    const results = Math.min(5, Math.max(1, request.results ?? 3));

    if (!from || !to) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'Both fromStationId and toStationId are required for DB schedule durations.',
        hasSla: false,
        bookability: 'identity_only',
        schedules: [],
      };
    }

    const cacheKey = `${from}->${to}::${request.departureIso ?? 'now'}::${results}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        hasSla: false,
        bookability: 'identity_only',
        schedules: cached.schedules.map((s) => ({ ...s, truthTier: 'cached' as const })),
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          hasSla: false,
          bookability: 'identity_only',
          schedules: cached.schedules.map((s) => ({ ...s, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live DB transport.rest schedule query.',
        hasSla: false,
        bookability: 'identity_only',
        schedules: [],
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          hasSla: false,
          bookability: 'identity_only',
          schedules: cached.schedules.map((s) => ({ ...s, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'DB transport.rest is currently in HTTP 429 cooldown.',
        hasSla: false,
        bookability: 'identity_only',
        schedules: [],
      };
    }

    const params = new URLSearchParams({
      from,
      to,
      results: String(results),
    });
    if (request.departureIso) {
      params.set('departure', request.departureIso);
    }
    const sourceUrl = `${this.#baseUrl}/journeys?${params.toString()}`;

    try {
      const response = await this.#fetchFn(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.#userAgent,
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
          detail: 'DB transport.rest returned HTTP 429.',
          hasSla: false,
          bookability: 'identity_only',
          schedules: [],
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `DB transport.rest returned HTTP ${response.status}.`,
          hasSla: false,
          bookability: 'identity_only',
          schedules: [],
        };
      }

      const payload = (await response.json()) as DbJourneysResponse;
      const schedules: RailScheduleDurationRow[] = [];

      for (const journey of payload.journeys ?? []) {
        const legs = journey.legs ?? [];
        const firstLeg = legs[0];
        const lastLeg = legs[legs.length - 1];
        if (!firstLeg?.departure || !lastLeg?.arrival) {
          continue;
        }
        const depMs = Date.parse(firstLeg.departure);
        const arrMs = Date.parse(lastLeg.arrival);
        if (Number.isNaN(depMs) || Number.isNaN(arrMs) || arrMs < depMs) {
          continue;
        }
        const durationMinutes = Math.round((arrMs - depMs) / 60_000);
        const lines = legs
          .map((l) => l.line?.name?.trim())
          .filter((n): n is string => Boolean(n));

        schedules.push({
          originName: firstLeg.origin?.name ?? from,
          destinationName: lastLeg.destination?.name ?? to,
          departureIso: firstLeg.departure,
          arrivalIso: lastLeg.arrival,
          durationMinutes,
          transfers: Math.max(0, legs.length - 1),
          lines,
          source: DB_SOURCE,
          sourceUrl,
          fetchedAt: now.toISOString(),
          truthTier: 'live',
          hasSla: false,
          bookability: 'identity_only',
          price: null,
          priceGap: {
            status: 'gap',
            valueCents: null,
            gapReason: 'no_coverage',
            detail:
              'DB transport.rest provides schedule durations only (no fares); verify ticket fare on official carrier site.',
          },
        });
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (schedules.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `DB transport.rest returned 0 valid schedules for ${from} -> ${to}.`,
          hasSla: false,
          bookability: 'identity_only',
          schedules: [],
        };
      }

      this.#cache.set(cacheKey, { schedules, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        hasSla: false,
        bookability: 'identity_only',
        schedules,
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
        detail: `DB transport.rest request failed cleanly: ${message}`,
        hasSla: false,
        bookability: 'identity_only',
        schedules: [],
      };
    }
  }
}
