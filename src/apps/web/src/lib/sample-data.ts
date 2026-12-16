import type {
  DestinationGridCard,
  ProviderCooldownStatus,
  RobbieTripModel,
} from '@tripbuilder/ui';
import {
  getCachedCityPhoto,
  getCachedExcursionPhoto,
  getCachedHotelPhoto,
} from './photo-manifest';
import explore110Data from './explore110-data.json';

function cityPhotoFields(cityId: string): {
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoAttribution?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
  photoGapReason?: string | undefined;
} {
  const entry = getCachedCityPhoto(cityId);
  if (!entry || entry.status !== 'cached' || !entry.localPath) {
    return {
      photoGapReason: entry?.gapReason ?? 'Verified licensed photo pending',
    };
  }
  return {
    localPhotoPath: entry.localPath,
    localPhotoAlt: entry.alt,
    localPhotoCaption: entry.caption,
    localPhotoAttribution: entry.attribution ?? undefined,
    localPhotoWidth: entry.width ?? undefined,
    localPhotoHeight: entry.height ?? undefined,
  };
}

function excursionPhotoFields(excId: string): {
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoAttribution?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
} {
  const entry = getCachedExcursionPhoto(excId);
  if (!entry || entry.status !== 'cached' || !entry.localPath) {
    return {};
  }
  return {
    localPhotoPath: entry.localPath,
    localPhotoAlt: entry.alt,
    localPhotoCaption: entry.caption,
    localPhotoAttribution: entry.attribution ?? undefined,
    localPhotoWidth: entry.width ?? undefined,
    localPhotoHeight: entry.height ?? undefined,
  };
}

function hotelPhotoFields(hotelId: string): {
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
} {
  const entry = getCachedHotelPhoto(hotelId);
  if (!entry || entry.status !== 'cached' || !entry.localPath) {
    return {};
  }
  return {
    localPhotoPath: entry.localPath,
    localPhotoAlt: entry.alt,
    localPhotoCaption: entry.caption,
    localPhotoWidth: entry.width ?? undefined,
    localPhotoHeight: entry.height ?? undefined,
  };
}

/**
 * Privacy-clean Lisbon + Athens sample trip model (zero personal balances,
 * zero account identifiers, zero remote image URLs).
 */
