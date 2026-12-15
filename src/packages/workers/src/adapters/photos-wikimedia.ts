import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export interface WikimediaPhotoCandidate {
  readonly title: string;
  readonly imageUrl: string;
  readonly thumbUrl: string;
  readonly license: string;
  readonly artist: string;
  readonly attributionText: string;
  readonly sourcePageUrl: string;
  readonly width: number;
  readonly height: number;
  readonly localCacheAllowed: true;
  readonly neverUseAsBookingUrl: true;
  readonly source: 'Wikimedia Commons';
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export interface WikimediaPhotoSearchRequest {
  readonly query: string;
  readonly limit?: number | undefined;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type WikimediaPhotoSearchResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly sourceUrl: string;
      readonly candidates: readonly WikimediaPhotoCandidate[];
      readonly rejectedCount: number;
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly candidates: readonly [];
      readonly rejectedCount: number;
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly candidates: readonly [];
      readonly rejectedCount: number;
    };

export interface WikimediaCommonsPhotoAdapterOptions {
  readonly baseUrl?: string | undefined;
  /** Default: 90 days. */
  readonly ttlMs?: number | undefined;
  /** Wikimedia requires a descriptive User-Agent header. */
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface WikimediaImageInfo {
  readonly url?: string;
  readonly thumburl?: string;
  readonly descriptionurl?: string;
  readonly width?: number;
  readonly height?: number;
  readonly mime?: string;
  readonly extmetadata?: {
    readonly LicenseShortName?: { readonly value?: string };
    readonly UsageTerms?: { readonly value?: string };
    readonly Artist?: { readonly value?: string };
    readonly Attribution?: { readonly value?: string };
    readonly ImageDescription?: { readonly value?: string };
    readonly Categories?: { readonly value?: string };
  };
}

interface WikimediaPage {
  readonly title?: string;
  readonly imageinfo?: readonly WikimediaImageInfo[];
}

interface WikimediaQueryResponse {
  readonly error?: {
    readonly code?: string;
    readonly info?: string;
  };
  readonly query?: {
    readonly pages?: Record<string, WikimediaPage>;
  };
}

const DEFAULT_COMMONS_URL = 'https://commons.wikimedia.org/w/api.php';
const COMMONS_ALLOWED_HOSTS = ['commons.wikimedia.org'] as const;
const DEFAULT_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_USER_AGENT =
  'TripBuilderPort/1.0 (read-only open-license photo manifest; https://github.com/tripbuilderport)';

const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const AI_SIGNAL_PATTERN =
  /(?<![A-Za-z0-9])(ai[-_ ]generated|midjourney|dall[-_ ]?e|stable[-_ ]diffusion|artificial[-_ ]intelligence|synthetic[-_ ]image|flux\.?1|imagen|generated[-_ ]by[-_ ]ai)(?![A-Za-z0-9])/i;

const NON_PHOTO_TITLE_PATTERN =
  /(?<![A-Za-z0-9])(locator[-_ ]map|flag[-_ ]of|coat[-_ ]of[-_ ]arms|emblem|logo|diagram|map[-_ ]of|icon)(?![A-Za-z0-9])/i;

const DISALLOWED_LICENSE_PATTERN =
  /\b(nc|non[- ]?commercial|nd|no[- ]?derivatives|fair[- ]?use|copyrighted|all[- ]rights[- ]reserved|restricted|unknown)\b/i;

const ALLOWED_OPEN_LICENSE_PATTERN =
  /^(cc0(?:\s*\d(?:\.\d)?)?|cc[- ]by(?:[- ]sa)?(?:\s*\d(?:\.\d)?)?(?:\s+[a-z]{2})?|public\s+domain|pd(?:-[a-z0-9-]+)?)$/i;

export function stripHtmlTags(raw: string | undefined): string {
  if (!raw) {
    return '';
  }
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCommercialSafeOpenLicense(rawLicense: string | undefined): boolean {
  if (!rawLicense) {
    return false;
  }
  const normalized = stripHtmlTags(rawLicense)
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || DISALLOWED_LICENSE_PATTERN.test(normalized)) {
    return false;
  }
  if (/^pd-ineligible$/i.test(normalized)) {
    return false;
  }
  return ALLOWED_OPEN_LICENSE_PATTERN.test(normalized);
}

export function hasAiGeneratedSignal(text: string): boolean {
  return AI_SIGNAL_PATTERN.test(text);
}

/**
 * Wikimedia Commons Action API adapter (90d TTL, strict commercial-safe CC0/CC-BY/CC-BY-SA/PD filter).
 * Rejects non-free, NC/ND, AI-tagged, SVG/diagram, and ambiguous files; flags neverUseAsBookingUrl=true.
 */
export class WikimediaCommonsPhotoAdapter {
  readonly providerId = 'wikimedia_commons';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'wikimedia_commons',
    category: 'photo',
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
  readonly #cache = new Map<
    string,
    {
      candidates: readonly WikimediaPhotoCandidate[];
      rejectedCount: number;
      sourceUrl: string;
      fetchedAtMs: number;
    }
  >();

  constructor(options: WikimediaCommonsPhotoAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_COMMONS_URL,
      COMMONS_ALLOWED_HOSTS,
      'WikimediaCommonsPhotoAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? DEFAULT_TTL_MS);
    const ua = (options.userAgent ?? DEFAULT_USER_AGENT).trim();
    if (ua.length < 10) {
      throw new Error('WikimediaCommonsPhotoAdapter requires a descriptive User-Agent.');
    }
    this.#userAgent = ua;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  async searchPhotos(request: WikimediaPhotoSearchRequest): Promise<WikimediaPhotoSearchResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const query = request.query.trim();
    const limit = Math.min(20, Math.max(1, request.limit ?? 8));

    if (!query) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: 'Empty photo search subject.',
        candidates: [],
        rejectedCount: 0,
      };
    }

    const cacheKey = `${query.toLowerCase()}::${limit}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        sourceUrl: cached.sourceUrl,
        candidates: cached.candidates.map((c) => ({ ...c, truthTier: 'cached' as const })),
        rejectedCount: cached.rejectedCount,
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
          rejectedCount: cached.rejectedCount,
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Wikimedia Commons photo query.',
        candidates: [],
        rejectedCount: 0,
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
          rejectedCount: cached.rejectedCount,
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Wikimedia Commons provider is currently in HTTP 429 cooldown.',
        candidates: [],
        rejectedCount: 0,
      };
    }

    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: `${query} filetype:bitmap`,
      gsrlimit: String(Math.min(25, limit * 2)),
      prop: 'imageinfo',
      iiprop: 'url|extmetadata|size|mime',
      iiurlwidth: '1200',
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
          detail: 'Wikimedia Commons Action API returned HTTP 429.',
          candidates: [],
          rejectedCount: 0,
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Wikimedia Commons Action API returned HTTP ${response.status}.`,
          candidates: [],
          rejectedCount: 0,
        };
      }

      const payload = (await response.json()) as WikimediaQueryResponse;
      if (payload.error) {
        const errCode = payload.error.code ?? 'mediawiki_error';
        const errInfo = payload.error.info ?? 'Wikimedia Commons API error';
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
            detail: `Wikimedia Commons API transient overload (${errCode}): ${errInfo}`,
            candidates: [],
            rejectedCount: 0,
          };
        }
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `Wikimedia Commons API error (${errCode}): ${errInfo}`,
          candidates: [],
          rejectedCount: 0,
        };
      }

      const pages = Object.values(payload.query?.pages ?? {});
      const seenUrls = new Set<string>();
      const candidates: WikimediaPhotoCandidate[] = [];
      let rejectedCount = 0;

      for (const page of pages) {
        const info = page.imageinfo?.[0];
        const title = page.title?.trim() ?? '';
        if (!info || !title) {
          rejectedCount += 1;
          continue;
        }

        const mime = (info.mime ?? '').toLowerCase();
        const width = info.width ?? 0;
        const height = info.height ?? 0;
        const imageUrl = info.url?.trim() ?? '';
        const thumbUrl = info.thumburl?.trim() || imageUrl;
        const sourcePageUrl = info.descriptionurl?.trim() ?? '';

        const rawLicense =
          info.extmetadata?.LicenseShortName?.value ?? info.extmetadata?.UsageTerms?.value;
        const license = stripHtmlTags(rawLicense);
        const artist = stripHtmlTags(info.extmetadata?.Artist?.value) || 'Wikimedia Commons contributor';
        const description = stripHtmlTags(info.extmetadata?.ImageDescription?.value);
        const categories = stripHtmlTags(info.extmetadata?.Categories?.value);
        const rawAttribution = stripHtmlTags(info.extmetadata?.Attribution?.value);

        const combinedText = `${title} ${description} ${categories} ${artist}`;

        if (
          !ALLOWED_PHOTO_MIMES.has(mime) ||
          !imageUrl.startsWith('https://') ||
          !thumbUrl.startsWith('https://') ||
          !sourcePageUrl.startsWith('https://') ||
          width < 400 ||
          height < 300 ||
          NON_PHOTO_TITLE_PATTERN.test(title) ||
          !isCommercialSafeOpenLicense(license) ||
          hasAiGeneratedSignal(combinedText) ||
          seenUrls.has(imageUrl) ||
          seenUrls.has(sourcePageUrl)
        ) {
          rejectedCount += 1;
          continue;
        }

        seenUrls.add(imageUrl);
        seenUrls.add(sourcePageUrl);

        const attributionText =
          rawAttribution || `${artist} — ${license}, via Wikimedia Commons (${sourcePageUrl})`;

        candidates.push({
          title,
          imageUrl,
          thumbUrl,
          license,
          artist,
          attributionText,
          sourcePageUrl,
          width,
          height,
          localCacheAllowed: true,
          neverUseAsBookingUrl: true,
          source: 'Wikimedia Commons',
          fetchedAt: now.toISOString(),
          truthTier: 'live',
        });

        if (candidates.length >= limit) {
          break;
        }
      }

      this.#cooldowns.recordSuccess(this.providerId);

      if (candidates.length === 0) {
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `No commercial-safe open-licensed real photos qualified on Wikimedia Commons for "${query}" (${rejectedCount} rejected).`,
          candidates: [],
          rejectedCount,
        };
      }

      this.#cache.set(cacheKey, {
        candidates,
        rejectedCount,
        sourceUrl,
        fetchedAtMs: nowMs,
      });

      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        sourceUrl,
        candidates,
        rejectedCount,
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
        detail: `Wikimedia Commons photo search failed cleanly: ${message}`,
        candidates: [],
        rejectedCount: 0,
      };
    }
  }
}
