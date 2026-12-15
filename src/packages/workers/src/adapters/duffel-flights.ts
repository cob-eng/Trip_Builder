import type { JsonObject, JsonValue, PriceComponent } from '@tripbuilder/db';
import type {
  CabinClass,
  FetchRequest,
  ProviderAdapter,
  ProviderFetchResult,
} from '../adapter.js';

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface DuffelFlightsAdapterOptions {
  /** Official Duffel API key (defaults to process.env.DUFFEL_API_KEY). Never hardcode! */
  readonly apiKey?: string | undefined;
  /** Defaults to https://api.duffel.com. Only /air/offer_requests is ever called. */
  readonly baseUrl?: string | undefined;
  /** Duffel API version header. Defaults to "v2". */
  readonly duffelVersion?: string | undefined;
  /** Injectable fetch implementation for unit tests. */
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface DuffelBaggage {
  readonly type?: string;
  readonly quantity?: number;
}

interface DuffelPassengerSegment {
  readonly cabin_class?: string;
  readonly cabin_class_marketing_name?: string;
  readonly baggages?: readonly DuffelBaggage[];
}

interface DuffelSegment {
  readonly departing_at?: string;
  readonly arriving_at?: string;
  readonly origin?: { readonly iata_code?: string };
  readonly destination?: { readonly iata_code?: string };
  readonly operating_carrier?: { readonly name?: string; readonly iata_code?: string };
  readonly marketing_carrier?: { readonly name?: string; readonly iata_code?: string };
  readonly marketing_carrier_flight_number?: string;
  readonly passengers?: readonly DuffelPassengerSegment[];
}

interface DuffelSlice {
  readonly duration?: string;
  readonly segments?: readonly DuffelSegment[];
}

interface DuffelOffer {
  readonly id?: string;
  readonly total_amount?: string;
  readonly total_currency?: string;
  readonly tax_amount?: string | null;
  readonly expires_at?: string | null;
  readonly owner?: { readonly name?: string; readonly iata_code?: string };
  readonly conditions?: {
    readonly refund_before_departure?: { readonly allowed?: boolean | null } | null;
    readonly change_before_departure?: { readonly allowed?: boolean | null } | null;
  } | null;
  readonly slices?: readonly DuffelSlice[];
}

interface DuffelOfferRequestResponse {
  readonly data?: {
    readonly id?: string;
    readonly offers?: readonly DuffelOffer[];
  };
}

/**
 * Exact decimal string to integer minor units (cents) parser avoiding IEEE-754 float drift.
 * Examples: "1428.50" -> 142850, "95" -> 9500, "12.5" -> 1250.
 */
export function parseAmountToCents(raw: string | null | undefined): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const wholeStr = match[1];
  const fracStr = match[2] ?? '';
  if (wholeStr === undefined) {
    return null;
  }
  const whole = Number.parseInt(wholeStr, 10);
  const cents = Number.parseInt(fracStr.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(cents)) {
    return null;
  }
  return whole * 100 + cents;
}

/**
 * Extracts local calendar date (YYYY-MM-DD) directly from an ISO-8601 local timestamp
 * without converting through UTC (preserving arrival-date coherence for hotel check-in).
 */
export function extractLocalIsoDate(timestamp: string | null | undefined): string | null {
  if (!timestamp) {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(timestamp.trim());
  return match?.[1] ?? null;
}

/**
 * Parses HTTP Retry-After header (delta-seconds or HTTP-date) into positive seconds.
 */
export function parseRetryAfterSeconds(headerValue: string | null, nowMs: number): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs > 0 ? secs : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const diffSecs = Math.ceil((dateMs - nowMs) / 1000);
    return diffSecs > 0 ? diffSecs : undefined;
  }
  return undefined;
}

function isValidIata(code: string | undefined): code is string {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code.trim().toUpperCase());
}

function summarizeOfferBags(slice: DuffelSlice | undefined): {
  checkedBagsIncluded: number;
  carryOnBagsIncluded: number;
} {
  let checkedBagsIncluded = 0;
  let carryOnBagsIncluded = 0;
  const firstSegment = slice?.segments?.[0];
  const firstPax = firstSegment?.passengers?.[0];
  for (const bag of firstPax?.baggages ?? []) {
    const qty = typeof bag.quantity === 'number' && bag.quantity > 0 ? bag.quantity : 0;
    if (bag.type === 'checked') {
      checkedBagsIncluded = Math.max(checkedBagsIncluded, qty);
    } else if (bag.type === 'carry_on') {
      carryOnBagsIncluded = Math.max(carryOnBagsIncluded, qty);
    }
  }
  return { checkedBagsIncluded, carryOnBagsIncluded };
}

