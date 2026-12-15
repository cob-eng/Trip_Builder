import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import {
  assertSafeHttpsBaseUrl,
  SerialRateLimiter,
  withDefaultTimeout,
} from './http-safety.js';
import { stripHtmlTags } from './photos-wikimedia.js';

export interface PlaceIdentityCandidate {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly city: string;
  readonly snippet: string;
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
  readonly bookability: 'identity_only';
  /** Strictly null — discovery sources NEVER emit bookable prices. */
  readonly priceCents: null;
}

export interface WikivoyageDiscoveryRequest {
  readonly city: string;
  readonly category?: string | undefined;
  readonly limit?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type WikivoyageDiscoveryResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly sourceUrl: string;
      readonly license: 'CC BY-SA 4.0';
      readonly candidates: readonly PlaceIdentityCandidate[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly candidates: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly candidates: readonly [];
    };

export interface WikivoyagePlacesAdapterOptions {
  readonly baseUrl?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface WikivoyageSearchResponse {
  readonly error?: {
    readonly code?: string;
    readonly info?: string;
  };
  readonly query?: {
    readonly search?: readonly {
      readonly pageid?: number;
      readonly title?: string;
      readonly snippet?: string;
    }[];
  };
}

const DEFAULT_WIKIVOYAGE_API = 'https://en.wikivoyage.org/w/api.php';
const WIKIVOYAGE_ALLOWED_HOSTS = ['en.wikivoyage.org'] as const;
const NOMINATIM_ALLOWED_HOSTS = ['nominatim.openstreetmap.org'] as const;
const DEFAULT_USER_AGENT =
  'TripBuilderPort/1.0 (read-only destination identity discovery; https://github.com/tripbuilderport)';
const WIKIVOYAGE_SOURCE = 'Wikivoyage (CC-BY-SA)';

/**
 * Wikivoyage MediaWiki API adapter (CC-BY-SA, zero API key).
 * Strictly `identity_only`: returns candidate attraction/district identities with ZERO prices.
 */
export class WikivoyagePlacesAdapter {
  readonly providerId = 'wikivoyage';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'wikivoyage',
    category: 'place',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'identity_only',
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
  readonly #cache = new Map<
    string,
    { candidates: readonly PlaceIdentityCandidate[]; sourceUrl: string; fetchedAtMs: number }
  >();

  constructor(options: WikivoyagePlacesAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_WIKIVOYAGE_API,
      WIKIVOYAGE_ALLOWED_HOSTS,
      'WikivoyagePlacesAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 30 * 24 * 60 * 60 * 1000);
    this.#userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  async discoverPlaces(request: WikivoyageDiscoveryRequest): Promise<WikivoyageDiscoveryResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const city = request.city.trim();
    const category = (request.category ?? 'attraction').trim();
    const limit = Math.min(20, Math.max(1, request.limit ?? 8));

    if (!city) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'City name is required for Wikivoyage place discovery.',
        candidates: [],
      };
    }

    const cacheKey = `${city.toLowerCase()}::${category.toLowerCase()}::${limit}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        sourceUrl: cached.sourceUrl,
        license: 'CC BY-SA 4.0',
        candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'cached' as const })),
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          sourceUrl: cached.sourceUrl,
          license: 'CC BY-SA 4.0',
          candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Wikivoyage discovery request.',
        candidates: [],
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          sourceUrl: cached.sourceUrl,
          license: 'CC BY-SA 4.0',
          candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Wikivoyage provider is currently in HTTP 429 cooldown.',
        candidates: [],
      };
    }

    const params = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: city,
      srnamespace: '0',
      srlimit: String(limit),
      format: 'json',
      origin: '*',
    });
    const sourceUrl = `${this.#baseUrl}?${params.toString()}`;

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
          detail: 'Wikivoyage MediaWiki API returned HTTP 429.',
          candidates: [],
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Wikivoyage MediaWiki API returned HTTP ${response.status}.`,
          candidates: [],
        };
      }

      const payload = (await response.json()) as WikivoyageSearchResponse;
      if (payload.error) {
        const errCode = payload.error.code ?? 'mediawiki_error';
        const errInfo = payload.error.info ?? 'Wikivoyage API error';
        if (
          errCode === 'cirrussearch-too-busy-error' ||
          errCode === 'ratelimited' ||
          errCode === 'maxlag'
        ) {
          this.#cooldowns.recordRateLimit(this.providerId);
          return {
            status: 'rate_limited',
            httpStatus: 429,
            gapReason: 'provider_cooldown',
            detail: `Wikivoyage API transient overload (${errCode}): ${errInfo}`,
            candidates: [],
          };
        }
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Wikivoyage API error (${errCode}): ${errInfo}`,
          candidates: [],
        };
      }

      const results = payload.query?.search ?? [];
      const candidates: PlaceIdentityCandidate[] = [];

