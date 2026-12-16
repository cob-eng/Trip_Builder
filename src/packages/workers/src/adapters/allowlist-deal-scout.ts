import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { withDefaultTimeout } from './http-safety.js';

export interface AllowlistedFeedSource {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly url: string;
  readonly kind: 'rss_deal_feed' | 'open_tourism_api';
}

/**
 * Curated ToS-clean allowlist of public RSS deal feeds and open travel guides.
 * Strictly excludes Google Flights, Booking.com, Expedia, Kayak, Airbnb, Instagram, TikTok.
 */
export const DEFAULT_ALLOWLIST_SOURCES: readonly AllowlistedFeedSource[] = [
  {
    id: 'the-flight-deal-rss',
    name: 'The Flight Deal RSS',
    host: 'www.theflightdeal.com',
    url: 'https://www.theflightdeal.com/feed/',
    kind: 'rss_deal_feed',
  },
  {
    id: 'secret-flying-rss',
    name: 'Secret Flying RSS',
    host: 'www.secretflying.com',
    url: 'https://www.secretflying.com/feed/',
    kind: 'rss_deal_feed',
  },
  {
    id: 'wikivoyage-open',
    name: 'Wikivoyage Open Guide API',
    host: 'en.wikivoyage.org',
    url: 'https://en.wikivoyage.org/w/api.php',
    kind: 'open_tourism_api',
  },
] as const;

const BLOCKED_HOST_PATTERNS: readonly RegExp[] = [
  /(^|\.)google\.com$/i,
  /(^|\.)booking\.com$/i,
  /(^|\.)expedia\.com$/i,
  /(^|\.)kayak\.com$/i,
  /(^|\.)airbnb\.com$/i,
  /(^|\.)skyscanner\.(com|net)$/i,
  /(^|\.)tripadvisor\.com$/i,
  /(^|\.)instagram\.com$/i,
  /(^|\.)tiktok\.com$/i,
];

export interface ScoutedDealLead {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly publishedAt: string | null;
  readonly inferredPriceUsd: number | null;
  readonly matchedCities: readonly string[];
  readonly summary: string;
  readonly fetchedAt: string;
  /** Deal-blog / RSS leads are ALWAYS indicative cached leads — NEVER live_bookable checkout totals. */
  readonly truthTier: Extract<AdapterTruthTier, 'cached'>;
  readonly bookability: 'indicative_lead';
}

export type AllowlistScoutResult =
  | {
      readonly status: 'ok';
      readonly cached: boolean;
      readonly leads: readonly ScoutedDealLead[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly leads: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly leads: readonly [];
    };

export interface AllowlistDealScoutOptions {
  readonly sources?: readonly AllowlistedFeedSource[] | undefined;
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000;
const USER_AGENT =
  'TripBuilderPort/1.0 (read-only allowlisted RSS deal scout; non-commercial prototype)';

export function isUrlAllowedForScout(
  rawUrl: string,
  allowedHosts: ReadonlySet<string>,
): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only HTTPS URLs are permitted' };
  }
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOST_PATTERNS.some((rx) => rx.test(host))) {
    return { ok: false, reason: `Host ${host} is explicitly blocked (anti-scraping / ToS policy)` };
  }
  if (!allowedHosts.has(host)) {
    return { ok: false, reason: `Host ${host} is not in the curated allowlist` };
  }
  return { ok: true, url: parsed };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRssDealItems(
  xml: string,
  source: AllowlistedFeedSource,
  targetCities: readonly string[],
  fetchedAt: string,
): ScoutedDealLead[] {
  const leads: ScoutedDealLead[] = [];
  const itemRx = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = itemRx.exec(xml)) !== null && idx < 30) {
    const block = m[1] ?? '';
    const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '';
    const linkRaw = /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '';
    const pubRaw = /<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? '';
    const descRaw = /<description\b[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? '';

    const title = decodeXmlEntities(titleRaw);
    const link = decodeXmlEntities(linkRaw);
    const summary = decodeXmlEntities(descRaw).slice(0, 220);
    if (!title || !link.startsWith('https://')) continue;

    const priceMatch = /\$\s*([1-9]\d{1,3}(?:,\d{3})?)/.exec(`${title} ${summary}`);
    const inferredPriceUsd = priceMatch?.[1]
      ? Number(priceMatch[1].replace(/,/g, ''))
      : null;

    const hay = `${title} ${summary}`.toLowerCase();
    const matchedCities = targetCities.filter((c) => hay.includes(c.toLowerCase()));

    leads.push({
      id: `${source.id}-${idx++}`,
      sourceId: source.id,
      sourceName: source.name,
      title,
      sourceUrl: link,
      publishedAt: pubRaw ? decodeXmlEntities(pubRaw) : null,
      inferredPriceUsd:
        inferredPriceUsd !== null && Number.isFinite(inferredPriceUsd)
          ? inferredPriceUsd
          : null,
      matchedCities,
      summary,
      fetchedAt,
      truthTier: 'cached',
      bookability: 'indicative_lead',
    });
  }

  return leads;
}

