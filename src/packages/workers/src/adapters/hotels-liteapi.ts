import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export interface LiteApiHotelOffer {
  readonly hotelId: string;
  readonly hotelName: string;
  readonly city: string;
  readonly countryCode: string;
  readonly checkin: string;
  readonly checkout: string;
  readonly totalAmount: number;
  readonly currency: string;
  readonly taxesIncluded: boolean;
  readonly payableAtPropertyUsd: number | null;
  readonly refundable: boolean | null;
  readonly expiresAt: string | null;
  readonly source: 'LiteAPI (Nuitee)';
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export interface LiteApiHotelSearchRequest {
  readonly cityName: string;
  readonly countryCode: string;
  readonly checkin: string;
  readonly checkout: string;
  readonly adults?: number | undefined;
  readonly currency?: string | undefined;
  readonly limit?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type LiteApiHotelSearchResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly offers: readonly LiteApiHotelOffer[];
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly offers: readonly [];
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly offers: readonly [];
    };

export interface LiteApiHotelsAdapterOptions {
  /** Official LiteAPI / Nuitee key (defaults to process.env.LITEAPI_API_KEY). Never hardcode! */
  readonly apiKey?: string | undefined;
  /** Defaults to https://api.liteapi.travel */
  readonly baseUrl?: string | undefined;
  /** Default cache TTL: 6 hours. */
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

const DEFAULT_LITEAPI_BASE = 'https://api.liteapi.travel';
const ALLOWED_LITEAPI_HOSTS = ['api.liteapi.travel', 'sandbox.liteapi.travel'] as const;
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;

interface CacheEntry {
  readonly offers: readonly LiteApiHotelOffer[];
  readonly expiresAtMs: number;
}

/**
 * Key-gated LiteAPI (Nuitee Connect) Hotel Rates Adapter.
 * Read-only search/rates ONLY (never books/charges).
 * Honors REFRESH_PAUSED, 429 cooldowns, expiresAt, and payable-at-property fee disclosure.
 */
export class LiteApiHotelsAdapter {
  public readonly provider = 'liteapi_hotels';
  public readonly capability: AdapterCapabilityMetadata = {
    providerId: 'liteapi_hotels',
    category: 'hotels',
    keyRequired: true,
    commercialSafe: true,
    bookability: 'live_bookable',
    hasSla: true,
    isReadOnlySearch: true,
  };

  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly cooldowns: ProviderCooldownTracker;
  private readonly isRefreshPaused: () => boolean;
  private readonly fetchFn: FetchLike;
  private readonly nowFn: () => Date;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: LiteApiHotelsAdapterOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.LITEAPI_API_KEY ?? '').trim() || undefined;
    this.baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_LITEAPI_BASE,
      ALLOWED_LITEAPI_HOSTS,
    );
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.isRefreshPaused = options.isRefreshPaused ?? isRefreshPausedFromEnv;
    this.fetchFn = options.fetchFn ?? fetch;
    this.nowFn = options.nowFn ?? (() => new Date());
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  public async searchRates(
    req: LiteApiHotelSearchRequest,
  ): Promise<LiteApiHotelSearchResult> {
    const city = req.cityName.trim();
    const countryCode = req.countryCode.trim().toUpperCase();
    const currency = (req.currency ?? 'USD').trim().toUpperCase();
    const adults = Math.max(1, Math.min(6, req.adults ?? 2));
    const limit = Math.max(1, Math.min(20, req.limit ?? 10));
    const cacheKey = `${city.toLowerCase()}|${countryCode}|${req.checkin}|${req.checkout}|${adults}|${currency}`;
    const now = this.nowFn();

    // 1. Cache-first lookup
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAtMs > now.getTime()) {
      return { status: 'ok', httpStatus: 200, cached: true, offers: cached.offers };
    }

    // 2. Hard gate: REFRESH_PAUSED
    if (this.isRefreshPaused()) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'REFRESH_PAUSED=true; live LiteAPI hotel rate search is disabled.',
        offers: [],
      };
    }

    // 3. Hard gate: API key required (never fake access)
    if (!this.apiKey) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail: 'LITEAPI_API_KEY is not set; register at https://connect.nuitee.com for free sandbox/prod keys.',
        offers: [],
      };
    }

    // 4. Hard gate: provider cooldown
    if (!this.cooldowns.tryAcquireAttempt(this.provider)) {
      return {
        status: 'rate_limited',
        httpStatus: 429,
        gapReason: 'provider_cooldown',
        detail: 'LiteAPI hotel adapter is in 429 cooldown.',
        offers: [],
      };
    }

    try {
      const res = await this.fetchFn(`${this.baseUrl}/v3.0/hotels/rates`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-API-Key': this.apiKey,
        },
        body: JSON.stringify({
          cityName: city,
          countryCode,
          checkin: req.checkin,
          checkout: req.checkout,
          currency,
          guestNationality: 'US',
          occupancies: [{ adults }],
          limit,
        }),
        signal: withDefaultTimeout(req.signal, 12_000),
      });

      if (res.status === 429) {
        const retryAfter = parseRetryAfterSeconds(res.headers.get('retry-after'), now.getTime());
        this.cooldowns.recordRateLimit(this.provider, retryAfter);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds: retryAfter,
          gapReason: 'provider_cooldown',
          detail: 'LiteAPI returned HTTP 429; cooldown activated.',
          offers: [],
        };
      }

      if (!res.ok) {
        return {
          status: 'gap',
          httpStatus: res.status,
          gapReason: 'not_researched',
          detail: `LiteAPI returned HTTP ${res.status}.`,
          offers: [],
        };
      }

      const payload = (await res.json()) as {
        data?: Array<{
          hotelId?: string;
          hotelName?: string;
          expiresAt?: string;
          roomTypes?: Array<{
            rates?: Array<{
              retailRate?: {
                total?: Array<{ amount?: number; currency?: string }>;
                taxesAndFees?: Array<{ included?: boolean; amount?: number }>;
              };
              cancellationPolicies?: { refundableTag?: string };
            }>;
          }>;
        }>;
      };

      const fetchedAt = now.toISOString();
      const offers: LiteApiHotelOffer[] = [];

      for (const h of payload?.data ?? []) {
        const firstRate = h.roomTypes?.[0]?.rates?.[0];
        const totalEntry = firstRate?.retailRate?.total?.[0];
        const amount = Number(totalEntry?.amount ?? NaN);
        if (!Number.isFinite(amount) || amount <= 0) continue;

        const taxes = firstRate?.retailRate?.taxesAndFees ?? [];
        const excludedFees = taxes
          .filter((t) => t.included === false && Number.isFinite(Number(t.amount)))
          .reduce((sum, t) => sum + Number(t.amount), 0);

        offers.push({
          hotelId: String(h.hotelId ?? 'unknown'),
          hotelName: String(h.hotelName ?? `Hotel ${h.hotelId ?? ''}`).trim(),
          city,
          countryCode,
          checkin: req.checkin,
          checkout: req.checkout,
          totalAmount: Math.round(amount * 100) / 100,
          currency: String(totalEntry?.currency ?? currency).toUpperCase(),
          taxesIncluded: excludedFees === 0,
          payableAtPropertyUsd: excludedFees > 0 ? Math.round(excludedFees * 100) / 100 : null,
          refundable:
            firstRate?.cancellationPolicies?.refundableTag === 'RFN'
              ? true
              : firstRate?.cancellationPolicies?.refundableTag === 'NRFN'
                ? false
                : null,
          expiresAt: typeof h.expiresAt === 'string' ? h.expiresAt : null,
          source: 'LiteAPI (Nuitee)',
          fetchedAt,
          truthTier: 'live',
        });
      }

      if (offers.length === 0) {
        return {
          status: 'gap',
          httpStatus: 200,
          gapReason: 'not_researched',
          detail: `No priced LiteAPI hotel offers returned for ${city} (${req.checkin} to ${req.checkout}).`,
          offers: [],
        };
      }

      this.cache.set(cacheKey, {
        offers,
        expiresAtMs: now.getTime() + this.ttlMs,
      });

      return { status: 'ok', httpStatus: 200, cached: false, offers };
    } catch (err) {
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: `LiteAPI request failed: ${err instanceof Error ? err.message : 'unknown error'}`,
        offers: [],
      };
    }
  }
}
