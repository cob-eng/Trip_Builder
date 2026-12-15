import type { JsonObject, PriceComponent } from '@tripbuilder/db';
import type {
  FetchRequest,
  ProviderAdapter,
  ProviderFetchResult,
} from '../adapter.js';
import type { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';

export type HotelProviderId = 'expedia' | 'agoda' | 'radisson';

export const DEFAULT_HOTEL_ROTATION_ORDER: readonly HotelProviderId[] = [
  'expedia',
  'agoda',
  'radisson',
];

const PROVIDER_ENV_KEYS: Readonly<Record<HotelProviderId, string>> = {
  expedia: 'HOTEL_EXPEDIA_API_KEY',
  agoda: 'HOTEL_AGODA_API_KEY',
  radisson: 'HOTEL_RADISSON_API_KEY',
};

const PROVIDER_LABELS: Readonly<Record<HotelProviderId, string>> = {
  expedia: 'Expedia Rapid Official API (read-only)',
  agoda: 'Agoda Partner Official API (read-only)',
  radisson: 'Radisson Hotels Official API (read-only)',
};

export interface HotelQuoteCandidate {
  readonly propertyId: string;
  readonly propertyName: string;
  readonly neighborhood: string | null;
  readonly roomName: string;
  readonly totalCents: number;
  readonly taxesFeesCents: number | null;
  /** Resort/city/tourist taxes collected at property (must NEVER be hidden). */
  readonly atPropertyCents: number | null;
  readonly currency: string;
  readonly isMemberPrice: boolean;
  /** True when the price is behind a mandatory login wall with no guest checkout. */
  readonly requiresLoginWall: boolean;
  readonly isRefundable: boolean | null;
  readonly cancellationNote?: string | null | undefined;
  readonly deepLink: string | null;
  readonly expiresAt?: Date | null | undefined;
}

export type HotelProviderResponse =
  | {
      readonly kind: 'quotes';
      readonly httpStatus: number;
      readonly quotes: readonly HotelQuoteCandidate[];
    }
  | {
      readonly kind: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly detail: string;
    }
  | {
      readonly kind: 'empty';
      readonly httpStatus: number;
      readonly detail: string;
    };

export type HotelProviderTransport = (
  provider: HotelProviderId,
  request: FetchRequest,
  apiKey: string,
  signal?: AbortSignal,
) => Promise<HotelProviderResponse>;

export interface RotatingHotelAdapterOptions {
  readonly cooldowns: ProviderCooldownTracker;
  readonly rotationOrder?: readonly HotelProviderId[] | undefined;
  /** Optional API key overrides; defaults to HOTEL_{EXPEDIA,AGODA,RADISSON}_API_KEY env vars. */
  readonly apiKeys?: Partial<Record<HotelProviderId, string | undefined>> | undefined;
  /** Optional official API endpoints keyed by provider when using built-in fetch transport. */
  readonly endpoints?: Partial<Record<HotelProviderId, string>> | undefined;
  /** Injectable provider transport for official API clients or deterministic unit tests. */
  readonly transport?: HotelProviderTransport | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

function defaultHttpTransport(
  endpoints: Partial<Record<HotelProviderId, string>>,
  fetchFn: FetchLike,
  nowFn: () => Date,
): HotelProviderTransport {
  return async (provider, request, apiKey, signal): Promise<HotelProviderResponse> => {
    const endpoint = endpoints[provider];
    if (!endpoint) {
      return {
        kind: 'empty',
        httpStatus: 501,
        detail: `No official partner search endpoint configured for ${provider}.`,
      };
    }

    const url = new URL(endpoint);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error(`Hotel provider ${provider} endpoint must use HTTPS.`);
    }

    url.searchParams.set('city_id', request.cityId);
    url.searchParams.set('checkin', request.departDate);
    if (request.returnDate) {
      url.searchParams.set('checkout', request.returnDate);
    }
    url.searchParams.set('travelers', String(request.travelers));
    if (request.hotelTier) {
      url.searchParams.set('tier', request.hotelTier);
    }

    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      ...(signal !== undefined ? { signal } : {}),
    });

    if (response.status === 429) {
      return {
        kind: 'rate_limited',
        httpStatus: 429,
        retryAfterSeconds: parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          nowFn().getTime(),
        ),
        detail: `${provider} returned HTTP 429 rate limit.`,
      };
    }

    if (!response.ok) {
      return {
        kind: 'empty',
        httpStatus: response.status,
        detail: `${provider} returned HTTP ${response.status}.`,
      };
    }

    const data = (await response.json()) as { readonly quotes?: readonly HotelQuoteCandidate[] };
    return {
      kind: 'quotes',
      httpStatus: response.status,
      quotes: data.quotes ?? [],
    };
  };
}