/**
 * Curated Allowlist Deal & Tourism Scout.
 * Strictly fetches ONLY HTTPS URLs on the explicit allowlist; honors REFRESH_PAUSED & 429 cooldowns.
 * Every returned lead is quarantined as `cached` + `indicative_lead` (never `live_bookable`).
 */
export class AllowlistDealScout {
  public readonly provider = 'allowlist_deal_scout';
  public readonly capability: AdapterCapabilityMetadata = {
    providerId: 'allowlist_deal_scout',
    category: 'flights',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'indicative_lead',
    hasSla: false,
    isReadOnlySearch: true,
  };

  private readonly sources: readonly AllowlistedFeedSource[];
  private readonly allowedHosts: ReadonlySet<string>;
  private readonly ttlMs: number;
  private readonly cooldowns: ProviderCooldownTracker;
  private readonly isRefreshPaused: () => boolean;
  private readonly fetchFn: FetchLike;
  private readonly nowFn: () => Date;
  private readonly cache = new Map<string, { leads: readonly ScoutedDealLead[]; expiresAtMs: number }>();

  constructor(options: AllowlistDealScoutOptions = {}) {
    this.sources = options.sources ?? DEFAULT_ALLOWLIST_SOURCES;
    this.allowedHosts = new Set(this.sources.map((s) => s.host.toLowerCase()));
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.isRefreshPaused = options.isRefreshPaused ?? isRefreshPausedFromEnv;
    this.fetchFn = options.fetchFn ?? fetch;
    this.nowFn = options.nowFn ?? (() => new Date());
  }

  public async fetchFeed(
    sourceId: string,
    targetCities: readonly string[] = [],
    signal?: AbortSignal,
  ): Promise<AllowlistScoutResult> {
    const source = this.sources.find((s) => s.id === sourceId);
    if (!source) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: `Source "${sourceId}" is not in the curated allowlist.`,
        leads: [],
      };
    }

    const urlCheck = isUrlAllowedForScout(source.url, this.allowedHosts);
    if (!urlCheck.ok) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: urlCheck.reason,
        leads: [],
      };
    }

    const now = this.nowFn();
    const cacheKey = `${source.id}|${targetCities.map((c) => c.toLowerCase()).sort().join(',')}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAtMs > now.getTime()) {
      return { status: 'ok', cached: true, leads: cached.leads };
    }

    if (this.isRefreshPaused()) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'REFRESH_PAUSED=true; live allowlist feed polling is disabled.',
        leads: [],
      };
    }

    if (!this.cooldowns.tryAcquireAttempt(this.provider)) {
      return {
        status: 'rate_limited',
        httpStatus: 429,
        gapReason: 'provider_cooldown',
        detail: 'Allowlist deal scout is in 429 cooldown.',
        leads: [],
      };
    }

    try {
      const res = await this.fetchFn(urlCheck.url.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
        },
        signal: withDefaultTimeout(signal, 10_000),
      });

      if (res.status === 429) {
        const retryAfter = parseRetryAfterSeconds(res.headers.get('retry-after'), now.getTime());
        this.cooldowns.recordRateLimit(this.provider, retryAfter);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds: retryAfter,
          gapReason: 'provider_cooldown',
          detail: `${source.name} returned HTTP 429; cooldown activated.`,
          leads: [],
        };
      }

      if (!res.ok) {
        return {
          status: 'gap',
          gapReason: 'not_researched',
          detail: `${source.name} returned HTTP ${res.status}.`,
          leads: [],
        };
      }

      const xml = await res.text();
      const leads = parseRssDealItems(xml, source, targetCities, now.toISOString());
      this.cache.set(cacheKey, { leads, expiresAtMs: now.getTime() + this.ttlMs });
      return { status: 'ok', cached: false, leads };
    } catch (err) {
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: `Feed fetch failed: ${err instanceof Error ? err.message : 'unknown error'}`,
        leads: [],
      };
    }
  }
}