/**
 * Official Duffel Offer Requests adapter (STRICTLY READ-ONLY SEARCH).
 * NEVER calls /air/orders, holds, payments, or booking endpoints.
 */
export class DuffelFlightsAdapter implements ProviderAdapter {
  readonly providerId = 'duffel';
  readonly supportedComponents: readonly PriceComponent[] = ['flight', 'hop'];
  readonly isReadOnlySearch = true as const;

  readonly #apiKey: string | undefined;
  readonly #baseUrl: string;
  readonly #duffelVersion: string;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;

  constructor(options: DuffelFlightsAdapterOptions = {}) {
    this.#apiKey = options.apiKey;
    const rawBase = (options.baseUrl ?? 'https://api.duffel.com').replace(/\/+$/, '');
    const parsedUrl = new URL(rawBase);
    const isLocalMock =
      parsedUrl.protocol === 'http:' &&
      (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1');
    if (parsedUrl.protocol !== 'https:' && !isLocalMock) {
      throw new Error('DuffelFlightsAdapter baseUrl must use HTTPS.');
    }
    this.#baseUrl = rawBase;
    this.#duffelVersion = options.duffelVersion ?? 'v2';
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  #resolveApiKey(): string | undefined {
    const key = this.#apiKey ?? process.env['DUFFEL_API_KEY'];
    const trimmed = key?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    return this.#resolveApiKey() !== undefined;
  }

  async fetch(request: FetchRequest, signal?: AbortSignal): Promise<ProviderFetchResult> {
    const now = this.#nowFn();
    const apiKey = this.#resolveApiKey();

    if (!apiKey) {
      return this.#gapResult(
        request,
        now,
        'portal_gated',
        'DUFFEL_API_KEY is not configured; read-only flight search skipped.',
      );
    }

    if (!isValidIata(request.originIata) || !isValidIata(request.destinationIata)) {
      return this.#gapResult(
        request,
        now,
        'no_coverage',
        'Missing valid 3-letter originIata or destinationIata for Duffel offer request.',
      );
    }

    const origin = request.originIata.trim().toUpperCase();
    const destination = request.destinationIata.trim().toUpperCase();
    const cabinClass: CabinClass = request.cabin ?? 'economy';

    const slices: Array<{ origin: string; destination: string; departure_date: string }> = [
      {
        origin,
        destination,
        departure_date: request.departDate,
      },
    ];

    if (request.returnDate) {
      slices.push({
        origin: destination,
        destination: origin,
        departure_date: request.returnDate,
      });
    }

    const passengers = Array.from({ length: Math.max(1, request.travelers) }, () => ({
      type: 'adult' as const,
    }));

    // Read-only Offer Requests endpoint ONLY (never /air/orders or holds).
    const endpoint = `${this.#baseUrl}/air/offer_requests?return_offers=true`;
    const body = JSON.stringify({
      data: {
        slices,
        passengers,
        cabin_class: cabinClass,
        ...(request.maxStops !== undefined ? { max_connections: request.maxStops } : {}),
      },
    });

    const init: RequestInit = {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Duffel-Version': this.#duffelVersion,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body,
      ...(signal !== undefined ? { signal } : {}),
    };

    const response = await this.#fetchFn(endpoint, init);

    if (response.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(
        response.headers.get('retry-after'),
        now.getTime(),
      );
      return {
        kind: 'rate_limited',
        provider: this.providerId,
        httpStatus: 429,
        retryAfterSeconds,
        detail: `Duffel Offer Requests returned HTTP 429 rate limit.`,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return this.#gapResult(
        request,
        now,
        'portal_gated',
        `Duffel API rejected credentials with HTTP ${response.status}.`,
        response.status,
      );
    }

