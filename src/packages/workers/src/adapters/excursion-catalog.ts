import type { GapReason, JsonObject, PriceComponent } from '@tripbuilder/db';
import type {
  FetchRequest,
  ProviderAdapter,
  ProviderFetchResult,
} from '../adapter.js';

export interface ExcursionListingSnapshot {
  readonly listingId: string;
  readonly title: string;
  readonly providerName: string;
  /** Exact listing URL (NOT a generic search page URL). */
  readonly exactListingUrl: string;
  readonly isExactListingUrl: boolean;
  /** Whether tickets/slots are currently on sale for request.departDate. */
  readonly onSale: boolean;
  /** Expected on-sale date if not yet released (e.g. Machu Picchu 2027 release window). */
  readonly onSaleDate?: string | null | undefined;
  readonly soldOut: boolean;
  /** True ONLY when availability on request.departDate is explicitly confirmed. */
  readonly dateSlotVerified: boolean;
  readonly requiresLoginWall?: boolean | undefined;
  /** Total price in minor units for request.travelers when dateSlotVerified === true. */
  readonly totalCents: number | null;
  readonly taxesFeesCents?: number | null | undefined;
  readonly currency: string;
  readonly isRefundable: boolean | null;
  readonly cancellationPolicy?: string | null | undefined;
  readonly inclusions?: readonly string[] | undefined;
  readonly exclusions?: readonly string[] | undefined;
}

export type ExcursionLookupResult =
  | { readonly kind: 'listing'; readonly httpStatus: number; readonly listing: ExcursionListingSnapshot }
  | {
      readonly kind: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly detail: string;
    }
  | { readonly kind: 'not_found'; readonly httpStatus: number; readonly detail: string };

export type ExcursionLookupFn = (
  request: FetchRequest,
  signal?: AbortSignal,
) => Promise<ExcursionLookupResult>;

export interface ExcursionCatalogAdapterOptions {
  readonly providerId?: string | undefined;
  readonly lookupFn?: ExcursionLookupFn | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

/**
 * Official/partner excursion observer capturing on-sale status, exact listing identity,
 * and date-slot verification.
 *
 * Truth discipline:
 * - Unconfirmed date slots emit status='gap' with gapReason='unverified_date_slot' and valueCents=null.
 * - Future releases emit status='gap' with gapReason='not_yet_on_sale' and valueCents=null.
 * - Search-page links without exact listing identity are rejected rather than published as bookable.
 * - Strictly read-only (never reserves, holds, or checks out tickets).
 */
export class ExcursionCatalogAdapter implements ProviderAdapter {
  readonly providerId: string;
  readonly supportedComponents: readonly PriceComponent[] = ['excursion'];
  readonly isReadOnlySearch = true as const;

  readonly #lookupFn: ExcursionLookupFn | undefined;
  readonly #nowFn: () => Date;

  constructor(options: ExcursionCatalogAdapterOptions = {}) {
    this.providerId = options.providerId ?? 'excursion_official_catalog';
    this.#lookupFn = options.lookupFn;
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return this.#lookupFn !== undefined;
  }

  async fetch(request: FetchRequest, signal?: AbortSignal): Promise<ProviderFetchResult> {
    const now = this.#nowFn();

    if (!this.#lookupFn) {
      return this.#gapResult(
        request,
        now,
        'no_coverage',
        'No official/partner excursion lookup transport configured.',
        {},
      );
    }

    const result = await this.#lookupFn(request, signal);

    if (result.kind === 'rate_limited') {
      return {
        kind: 'rate_limited',
        provider: this.providerId,
        httpStatus: 429,
        retryAfterSeconds: result.retryAfterSeconds,
        detail: result.detail,
      };
    }

    if (result.kind === 'not_found') {
      return this.#gapResult(
        request,
        now,
        'no_coverage',
        result.detail,
        { excursionSlug: request.excursionSlug ?? null },
        result.httpStatus,
      );
    }