export const SAMPLE_LISBON_ATHENS_TRIP: RobbieTripModel = {
  id: 'lisbon-athens-summer-2027',
  title: 'Lisbon & Athens — Summer 2027',
  subtitle:
    '8 nights across Atlantic hills and Aegean ruins, with verified stay picks, generic credit routing, and honest named gaps.',
  travelers: 2,
  routePills: [
    { stop: 'Lisbon', nightsLabel: '4 nights' },
    { stop: 'Athens', nightsLabel: '4 nights' },
  ],
  freshnessLabel: 'Indicative cached & direct quotes; prices move',
  checkedAt: '2026-12-15',
  claimDisclaimer:
    'Cheapest found on named sources at check time; manual portals contingent; checkout terms not verified.',
  defaultPreset: 'value',
  stops: [
    {
      id: 'lisbon',
      city: 'Lisbon',
      country: 'Portugal',
      datesLabel: 'Jun 3–7, 2027',
      nights: 4,
      defaultHotelByPreset: {
        value: 'lis-value',
        mid: 'lis-mid',
        luxury: 'lis-lux',
      },
      paymentNote:
        'Generic 2+2 split toggle demonstrates splitting a 4-night stay into two 2-night bookings where an annual 2-night hotel credit applies.',
      youtubeFeelUrl: 'https://www.youtube.com/results?search_query=lisbon+baixa+chiado+walking+tour',
      bookingUrl: 'https://www.almalusahotels.com/',
      ...cityPhotoFields('lisbon'),
      hotels: [
        {
          id: 'lis-value',
          name: 'AlmaLusa Baixa/Chiado',
          ...hotelPhotoFields('lis-value'),
          neighborhood: 'Baixa · walkable flat streets',
          tier: 'value',
          nights: 4,
          grossUsd: 960,
          creditUsd: 200,
          creditLabel: 'Generic 2+ night hotel credit',
          splitEligible: true,
          splitGrossUsd: 980,
          splitCreditUsd: 400,
          splitLabel: '2+2 split across two 2-night credits',
          perks: ['Daily breakfast', 'Walkable historic core'],
          cancellation: 'Free cancellation until May 28, 2027',
          provenance: {
            source: 'Hotel Direct Quote Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
        {
          id: 'lis-mid',
          name: 'The Ivens Autograph Collection',
          ...hotelPhotoFields('lis-mid'),
          neighborhood: 'Chiado · dining & tram hub',
          tier: 'mid',
          nights: 4,
          grossUsd: 1460,
          creditUsd: 0,
          nonEditCreditNote: 'no Edit credit',
          contingentCredit: false,
          splitEligible: true,
          splitGrossUsd: 1490,
          splitCreditUsd: 500,
          splitLabel: '2+2 split across two 2-night collection bookings',
          perks: ['Breakfast for 2', '$100 property credit (contingent)', 'Late checkout'],
          cancellation: 'Free cancellation until May 30, 2027',
          provenance: {
            source: 'Collection Portal Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
        {
          id: 'lis-lux',
          name: 'Four Seasons Hotel Ritz Lisbon',
          ...hotelPhotoFields('lis-lux'),
          neighborhood: 'Parque Eduardo VII',
          tier: 'luxury',
          nights: 4,
          grossUsd: 2680,
          creditUsd: 250,
          creditLabel: 'Luxury collection credit',
          contingentCredit: true,
          contingentNote: 'Confirm preferred-partner rate parity directly',
          perks: ['Full breakfast', 'Rooftop track & spa', 'Room upgrade subject to arrival'],
          cancellation: 'Free cancellation until May 27, 2027',
          provenance: {
            source: 'Preferred Rate Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
      ],
    },
    {
      id: 'athens',
      city: 'Athens',
      country: 'Greece',
      datesLabel: 'Jun 7–11, 2027',
      nights: 4,
      defaultHotelByPreset: {
        value: 'ath-value',
        mid: 'ath-mid',
        luxury: 'ath-lux',
      },
      paymentNote:
        'Direct refundable stays; optional luxury upgrade carries higher summer surge.',
      youtubeFeelUrl: 'https://www.youtube.com/results?search_query=athens+plaka+acropolis+walking+tour',
      bookingUrl: 'https://house.ergonfoods.com/',
      ...cityPhotoFields('athens'),
      hotels: [
        {
          id: 'ath-value',
          name: 'Ergon House Athens',
          ...hotelPhotoFields('ath-value'),
          neighborhood: 'Plaka / Syntagma',
          tier: 'value',
          nights: 4,
          grossUsd: 890,
          creditUsd: 0,
          perks: ['Artisan food hall below', '8 min walk to Acropolis'],
          cancellation: 'Free cancellation until Jun 1, 2027',
          provenance: {
            source: 'Hotel Direct Quote Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
        {
          id: 'ath-mid',
          name: 'The Dolli at Acropolis',
          ...hotelPhotoFields('ath-mid'),
          neighborhood: 'Mitropoleos · Acropolis roof pool',
          tier: 'mid',
          nights: 4,
          grossUsd: 1620,
          creditUsd: 0,
          nonEditCreditNote: 'no Edit credit',
          contingentCredit: false,
          perks: ['Rooftop Acropolis pool', 'Breakfast included'],
          cancellation: 'Free cancellation until May 31, 2027',
          provenance: {
            source: 'Collection Portal Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
        {
          id: 'ath-lux',
          name: 'Hotel Grande Bretagne',
          ...hotelPhotoFields('ath-lux'),
          neighborhood: 'Syntagma Square',
          tier: 'luxury',
          nights: 4,
          grossUsd: 2440,
          creditUsd: 250,
          perks: ['Roof Garden breakfast', 'Thermal suite access'],
          cancellation: 'Free cancellation until Jun 1, 2027',
          provenance: {
            source: 'Preferred Rate Cache',
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
          },
        },
      ],
    },
  ],
  shapes: [
    {
      id: 'shape-baseline',
      mode: 'baseline',
      title: 'Balanced 4n Lisbon + 4n Athens',
      summary: '8 nights split evenly across two walkable anchor capitals.',
      giveUp: 'Skips Porto and overnight Peloponnese / island stays.',
      deltaUsd: 0,
      unpricedNights: 0,
      truthLabel: 'cached',
      sourceNote: 'All 8 hotel nights priced in selected stop cards.',
    },
    {
      id: 'shape-stretch',
      mode: 'stretch',
      title: 'Stretch: Early-June Midweek Shift',
      summary: 'Shift departure 1 day earlier to avoid Friday night surge.',
      giveUp: 'Requires midweek departure from home airport.',
      deltaUsd: -115,
      unpricedNights: 0,
      truthLabel: 'cached',
      sourceNote: 'Cached hotel calendar comparison for Jun 2–10.',
    },
    {
      id: 'shape-slow-deep',
      mode: 'slow_deep',
      title: 'Slow & Deep: +2 Nights Nafplio Coast',
      summary: 'Add 2 nights in Nafplio (Peloponnese) after Athens.',
      giveUp: 'Extends trip to 10 nights; Nafplio hotels not yet quoted.',
      deltaUsd: null,
      unpricedNights: 2,
      truthLabel: 'gap',
      sourceNote: 'Unpriced nights trigger Partial Total relabeling automatically.',
    },
  ],
  paymentRouting: [
    {
      stopId: 'lisbon',
      stopLabel: 'Lisbon (4 nights)',
      strategy: 'Apply generic 2+ night hotel collection credit (or 2+2 split if two credits available)',
      creditUsd: 200,
      contingent: false,
    },
    {
      stopId: 'athens',
      stopLabel: 'Athens (4 nights)',
      strategy: 'Direct refundable booking unless portal matches direct rate within 2%',
      creditUsd: 0,
      contingent: true,
      contingentReason: 'Manual portal rate parity must be checked live before committing credit',
    },
  ],
  eraserOption: {
    label: 'Generic Flexible Travel Eraser Offset',
    description: 'User-entered points redeemed at 1.0¢ against remaining verified travel spend',
    maxOffsetUsd: 350,
    contingent: true,
    note: 'Generic illustrative input — verify issuer redemption terms; never linked to personal accounts',
  },
  excursions: [
    {
      id: 'exc-sintra',
      stopId: 'lisbon',
      city: 'Lisbon',
      ...excursionPhotoFields('exc-sintra'),
      title: 'Sintra, Pena Palace & Cabo da Roca Small-Group Day',
      summary: 'Early-entry small van departing central Lisbon before bus crowds.',
      category: 'anchor',
      defaultEnabled: true,
      priceUsd: 188,
      perGroupNote: 'for 2 travelers',
      durationLabel: '8h',
      source: 'GetYourGuide (verified listing)',
      sourceUrl: 'https://www.getyourguide.com/lisbon-l42/',
      checkedAt: '2026-12-15',
      truthLabel: 'cached',
    },
    {
      id: 'exc-alfama-food',
      stopId: 'lisbon',
      city: 'Lisbon',
      ...excursionPhotoFields('exc-alfama-food'),
      title: 'Baixa & Mouraria Evening Petiscos & Wine Walk',
      summary: '4 family-run tascas covering bifanas, tinned fish, and Douro reds.',
      category: 'addon',
      defaultEnabled: false,
      priceUsd: 164,
      perGroupNote: 'for 2 travelers',
      durationLabel: '3.5h',
      source: 'Devour Tours Lisbon',
      sourceUrl: 'https://devourtours.com/destinations/portugal/lisbon/',
      checkedAt: '2026-12-15',
      truthLabel: 'cached',
    },
    {
      id: 'exc-acropolis',
      stopId: 'athens',
      city: 'Athens',
      ...excursionPhotoFields('exc-acropolis'),
      title: 'Early-Morning Acropolis & Acropolis Museum Guided Walk',
      summary: '8:00 AM south-slope entry ahead of midday heat and cruise groups.',
      category: 'anchor',
      defaultEnabled: true,
      priceUsd: 156,
      perGroupNote: 'for 2 travelers (tickets + guide)',
      durationLabel: '4h',
      source: 'GetYourGuide (verified listing)',
      sourceUrl: 'https://www.getyourguide.com/athens-l91/',
      checkedAt: '2026-12-15',
      truthLabel: 'cached',
    },
    {
      id: 'exc-sounion',
      stopId: 'athens',
      city: 'Athens',
      ...excursionPhotoFields('exc-sounion'),
      title: 'Cape Sounion Temple of Poseidon Sunset Private Car',
      summary: 'Coastal Riviera drive with unhurried sunset stop.',
      category: 'luxury_addon',
      defaultEnabled: false,
      priceUsd: 310,
      perGroupNote: 'estimated private transfer (quarantined)',
      durationLabel: '5h',
      source: 'Local operator rough quote (unverified)',
      sourceUrl: 'https://www.visitgreece.gr/',
      checkedAt: '2026-12-15',
      truthLabel: 'estimate',
    },
  ],
  hops: [
    {
      id: 'hop-lis-ath',
      fromCity: 'Lisbon',
      toCity: 'Athens',
      mode: 'flight',
      durationLabel: '4h 05m nonstop',
      datesLabel: 'Jun 7, 2027',
      fareUsd: 348,
      truthLabel: 'cached',
      source: 'Airline Direct Fare Cache (2 travelers, cabin bag)',
      checkedAt: '2026-12-15',
      leads: ['Aegean Airlines nonstop LIS-ATH', 'Check checked-bag add-on before ticketing'],
    },
    {
      id: 'hop-home-openjaw',
      fromCity: 'Home Gateway',
      toCity: 'Lisbon / return from Athens',
      mode: 'flight',
      durationLabel: 'Open-jaw transatlantic',
      datesLabel: 'Jun 2–11, 2027',
      fareUsd: null,
      truthLabel: 'gap',
      source: 'Manual airline / award check required',
      checkedAt: '2026-12-15',
      gapReason: 'Open-jaw long-haul fare depends on home airport and award space release',
      leads: ['Compare cash open-jaw vs one-way alliance awards', 'Sample all weekdays to avoid Tuesday bias'],
    },
  ],
  extensions: [
    {
      id: 'ext-porto',
      title: 'Add 2 nights in Porto (Alfa Pendular rail from Lisbon)',
      kind: 'within_trip_swap',
      transitLabel: '2h 50m direct rail',
      giveUp: 'Reduces Lisbon from 4n to 2n or adds 2 nights to trip length',
      estimatedDeltaNote: 'Modeled ~$240 hotels + ~$70 rail for 2 (excluded from totals)',
      truthLabel: 'gap',
      gapReason: 'June 2027 CP rail booking window opens 60 days prior',
    },
    {
      id: 'ext-delphi',
      title: 'Delphi Classical Sanctuary Day Arc from Athens',
      kind: 'day_trip',
      transitLabel: '2h 40m each way by bus/car',
      giveUp: 'Full day away from Athens neighborhoods (no extra hotel night)',
      estimatedDeltaNote: 'Modeled ~$130 for 2 (excluded from totals)',
      truthLabel: 'estimate',
      gapReason: '2027 summer day-arc operator schedule not yet confirmed',
    },
    {
      id: 'ext-meteora',
      title: 'Meteora Monasteries Overnight (+2n rail/car loop)',
      kind: 'contingent_flight_change',
      transitLabel: '4h surface each way from Athens',
      giveUp: 'Requires shifting return flight out by 2 days',
      estimatedDeltaNote: 'Unpriced summer hotel + flight change fee (excluded)',
      truthLabel: 'gap',
      gapReason: 'Contingent on return flight change terms',
    },
  ],
  gaps: [
    {
      id: 'gap-openjaw',
      code: 'UNPRICED_HOP',
      title: 'Transatlantic open-jaw long-haul flights',
      detail: 'Long-haul home-to-Lisbon / Athens-to-home fares vary by origin airport and are not summed into the hotel/regional ledger.',
      affectedItem: 'Home -> LIS / ATH -> Home',
      actionHint: 'Run live origin flight search and paste verified fare before committing',
    },
    {
      id: 'gap-portal-terms',
      code: 'UNVERIFIED_OFFER_TERMS',
      title: 'Issuer hotel-collection offer tile terms',
      detail: 'General card benefits never settle an offer-specific credit or stacking question.',
      affectedItem: 'Mid-range & luxury collection credits',
      actionHint: 'Inspect exact portal checkout tile before transferring points or paying',
    },
  ],
};

// Real Summer 2027 110-destination dataset parsed deterministically from data/100-destinations-2027.zip:
// 110 cities · 94 priced · 1,526 underlying rows · 17 same-date aligned (Cheapest: Medellín $1,107 Aug 10; median: $1,604).
export const EXPLORE_110_SUMMARY = explore110Data.summary;

export const SUMMER_2027_110_DESTINATIONS: DestinationGridCard[] =
  explore110Data.destinations as unknown as DestinationGridCard[];

export const PROVIDER_COOLDOWN_STATUS: ProviderCooldownStatus[] = [
  {
    provider: 'duffel_flights',
    status: 'ok',
    lastCheckedAt: '2026-12-15T18:10:00Z',
    cooldownUntil: null,
    cacheAgeMinutes: 42,
    note: 'Read-only status; live refresh requires explicit scheduled job or manual budget approval.',
  },
  {
    provider: 'liteapi_hotels',
    status: 'cooldown',
    lastCheckedAt: '2026-12-15T17:40:00Z',
    cooldownUntil: '2026-12-15T21:40:00Z',
    cacheAgeMinutes: 72,
    note: 'Serving cached summer observations while respecting 429 provider cooldown.',
  },
  {
    provider: 'getyourguide_excursions',
    status: 'ok',
    lastCheckedAt: '2026-12-15T16:55:00Z',
    cooldownUntil: null,
    cacheAgeMinutes: 117,
    note: 'Exact listing IDs verified against cache.',
  },
  {
    provider: 'seats_aero_awards',
    status: 'cache_only',
    lastCheckedAt: '2026-12-15T12:00:00Z',
    cooldownUntil: null,
    cacheAgeMinutes: 412,
    note: 'Opportunistic free coverage only; no user API key required.',
  },
];

// Sanitized immutable snapshot store (in-memory for Next.js runtime; zero personal data)
const SNAPSHOT_STORE = new Map<string, RobbieTripModel>([
  [SAMPLE_LISBON_ATHENS_TRIP.id, SAMPLE_LISBON_ATHENS_TRIP],
  ['demo', SAMPLE_LISBON_ATHENS_TRIP],
]);

export function getSnapshotById(id: string): RobbieTripModel | undefined {
  return SNAPSHOT_STORE.get(id);
}

export function listSnapshotIds(): string[] {
  return Array.from(SNAPSHOT_STORE.keys());
}

const MAX_SNAPSHOT_STORE_ENTRIES = 100;

const FORBIDDEN_KEYS = new Set([
  'personalbalances',
  'accountbalances',
  'cardnumbers',
  'credentials',
  'devverify',
  'devverifypanel',
  'apikey',
  'apikeys',
  'password',
  'ssn',
]);

const FORBIDDEN_PATTERNS = [
  /credit card balance/i,
  /account number/i,
  /bank balance/i,
  /duffel_live_/i,
  /hotel_[a-z]+_api_key/i,
  /dev-verify-panel/i,
  /\b(?:\d[ -]*?){13,19}\b/, // PAN-like card digit sequence
];

function hasForbiddenRecursive(value: unknown, depth = 0): boolean {
  if (depth > 20 || value === null || value === undefined) return false;
  if (typeof value === 'string') {
    return FORBIDDEN_PATTERNS.some((rx) => rx.test(value));
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenRecursive(item, depth + 1));
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k.toLowerCase().replace(/[_-]/g, ''))) {
        return true;
      }
      if (hasForbiddenRecursive(v, depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

export function containsForbiddenPersonalContent(payload: unknown): boolean {
  return hasForbiddenRecursive(payload, 0);
}

export function saveImmutableSnapshot(
  trip: RobbieTripModel
): { id: string; created: boolean } {
  const cleanId = trip.id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  const id = cleanId || `snap-${Date.now()}`;
  if (SNAPSHOT_STORE.has(id)) {
    return { id, created: false };
  }
  if (SNAPSHOT_STORE.size >= MAX_SNAPSHOT_STORE_ENTRIES) {
    // Evict oldest non-default snapshot to bound memory
    for (const existingKey of SNAPSHOT_STORE.keys()) {
      if (existingKey !== SAMPLE_LISBON_ATHENS_TRIP.id && existingKey !== 'demo') {
        SNAPSHOT_STORE.delete(existingKey);
        break;
      }
    }
  }
  SNAPSHOT_STORE.set(id, Object.freeze({ ...trip, id }));
  return { id, created: true };
}
