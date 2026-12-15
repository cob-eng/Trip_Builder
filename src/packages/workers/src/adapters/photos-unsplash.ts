import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';
import { hasAiGeneratedSignal } from './photos-wikimedia.js';

export interface UnsplashPhotoCandidate {
  readonly id: string;
  readonly title: string;
  readonly imageUrl: string;
  readonly thumbUrl: string;
  readonly width: number;
  readonly height: number;
  readonly license: 'Unsplash License';
  readonly photographerName: string;
  readonly photographerProfileUrl: string;
  readonly unsplashAttributionUrl: string;
  readonly attributionText: string;
  readonly sourcePageUrl: string;
  readonly downloadLocationUrl: string;
  /** Unsplash API guidelines: MUST hotlink photo.urls and NEVER bulk-cache image binaries locally. */
  readonly hotlinkOnly: true;
  readonly localCacheAllowed: false;
  readonly neverUseAsBookingUrl: true;
  readonly source: 'Unsplash API';
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export interface UnsplashSearchRequest {
  readonly query: string;
  readonly perPage?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type UnsplashSearchResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly sourceUrl: string;
      readonly candidates: readonly UnsplashPhotoCandidate[];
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

export interface UnsplashPhotoAdapterOptions {
  /** Key-gated via UNSPLASH_ACCESS_KEY. Never hardcode! */
  readonly accessKey?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly baseUrl?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface UnsplashRawPhoto {
  readonly id?: string;
  readonly width?: number;
  readonly height?: number;
  readonly alt_description?: string | null;
  readonly description?: string | null;
  readonly urls?: {
    readonly regular?: string;
    readonly small?: string;
  };
  readonly links?: {
    readonly html?: string;
    readonly download_location?: string;
  };
  readonly user?: {
    readonly name?: string;
    readonly links?: {
      readonly html?: string;
    };
  };
}

interface UnsplashSearchResponse {
  readonly results?: readonly UnsplashRawPhoto[];
}

const DEFAULT_UNSPLASH_BASE = 'https://api.unsplash.com/search/photos';
const UNSPLASH_ALLOWED_HOSTS = ['api.unsplash.com'] as const;
const UTM_QUERY = 'utm_source=tripbuilderport&utm_medium=referral';
const UNSPLASH_HOME_UTM = `https://unsplash.com/?${UTM_QUERY}`;

function appendUnsplashUtm(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  parsed.searchParams.set('utm_source', 'tripbuilderport');
  parsed.searchParams.set('utm_medium', 'referral');
  return parsed.toString();
}

/**
 * Key-gated Unsplash API adapter (`UNSPLASH_ACCESS_KEY`).
 * Fail-closed `portal_gated` when key unset; enforces `hotlinkOnly: true`, `localCacheAllowed: false`,
 * mandatory photographer attribution with UTM referral params, and `downloadLocationUrl`.
 */
export class UnsplashPhotoAdapter {
  readonly providerId = 'unsplash';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'unsplash',
    category: 'photo',
    keyRequired: true,
    commercialSafe: true,
    bookability: 'meta',
    hasSla: true,
    isReadOnlySearch: true,
  };

  readonly #accessKey: string | undefined;
  readonly #env: Readonly<Record<string, string | undefined>>;
  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<
    string,
    { candidates: readonly UnsplashPhotoCandidate[]; sourceUrl: string; fetchedAtMs: number }
  >();

  constructor(options: UnsplashPhotoAdapterOptions = {}) {
    this.#accessKey = options.accessKey;
    this.#env = options.env ?? process.env;
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_UNSPLASH_BASE,
      UNSPLASH_ALLOWED_HOSTS,
      'UnsplashPhotoAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 24 * 60 * 60 * 1000);
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  #resolveAccessKey(): string | undefined {
    const raw = this.#accessKey ?? this.#env['UNSPLASH_ACCESS_KEY'];
    const trimmed = raw?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    return this.#resolveAccessKey() !== undefined;
  }

  async searchPhotos(request: UnsplashSearchRequest): Promise<UnsplashSearchResult> {
    const accessKey = this.#resolveAccessKey();
    if (!accessKey) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'UNSPLASH_ACCESS_KEY is not configured; skipped Unsplash API photo search.',
        candidates: [],
      };
    }

    const query = request.query.trim();
    if (!query) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'Empty photo search query.',
        candidates: [],
      };
    }

    const perPage = Math.min(20, Math.max(1, request.perPage ?? 8));
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const cacheKey = `${query.toLowerCase()}::${perPage}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        sourceUrl: cached.sourceUrl,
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
          candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Unsplash photo search.',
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
          candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'stale' as const })),
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Unsplash API is currently in HTTP 429 cooldown.',
        candidates: [],
      };
    }

    const params = new URLSearchParams({
      query,
      per_page: String(perPage),
      orientation: 'landscape',
    });
    const sourceUrl = `${this.#baseUrl}?${params.toString()}`;

    try {
      const response = await this.#fetchFn(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Accept-Version': 'v1',
          Authorization: `Client-ID ${accessKey}`,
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
          detail: 'Unsplash API returned HTTP 429 rate limit.',
          candidates: [],
        };
      }

      if (response.status === 401 || response.status === 403) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'portal_gated',
          detail: `Unsplash API rejected credentials with HTTP ${response.status}.`,
          candidates: [],
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Unsplash API returned HTTP ${response.status}.`,
          candidates: [],
        };
      }

      const payload = (await response.json()) as UnsplashSearchResponse;
      const seenUrls = new Set<string>();
      const candidates: UnsplashPhotoCandidate[] = [];

      for (const raw of payload.results ?? []) {
        const id = raw.id?.trim();
        const imageUrl = raw.urls?.regular?.trim();
        const thumbUrl = raw.urls?.small?.trim() || imageUrl;
        const photographerName = raw.user?.name?.trim();
        const rawProfileUrl = raw.user?.links?.html?.trim();
        const downloadLocationUrl = raw.links?.download_location?.trim();
        const rawPhotoPage = raw.links?.html?.trim();
        const title = (raw.alt_description ?? raw.description ?? `Unsplash photo ${id ?? ''}`).trim();

        if (
          !id ||
          !imageUrl ||
          !thumbUrl ||
          !imageUrl.startsWith('https://') ||
          !thumbUrl.startsWith('https://') ||
          !photographerName ||
          !rawProfileUrl ||
          !rawProfileUrl.startsWith('https://') ||
          !downloadLocationUrl ||
          !downloadLocationUrl.startsWith('https://') ||
          !rawPhotoPage ||
          !rawPhotoPage.startsWith('https://') ||
          hasAiGeneratedSignal(`${title} ${photographerName}`) ||
          seenUrls.has(imageUrl)
        ) {
          continue;
        }

        seenUrls.add(imageUrl);
        const photographerProfileUrl = appendUnsplashUtm(rawProfileUrl);
        const sourcePageUrl = appendUnsplashUtm(rawPhotoPage);

        candidates.push({
          id,
          title,
          imageUrl,
          thumbUrl,
          width: raw.width ?? 0,
          height: raw.height ?? 0,
          license: 'Unsplash License',
          photographerName,
          photographerProfileUrl,
          unsplashAttributionUrl: UNSPLASH_HOME_UTM,
          attributionText: `Photo by ${photographerName} on Unsplash (${photographerProfileUrl})`,
          sourcePageUrl,
          downloadLocationUrl,
          hotlinkOnly: true,
          localCacheAllowed: false,
          neverUseAsBookingUrl: true,
          source: 'Unsplash API',
          fetchedAt: now.toISOString(),
          truthTier: 'live',
        });
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (candidates.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Unsplash API returned 0 attributed photo candidates for "${query}".`,
          candidates: [],
        };
      }

      this.#cache.set(cacheKey, { candidates, sourceUrl, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        sourceUrl,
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
        detail: `Unsplash photo search failed cleanly: ${message}`,
        candidates: [],
      };
    }
  }
}