/**
 * Rotating official/partner hotel search adapter across Expedia, Agoda, and Radisson.
 * - Automatically rotates primary provider away from any provider in HTTP 429 cooldown.
 * - Flags member-only prices honestly via isMemberPrice.
 * - Never scrapes login walls (rejects login-wall-only rates with gapReason='login_wall').
 * - Strictly read-only search (never books, holds, or creates reservations).
 */
export class RotatingHotelAdapter implements ProviderAdapter {
  readonly providerId = 'hotel_rotating';
  readonly supportedComponents: readonly PriceComponent[] = ['hotel'];
  readonly isReadOnlySearch = true as const;

  readonly #cooldowns: ProviderCooldownTracker;
  readonly #rotationOrder: readonly HotelProviderId[];
  readonly #apiKeys: Partial<Record<HotelProviderId, string | undefined>>;
  readonly #transport: HotelProviderTransport;
  readonly #nowFn: () => Date;
  #cursor = 0;

  constructor(options: RotatingHotelAdapterOptions) {
    this.#cooldowns = options.cooldowns;
    this.#rotationOrder =
      options.rotationOrder && options.rotationOrder.length > 0
        ? [...options.rotationOrder]
        : DEFAULT_HOTEL_ROTATION_ORDER;
    this.#apiKeys = options.apiKeys ?? {};
    this.#nowFn = options.nowFn ?? (() => new Date());
    const fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#transport =
      options.transport ?? defaultHttpTransport(options.endpoints ?? {}, fetchFn, this.#nowFn);
  }

  #resolveKey(provider: HotelProviderId): string | undefined {
    const override = this.#apiKeys[provider];
    const raw = override !== undefined ? override : process.env[PROVIDER_ENV_KEYS[provider]];
    const trimmed = raw?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    return this.#rotationOrder.some((provider) => this.#resolveKey(provider) !== undefined);
  }

  /**
   * Computes the ordered list of configured, non-open-circuit providers starting
   * from the current rotation cursor, automatically skipping cooled-down providers.
   */
  getCandidateOrder(): HotelProviderId[] {
    const rotated: HotelProviderId[] = [];
    const len = this.#rotationOrder.length;
    for (let i = 0; i < len; i += 1) {
      const provider = this.#rotationOrder[(this.#cursor + i) % len];
      if (provider && this.#resolveKey(provider) !== undefined) {
        rotated.push(provider);
      }
    }
    return rotated.filter((provider) => this.#cooldowns.canAttempt(provider));
  }

  async fetch(request: FetchRequest, signal?: AbortSignal): Promise<ProviderFetchResult> {
    const now = this.#nowFn();
    const configuredProviders = this.#rotationOrder.filter(
      (provider) => this.#resolveKey(provider) !== undefined,
    );

    if (configuredProviders.length === 0) {
      return this.#gapResult(
        request,
        now,
        this.providerId,
        'no_coverage',
        'No official hotel provider API keys configured (Expedia/Agoda/Radisson).',
      );
    }

    // Build rotated list starting from current cursor, then advance cursor for load balancing.
    const ordered: HotelProviderId[] = [];
    const len = this.#rotationOrder.length;
    for (let i = 0; i < len; i += 1) {
      const provider = this.#rotationOrder[(this.#cursor + i) % len];
      if (provider && this.#resolveKey(provider) !== undefined) {
        ordered.push(provider);
      }
    }
    this.#cursor = (this.#cursor + 1) % len;

    let anyCooldown = false;
    let anyLoginWall = false;
    let lastProvider: string = ordered[0] ?? this.providerId;
    let lastDetail = 'No matching public hotel rate found.';