    if (!response.ok) {
      return this.#gapResult(
        request,
        now,
        'no_coverage',
        `Duffel Offer Requests returned HTTP ${response.status}.`,
        response.status,
      );
    }

    const payload = (await response.json()) as DuffelOfferRequestResponse;
    const offers = payload.data?.offers ?? [];

    const candidateOffers = offers
      .map((offer) => ({
        offer,
        totalCents: parseAmountToCents(offer.total_amount),
      }))
      .filter(
        (item): item is { offer: DuffelOffer; totalCents: number } =>
          item.totalCents !== null && item.totalCents >= 0,
      )
      .filter(({ offer }) => {
        if (request.maxStops === undefined) {
          return true;
        }
        return (offer.slices ?? []).every((slice) => {
          const stops = Math.max(0, (slice.segments?.length ?? 1) - 1);
          return stops <= request.maxStops!;
        });
      })
      .sort((a, b) => a.totalCents - b.totalCents);

    const best = candidateOffers[0];
    if (!best) {
      return this.#gapResult(
        request,
        now,
        'no_coverage',
        `Duffel returned 0 matching offers for ${origin}->${destination} on ${request.departDate}.`,
        response.status,
      );
    }

    const { offer, totalCents } = best;
    const outboundSlice = offer.slices?.[0];
    const outboundSegments = outboundSlice?.segments ?? [];
    const lastOutboundSegment = outboundSegments[outboundSegments.length - 1];
    const arrivalLocalDate = extractLocalIsoDate(lastOutboundSegment?.arriving_at);
    const taxesFeesCents = parseAmountToCents(offer.tax_amount);
    const bags = summarizeOfferBags(outboundSlice);
    const firstPax = outboundSegments[0]?.passengers?.[0];
    const airlineName =
      offer.owner?.name ??
      outboundSegments[0]?.marketing_carrier?.name ??
      outboundSegments[0]?.operating_carrier?.name ??
      'Airline';
    const stops = Math.max(0, outboundSegments.length - 1);
    const isRefundable = offer.conditions?.refund_before_departure?.allowed ?? null;
    const expiresAt = offer.expires_at ? new Date(offer.expires_at) : null;
    const validExpiresAt =
      expiresAt !== null && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null;

    const fareSpec: JsonObject = {
      duffelOfferId: offer.id ?? null,
      offerRequestId: payload.data?.id ?? null,
      originIata: origin,
      destinationIata: destination,
      airline: airlineName,
      airlineIata: offer.owner?.iata_code ?? null,
      cabin: firstPax?.cabin_class ?? cabinClass,
      cabinMarketingName: firstPax?.cabin_class_marketing_name ?? null,
      stops,
      outboundDuration: outboundSlice?.duration ?? null,
      checkedBagsIncluded: bags.checkedBagsIncluded,
      carryOnBagsIncluded: bags.carryOnBagsIncluded,
      changeableBeforeDeparture: offer.conditions?.change_before_departure?.allowed ?? null,
      slices: (offer.slices ?? []).map(
        (slice): JsonValue => ({
          duration: slice.duration ?? null,
          segments: (slice.segments ?? []).map(
            (seg): JsonValue => ({
              origin: seg.origin?.iata_code ?? null,
              destination: seg.destination?.iata_code ?? null,
              departingAt: seg.departing_at ?? null,
              arrivingAt: seg.arriving_at ?? null,
              carrier: seg.marketing_carrier?.iata_code ?? null,
              flightNumber: seg.marketing_carrier_flight_number ?? null,
            }),
          ),
        }),
      ),
    };

    const stopLabel = stops === 0 ? 'nonstop' : `${stops}-stop`;
    const optionName = `${airlineName} ${origin}-${destination} (${stopLabel}, ${firstPax?.cabin_class_marketing_name ?? cabinClass})`;

    return {
      kind: 'observation',
      provider: this.providerId,
      httpStatus: response.status,
      observation: {
        cityId: request.cityId,
        destinationCityId: request.destinationCityId ?? null,
        component: request.component,
        provider: this.providerId,
        sourceLabel: 'Duffel Offer Requests API (read-only live search)',
        fetchedAt: now,
        expiresAt: validExpiresAt,
        departDate: request.departDate,
        returnDate: request.returnDate ?? null,
        arrivalLocalDate,
        nights: request.nights ?? null,
        travelers: request.travelers,
        valueCents: totalCents,
        taxesFeesCents,
        atPropertyCents: null,
        currency: (offer.total_currency ?? request.currency ?? 'USD').toUpperCase(),
        status: 'live',
        gapReason: null,
        gapDetail: null,
        isMemberPrice: false,
        isRefundable,
        optionName,
        fareOrRoomSpec: fareSpec,
        // Duffel API offers do not emit consumer checkout URLs; never invent fake deep links.
        deepLink: null,
      },
    };
  }

  #gapResult(
    request: FetchRequest,
    now: Date,
    gapReason: 'no_coverage' | 'portal_gated',
    gapDetail: string,
    httpStatus?: number,
  ): ProviderFetchResult {
    return {
      kind: 'gap',
      provider: this.providerId,
      ...(httpStatus !== undefined ? { httpStatus } : {}),
      observation: {
        cityId: request.cityId,
        destinationCityId: request.destinationCityId ?? null,
        component: request.component,
        provider: this.providerId,
        sourceLabel: 'Duffel Offer Requests API',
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