    const listing = result.listing;
    const spec: JsonObject = {
      listingId: listing.listingId,
      title: listing.title,
      providerName: listing.providerName,
      onSale: listing.onSale,
      onSaleDate: listing.onSaleDate ?? null,
      soldOut: listing.soldOut,
      dateSlotVerified: listing.dateSlotVerified,
      isExactListingUrl: listing.isExactListingUrl,
      cancellationPolicy: listing.cancellationPolicy ?? null,
      inclusions: [...(listing.inclusions ?? [])],
      exclusions: [...(listing.exclusions ?? [])],
      // Retain nominal reference only in metadata when unverified — NEVER in valueCents!
      nominalUnverifiedCents: !listing.dateSlotVerified ? listing.totalCents : null,
    };

    if (listing.requiresLoginWall) {
      return this.#gapResult(
        request,
        now,
        'login_wall',
        `Excursion "${listing.title}" requires login before showing checkout total.`,
        spec,
        result.httpStatus,
        listing.exactListingUrl,
      );
    }

    if (!listing.onSale) {
      const releaseNote = listing.onSaleDate
        ? ` Expected on-sale date: ${listing.onSaleDate}.`
        : '';
      return this.#gapResult(
        request,
        now,
        'not_yet_on_sale',
        `Excursion "${listing.title}" is not yet on sale for ${request.departDate}.${releaseNote}`,
        spec,
        result.httpStatus,
        listing.exactListingUrl,
      );
    }

    if (listing.soldOut) {
      return this.#gapResult(
        request,
        now,
        'sold_out',
        `Excursion "${listing.title}" is sold out for ${request.departDate}.`,
        spec,
        result.httpStatus,
        listing.exactListingUrl,
      );
    }

    if (!listing.dateSlotVerified || !listing.isExactListingUrl || listing.totalCents === null) {
      return this.#gapResult(
        request,
        now,
        'unverified_date_slot',
        `Excursion "${listing.title}" date slot or exact listing checkout on ${request.departDate} is unconfirmed.`,
        spec,
        result.httpStatus,
        listing.isExactListingUrl ? listing.exactListingUrl : null,
      );
    }

    return {
      kind: 'observation',
      provider: this.providerId,
      httpStatus: result.httpStatus,
      observation: {
        cityId: request.cityId,
        destinationCityId: null,
        component: 'excursion',
        provider: this.providerId,
        sourceLabel: `${listing.providerName} (exact listing date-verified)`,
        fetchedAt: now,
        expiresAt: null,
        departDate: request.departDate,
        returnDate: null,
        arrivalLocalDate: null,
        nights: null,
        travelers: request.travelers,
        valueCents: listing.totalCents,
        taxesFeesCents: listing.taxesFeesCents ?? null,
        atPropertyCents: null,
        currency: listing.currency.toUpperCase(),
        status: 'live',
        gapReason: null,
        gapDetail: null,
        isMemberPrice: false,
        isRefundable: listing.isRefundable,
        optionName: listing.title,
        fareOrRoomSpec: spec,
        deepLink: listing.exactListingUrl,
      },
    };
  }

  #gapResult(
    request: FetchRequest,
    now: Date,
    gapReason: GapReason,
    gapDetail: string,
    spec: JsonObject,
    httpStatus?: number,
    deepLink: string | null = null,
  ): ProviderFetchResult {
    return {
      kind: 'gap',
      provider: this.providerId,
      ...(httpStatus !== undefined ? { httpStatus } : {}),
      observation: {
        cityId: request.cityId,
        destinationCityId: null,
        component: 'excursion',
        provider: this.providerId,
        sourceLabel: `${this.providerId} (excursion catalog observer)`,
        fetchedAt: now,
        expiresAt: null,
        departDate: request.departDate,
        returnDate: null,
        arrivalLocalDate: null,
        nights: null,
        travelers: request.travelers,
        valueCents: null,
        currency: (request.currency ?? 'USD').toUpperCase(),
        status: 'gap',
        gapReason,
        gapDetail,
        isMemberPrice: false,
        isRefundable: null,
        optionName: null,
        fareOrRoomSpec: spec,
        deepLink,
      },
    };
  }
}