    for (const provider of ordered) {
      const apiKey = this.#resolveKey(provider);
      if (!apiKey) {
        continue;
      }

      // Skip providers whose circuit breaker is currently open (rotate away immediately).
      if (!this.#cooldowns.tryAcquireAttempt(provider)) {
        anyCooldown = true;
        continue;
      }

      lastProvider = provider;

      try {
        const response = await this.#transport(provider, request, apiKey, signal);

        if (response.kind === 'rate_limited') {
          anyCooldown = true;
          this.#cooldowns.recordRateLimit(provider, response.retryAfterSeconds);
          lastDetail = response.detail;
          continue;
        }

        if (response.kind === 'empty') {
          this.#cooldowns.releaseProbe(provider);
          lastDetail = response.detail;
          continue;
        }

        // Filter out login-wall-only prices (NEVER scrape login walls or treat them as bookable).
        const guestReachable = response.quotes.filter((q) => !q.requiresLoginWall && q.totalCents >= 0);
        if (guestReachable.length === 0) {
          this.#cooldowns.releaseProbe(provider);
          if (response.quotes.some((q) => q.requiresLoginWall)) {
            anyLoginWall = true;
            lastDetail = `${provider} returned only login-wall-gated rates (not guest-bookable).`;
          } else {
            lastDetail = `${provider} returned 0 matching hotel quotes.`;
          }
          continue;
        }

        // Prefer public guest rates over member-only rates when available; sort by total incl. at-property fees.
        const sorted = [...guestReachable].sort((a, b) => {
          if (a.isMemberPrice !== b.isMemberPrice) {
            return a.isMemberPrice ? 1 : -1;
          }
          const aTotal = a.totalCents + (a.atPropertyCents ?? 0);
          const bTotal = b.totalCents + (b.atPropertyCents ?? 0);
          return aTotal - bTotal;
        });

        const chosen = sorted[0];
        if (!chosen) {
          this.#cooldowns.releaseProbe(provider);
          continue;
        }

        this.#cooldowns.recordSuccess(provider);

        const roomSpec: JsonObject = {
          propertyId: chosen.propertyId,
          propertyName: chosen.propertyName,
          neighborhood: chosen.neighborhood,
          roomName: chosen.roomName,
          cancellationNote: chosen.cancellationNote ?? null,
          memberPriceDisclosed: chosen.isMemberPrice,
          atPropertyFeesCents: chosen.atPropertyCents,
          hotelTier: request.hotelTier ?? null,
        };

        return {
          kind: 'observation',
          provider,
          httpStatus: response.httpStatus,
          observation: {
            cityId: request.cityId,
            destinationCityId: null,
            component: 'hotel',
            provider,
            sourceLabel: chosen.isMemberPrice
              ? `${PROVIDER_LABELS[provider]} [MEMBER RATE]`
              : PROVIDER_LABELS[provider],
            fetchedAt: now,
            expiresAt: chosen.expiresAt ?? null,
            departDate: request.departDate,
            returnDate: request.returnDate ?? null,
            arrivalLocalDate: null,
            nights: request.nights ?? null,
            travelers: request.travelers,
            valueCents: chosen.totalCents,
            taxesFeesCents: chosen.taxesFeesCents,
            atPropertyCents: chosen.atPropertyCents,
            currency: chosen.currency.toUpperCase(),
            status: 'live',
            gapReason: null,
            gapDetail: null,
            isMemberPrice: chosen.isMemberPrice,
            isRefundable: chosen.isRefundable,
            optionName: `${chosen.propertyName} — ${chosen.roomName}`,
            fareOrRoomSpec: roomSpec,
            deepLink: chosen.deepLink,
          },
        };
      } catch (err: unknown) {
        this.#cooldowns.releaseProbe(provider);
        if (signal?.aborted) {
          throw err;
        }
        lastDetail = err instanceof Error ? err.message : String(err);
      }
    }

    if (anyLoginWall && !anyCooldown) {
      return this.#gapResult(request, now, lastProvider, 'login_wall', lastDetail);
    }
    if (anyCooldown) {
      return this.#gapResult(
        request,
        now,
        lastProvider,
        'provider_cooldown',
        `All configured hotel providers are in HTTP 429 cooldown (${lastDetail}).`,
      );
    }
    return this.#gapResult(request, now, lastProvider, 'no_coverage', lastDetail);
  }

  #gapResult(
    request: FetchRequest,
    now: Date,
    provider: string,
    gapReason: 'no_coverage' | 'provider_cooldown' | 'login_wall',
    gapDetail: string,
  ): ProviderFetchResult {
    return {
      kind: 'gap',
      provider,
      observation: {
        cityId: request.cityId,
        destinationCityId: null,
        component: 'hotel',
        provider,
        sourceLabel: `${provider} (read-only hotel search)`,
        fetchedAt: now,
        expiresAt: null,
        departDate: request.departDate,
        returnDate: request.returnDate ?? null,
        arrivalLocalDate: null,
        nights: request.nights ?? null,
        travelers: request.travelers,
        valueCents: null,
        currency: (request.currency ?? 'USD').toUpperCase(),
        status: 'gap',
        gapReason,
        gapDetail,
        isMemberPrice: false,
        isRefundable: null,
        optionName: null,
        fareOrRoomSpec: {},
        deepLink: null,
      },
    };
  }
}
