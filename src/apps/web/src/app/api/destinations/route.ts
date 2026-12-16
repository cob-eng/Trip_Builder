import { NextRequest, NextResponse } from 'next/server';
import { SUMMER_2027_110_DESTINATIONS } from '@/lib/sample-data';
import { checkRateLimit } from '@/lib/rate-limit';
import type { NightsOption } from '@tripbuilder/ui';

const ALLOWED_NIGHTS = new Set<number>([5, 7, 10, 14]);

/**
 * GET /api/destinations
 * Returns the 110-destination Summer 2027 snapshot enforcing aligned-only
 * headline totals (17/110) vs explicit named gaps (93/110).
 * Night toggle uses exact formula: 2 * sampled_flight_pp + nights * cached_hotel_nightly,
 * labeling >5 nights explicitly as "hotel-nightly extrapolation".
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const rl = checkRateLimit(req, {
    keyPrefix: 'api:destinations',
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded. Please retry shortly.',
        retryAfterSec: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSec) },
      }
    );
  }

  const { searchParams } = new URL(req.url);
  const region = searchParams.get('region') ?? 'ALL';
  const alignedOnly = searchParams.get('alignedOnly') === 'true';
  const query = (searchParams.get('q') ?? '').trim().toLowerCase();
  const rawNights = Number(searchParams.get('nights') ?? '5');
  const nights: NightsOption = ALLOWED_NIGHTS.has(rawNights)
    ? (rawNights as NightsOption)
    : 5;

  const isExtrapolated = nights > 5;

  const filtered = SUMMER_2027_110_DESTINATIONS.filter((d) => {
    if (region !== 'ALL' && d.region !== region) return false;
    if (alignedOnly && d.alignedHeadlineUsd === null) return false;
    if (query) {
      const hay =
        `${d.city} ${d.country} ${d.region} ${d.sensoryLine}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }).map((d) => {
    // Exact formula: 2 * sampled_flight_pp + nights * cached_hotel_nightly
    // (In our catalog flightUsd stores 2 * sampled_flight_pp and hotel5nUsd stores 5 * cached_hotel_nightly)
    const sampledFlightPp =
      d.flightUsd !== null ? Math.round((d.flightUsd / 2) * 100) / 100 : null;
    const cachedHotelNightly =
      d.hotel5nUsd !== null ? Math.round((d.hotel5nUsd / 5) * 100) / 100 : null;
    const displayedTotalUsd =
      d.alignedHeadlineUsd !== null &&
      sampledFlightPp !== null &&
      cachedHotelNightly !== null
        ? nights === 5
          ? d.alignedHeadlineUsd
          : Math.round(2 * sampledFlightPp + nights * cachedHotelNightly)
        : null;

    return {
      ...d,
      sampledFlightPp,
      cachedHotelNightly,
      displayedNights: nights,
      displayedTotalUsd,
      extrapolationLabel:
        displayedTotalUsd !== null && isExtrapolated
          ? 'hotel-nightly extrapolation'
          : null,
    };
  });

  const totalAlignedInCatalog = SUMMER_2027_110_DESTINATIONS.filter(
    (d) => d.alignedHeadlineUsd !== null
  ).length;

  return NextResponse.json({
    catalogTotal: SUMMER_2027_110_DESTINATIONS.length,
    alignedTotal: totalAlignedInCatalog,
    namedGapsTotal: SUMMER_2027_110_DESTINATIONS.length - totalAlignedInCatalog,
    sampledDates: [
      'Jun 1, 2027',
      'Jun 15, 2027',
      'Jun 29, 2027',
      'Jul 13, 2027',
      'Jul 27, 2027',
      'Aug 10, 2027',
    ],
    nights,
    extrapolationDisclosure: isExtrapolated
      ? `hotel-nightly extrapolation: 2 * sampled_flight_pp + ${nights} * cached_hotel_nightly`
      : '5-night sampled baseline (no extrapolation)',
    count: filtered.length,
    destinations: filtered,
  });
}