      for (const item of results) {
        const title = item.title?.trim();
        if (!title) {
          continue;
        }
        const cleanSnippet = stripHtmlTags(item.snippet).slice(0, 280);
        const wikiSlug = encodeURIComponent(title.replace(/\s+/g, '_')).replace(/%2F/g, '/');
        candidates.push({
          id: `wikivoyage-${item.pageid ?? wikiSlug}`,
          name: title,
          category,
          city,
          snippet: cleanSnippet,
          source: WIKIVOYAGE_SOURCE,
          sourceUrl: `https://en.wikivoyage.org/wiki/${wikiSlug}`,
          fetchedAt: now.toISOString(),
          truthTier: 'live',
          bookability: 'identity_only',
          priceCents: null,
        });
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (candidates.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Wikivoyage returned 0 place candidates for "${city}".`,
          candidates: [],
        };
      }

      this.#cache.set(cacheKey, { candidates, sourceUrl, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        sourceUrl,
        license: 'CC BY-SA 4.0',
        candidates,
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
        detail: `Wikivoyage discovery failed cleanly: ${message}`,
        candidates: [],
      };
    }
  }
}

export interface GeocodedLocation {
  readonly lat: number;
  readonly lon: number;
  readonly displayName: string;
  readonly osmType: string | null;
  readonly osmId: number | null;
  readonly source: string;
  readonly sourceUrl: string;
  readonly license: 'ODbL 1.0';
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
  readonly bookability: 'identity_only';
}

export interface NominatimGeocodeRequest {
  readonly address: string;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type NominatimGeocodeResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly data: GeocodedLocation;
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
    };

export interface NominatimGeocoderAdapterOptions {
  readonly baseUrl?: string | undefined;
  /** Minimum spacing between consecutive live calls (enforced >= 1100ms per Nominatim usage policy). */
  readonly minIntervalMs?: number | undefined;
  readonly ttlMs?: number | undefined;
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
  readonly sleepFn?: ((ms: number) => Promise<void>) | undefined;
}

interface NominatimItem {
  readonly lat?: string;
  readonly lon?: string;
  readonly display_name?: string;
  readonly osm_type?: string;
  readonly osm_id?: number;
}

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_MIN_INTERVAL_MS = 1_100;
const NOMINATIM_SOURCE = 'OpenStreetMap Nominatim (ODbL)';

/**
 * OpenStreetMap Nominatim Geocoder (ODbL, zero API key).
 * Enforces >=1100ms polite rate spacing and descriptive User-Agent; never guesses coordinates.
 */
export class NominatimGeocoderAdapter {
  readonly providerId = 'nominatim_osm';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'nominatim_osm',
    category: 'place',
    keyRequired: false,
    commercialSafe: true,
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
  readonly #rateLimiter: SerialRateLimiter;
  readonly #cache = new Map<string, { data: GeocodedLocation; fetchedAtMs: number }>();

  constructor(options: NominatimGeocoderAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_NOMINATIM_URL,
      NOMINATIM_ALLOWED_HOSTS,
      'NominatimGeocoderAdapter',
    );
    const minIntervalMs = Math.max(
      NOMINATIM_MIN_INTERVAL_MS,
      options.minIntervalMs ?? NOMINATIM_MIN_INTERVAL_MS,
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 90 * 24 * 60 * 60 * 1000);
    const ua = (options.userAgent ?? DEFAULT_USER_AGENT).trim();
    if (ua.length < 10) {
      throw new Error('NominatimGeocoderAdapter requires a descriptive User-Agent.');
    }
    this.#userAgent = ua;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
    this.#rateLimiter = new SerialRateLimiter({
      minIntervalMs,
      nowFn: () => this.#nowFn().getTime(),
      sleepFn: options.sleepFn,
    });
  }

  isConfigured(): boolean {
    return true;
  }

  async geocodeAddress(request: NominatimGeocodeRequest): Promise<NominatimGeocodeResult> {
    const address = request.address.trim();
    if (!address) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'Empty address cannot be geocoded.',
      };
    }

    const nowMs = this.#nowFn().getTime();
    const cacheKey = address.toLowerCase();
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        data: { ...cached.data, truthTier: 'cached' },
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Nominatim geocoding request.',
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Nominatim geocoder is currently in HTTP 429 cooldown.',
      };
    }

    // Promise-queue serialized polite rate limiter (>=1100ms spacing even under concurrent calls)
    await this.#rateLimiter.waitTurn();
    const callNow = this.#nowFn();

    const params = new URLSearchParams({
      q: address,
      format: 'jsonv2',
      limit: '1',
      addressdetails: '1',
    });
    const sourceUrl = `${this.#baseUrl}?${params.toString()}`;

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
          callNow.getTime(),
        );
        this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds,
          gapReason: 'provider_cooldown',
          detail: 'Nominatim returned HTTP 429 rate limit.',
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Nominatim geocoder returned HTTP ${response.status}.`,
        };
      }

      const items = (await response.json()) as readonly NominatimItem[];
      const first = items[0];
      const lat = first?.lat !== undefined ? Number.parseFloat(first.lat) : Number.NaN;
      const lon = first?.lon !== undefined ? Number.parseFloat(first.lon) : Number.NaN;

      if (!first || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Nominatim returned no valid coordinates for address "${address}".`,
        };
      }

      this.#cooldowns.recordSuccess(this.providerId);
      const data: GeocodedLocation = {
        lat,
        lon,
        displayName: first.display_name ?? address,
        osmType: first.osm_type ?? null,
        osmId: typeof first.osm_id === 'number' ? first.osm_id : null,
        source: NOMINATIM_SOURCE,
        sourceUrl,
        license: 'ODbL 1.0',
        fetchedAt: callNow.toISOString(),
        truthTier: 'live',
        bookability: 'identity_only',
      };

      this.#cache.set(cacheKey, { data, fetchedAtMs: callNow.getTime() });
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
        detail: `Nominatim geocoding failed cleanly: ${message}`,
      };
    }
  }
}
