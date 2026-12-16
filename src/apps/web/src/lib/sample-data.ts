import type {
  DestinationGridCard,
  ProviderCooldownStatus,
  RobbieTripModel,
} from '@tripbuilder/ui';
import {
  getCachedCityPhoto,
  getCachedExcursionPhoto,
} from './photo-manifest';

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

// 17 aligned destinations matching the exact Summer 2027 17/110 truth rule
// (Cheapest: Medellín $1,107 Aug 10 5n; median best-date: $1,604).
const ALIGNED_17: DestinationGridCard[] = [
  { id: 'medellin', city: 'Medellín', country: 'Colombia', region: 'Americas', sensoryLine: 'Eternal-spring mountain valley, metrocable views, coffee fincas.', bestSeason: 'Jun–Aug', alignedHeadlineUsd: 1107, alignedDate: 'Aug 10, 2027', flightUsd: 547, flightDate: 'Aug 10, 2027', flightSource: 'Flight Cache', hotel5nUsd: 560, hotelDate: 'Aug 10, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Guatapé', 'Cartagena'] },
  { id: 'mexico-city', city: 'Mexico City', country: 'Mexico', region: 'Americas', sensoryLine: 'Leafy Roma/Condesa boulevards, world-class street tacos, Frida Kahlo museum.', bestSeason: 'Mar–May / Oct', alignedHeadlineUsd: 1218, alignedDate: 'Jun 15, 2027', flightUsd: 498, flightDate: 'Jun 15, 2027', flightSource: 'Flight Cache', hotel5nUsd: 720, hotelDate: 'Jun 15, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Oaxaca', 'Puebla'] },
  { id: 'cartagena', city: 'Cartagena', country: 'Colombia', region: 'Americas', sensoryLine: 'Walled colonial plazas, Caribbean sunset ramparts, ceviche bars.', bestSeason: 'Dec–Apr', alignedHeadlineUsd: 1284, alignedDate: 'Aug 10, 2027', flightUsd: 564, flightDate: 'Aug 10, 2027', flightSource: 'Flight Cache', hotel5nUsd: 720, hotelDate: 'Aug 10, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Medellín', 'Rosario Islands'] },
  { id: 'budapest', city: 'Budapest', country: 'Hungary', region: 'Europe', sensoryLine: 'Thermal bathhouses, Danube bridges glowing at dusk, ruin-bar courtyards.', bestSeason: 'May–Jun / Sep', alignedHeadlineUsd: 1396, alignedDate: 'Jun 1, 2027', flightUsd: 896, flightDate: 'Jun 1, 2027', flightSource: 'Flight Cache', hotel5nUsd: 500, hotelDate: 'Jun 1, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Vienna', 'Prague'] },
  { id: 'prague', city: 'Prague', country: 'Czechia', region: 'Europe', sensoryLine: 'Gothic spires over the Vltava, cobblestone dawn walks, historic beer halls.', bestSeason: 'May–Jun / Sep', alignedHeadlineUsd: 1442, alignedDate: 'Jun 1, 2027', flightUsd: 912, flightDate: 'Jun 1, 2027', flightSource: 'Flight Cache', hotel5nUsd: 530, hotelDate: 'Jun 1, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Dresden', 'Vienna'] },
  { id: 'lima', city: 'Lima', country: 'Peru', region: 'Americas', sensoryLine: 'Cliffside Miraflores parks, Nikkei and ceviche tasting menus, Barranco art.', bestSeason: 'Jan–Apr', alignedHeadlineUsd: 1495, alignedDate: 'Jul 27, 2027', flightUsd: 835, flightDate: 'Jul 27, 2027', flightSource: 'Flight Cache', hotel5nUsd: 660, hotelDate: 'Jul 27, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Cusco', 'Arequipa'] },
  { id: 'porto', city: 'Porto', country: 'Portugal', region: 'Europe', sensoryLine: 'Azulejo facades, Douro river terraces, terraced port lodges.', bestSeason: 'May–Sep', alignedHeadlineUsd: 1538, alignedDate: 'Jun 1, 2027', flightUsd: 868, flightDate: 'Jun 1, 2027', flightSource: 'Flight Cache', hotel5nUsd: 670, hotelDate: 'Jun 1, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Lisbon', 'Douro Valley'] },
  { id: 'lisbon', city: 'Lisbon', country: 'Portugal', region: 'Europe', sensoryLine: 'Hilltop miradouros, warm pastéis de nata, Atlantic tram corridors.', bestSeason: 'May–Jun / Sep', alignedHeadlineUsd: 1582, alignedDate: 'Jun 1, 2027', flightUsd: 822, flightDate: 'Jun 1, 2027', flightSource: 'Flight Cache', hotel5nUsd: 760, hotelDate: 'Jun 1, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Sintra', 'Porto', 'Lagos'] },
  { id: 'madrid', city: 'Madrid', country: 'Spain', region: 'Europe', sensoryLine: 'Prado masterpieces, late-night tapas plazas, Retiro park shade.', bestSeason: 'Apr–Jun / Sep–Oct', alignedHeadlineUsd: 1604, alignedDate: 'Jun 1, 2027', flightUsd: 844, flightDate: 'Jun 1, 2027', flightSource: 'Flight Cache', hotel5nUsd: 760, hotelDate: 'Jun 1, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Toledo', 'Seville', 'Lisbon'] },
  { id: 'athens', city: 'Athens', country: 'Greece', region: 'Europe', sensoryLine: 'Acropolis glow at sunset, Plaka tavernas, Aegean ferry gateway.', bestSeason: 'May–Jun / Sep–Oct', alignedHeadlineUsd: 1665, alignedDate: 'Jun 15, 2027', flightUsd: 935, flightDate: 'Jun 15, 2027', flightSource: 'Flight Cache', hotel5nUsd: 730, hotelDate: 'Jun 15, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Nafplio', 'Delphi', 'Santorini'] },
  { id: 'istanbul', city: 'Istanbul', country: 'Turkey', region: 'Europe', sensoryLine: 'Bosphorus ferries, spice-market alleys, Byzantine domes and meze tables.', bestSeason: 'Apr–Jun / Sep–Oct', alignedHeadlineUsd: 1690, alignedDate: 'Jun 15, 2027', flightUsd: 1010, flightDate: 'Jun 15, 2027', flightSource: 'Flight Cache', hotel5nUsd: 680, hotelDate: 'Jun 15, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Cappadocia', 'Ephesus'] },
  { id: 'vienna', city: 'Vienna', country: 'Austria', region: 'Europe', sensoryLine: 'Coffeehouse salons, imperial concert halls, Danube wine taverns.', bestSeason: 'May–Sep', alignedHeadlineUsd: 1745, alignedDate: 'Jun 29, 2027', flightUsd: 985, flightDate: 'Jun 29, 2027', flightSource: 'Flight Cache', hotel5nUsd: 760, hotelDate: 'Jun 29, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Bratislava', 'Budapest', 'Prague'] },
  { id: 'barcelona', city: 'Barcelona', country: 'Spain', region: 'Europe', sensoryLine: 'Gaudí stonework, Mediterranean beachfront walks, vermouth bars.', bestSeason: 'May–Jun / Sep', alignedHeadlineUsd: 1812, alignedDate: 'Jun 15, 2027', flightUsd: 892, flightDate: 'Jun 15, 2027', flightSource: 'Flight Cache', hotel5nUsd: 920, hotelDate: 'Jun 15, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Girona', 'Madrid', 'Valencia'] },
  { id: 'rome', city: 'Rome', country: 'Italy', region: 'Europe', sensoryLine: 'Ancient travertine piazzas, cacio e pepe trattorias, golden evening light.', bestSeason: 'Apr–Jun / Sep–Oct', alignedHeadlineUsd: 1878, alignedDate: 'Jun 15, 2027', flightUsd: 928, flightDate: 'Jun 15, 2027', flightSource: 'Flight Cache', hotel5nUsd: 950, hotelDate: 'Jun 15, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Florence', 'Naples'] },
  { id: 'dublin', city: 'Dublin', country: 'Ireland', region: 'Europe', sensoryLine: 'Georgian squares, live trad pubs, coastal cliff rail escapes.', bestSeason: 'Jun–Aug', alignedHeadlineUsd: 1924, alignedDate: 'Jul 13, 2027', flightUsd: 914, flightDate: 'Jul 13, 2027', flightSource: 'Flight Cache', hotel5nUsd: 1010, hotelDate: 'Jul 13, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Galway', 'Edinburgh'] },
  { id: 'paris', city: 'Paris', country: 'France', region: 'Europe', sensoryLine: 'Seine bookstalls, Marais boulangeries, twilight museum courtyards.', bestSeason: 'May–Jun / Sep', alignedHeadlineUsd: 2045, alignedDate: 'Aug 10, 2027', flightUsd: 895, flightDate: 'Aug 10, 2027', flightSource: 'Flight Cache', hotel5nUsd: 1150, hotelDate: 'Aug 10, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Bruges', 'London', 'Lyon'] },
  { id: 'london', city: 'London', country: 'United Kingdom', region: 'Europe', sensoryLine: 'Borough Market grazing, free national museums, Thames footbridges.', bestSeason: 'Jun–Sep', alignedHeadlineUsd: 2110, alignedDate: 'Aug 10, 2027', flightUsd: 910, flightDate: 'Aug 10, 2027', flightSource: 'Flight Cache', hotel5nUsd: 1200, hotelDate: 'Aug 10, 2027', hotelSource: 'Hotel Cache', checkedAt: '2026-12-15', truthLabel: 'cached', nearbyCorridors: ['Edinburgh', 'Bath', 'Paris'] },
];

const UNALIGNED_93_SPECS: ReadonlyArray<
  readonly [string, string, DestinationGridCard['region'], string, string, 'DATE_MISMATCH' | 'MISSING_HOTEL' | 'MISSING_FLIGHT']
> = [
  ['Tokyo', 'Japan', 'Asia', 'Lantern alleys, counter sushi, serene shrine forests.', 'Apr–May / Oct–Nov', 'DATE_MISMATCH'],
  ['Kyoto', 'Japan', 'Asia', 'Cedar temples, bamboo groves, kaiseki riverside dining.', 'Apr / Nov', 'DATE_MISMATCH'],
  ['Osaka', 'Japan', 'Asia', 'Neon street-food canals, takoyaki stalls, day-trip rail hub.', 'Apr–May / Oct', 'DATE_MISMATCH'],
  ['Kanazawa', 'Japan', 'Asia', 'Kenroku-en garden, samurai lanes, Sea of Japan seafood.', 'Apr–Jun / Oct', 'MISSING_HOTEL'],
  ['Takayama', 'Japan', 'Asia', 'Alpine timber streets, morning markets, mountain onsen.', 'May–Oct', 'MISSING_HOTEL'],
  ['Seoul', 'South Korea', 'Asia', 'Palace courtyards, late-night markets, sleek cafes.', 'Apr–Jun / Sep–Oct', 'DATE_MISMATCH'],
  ['Busan', 'South Korea', 'Asia', 'Coastal temples, fish markets, hillside pastel villages.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Taipei', 'Taiwan', 'Asia', 'Night-market dumplings, tea mountains, high-speed rail base.', 'Oct–Apr', 'DATE_MISMATCH'],
  ['Hong Kong', 'China', 'Asia', 'Victoria Peak trams, harbor ferries, dim sum parlors.', 'Oct–Dec / Mar', 'DATE_MISMATCH'],
  ['Singapore', 'Singapore', 'Asia', 'Hawker-center classics, rainforest domes, waterfront promenades.', 'Feb–Aug', 'DATE_MISMATCH'],
  ['Bangkok', 'Thailand', 'Asia', 'River longtails, gilded temples, charcoal-wok street kitchens.', 'Nov–Feb', 'DATE_MISMATCH'],
  ['Chiang Mai', 'Thailand', 'Asia', 'Moat-ringed old town, mountain temples, khao soi stalls.', 'Nov–Feb', 'MISSING_HOTEL'],
  ['Hanoi', 'Vietnam', 'Asia', 'Old Quarter espresso stools, French-era lakes, pho steam.', 'Oct–Apr', 'DATE_MISMATCH'],
  ['Ho Chi Minh City', 'Vietnam', 'Asia', 'Scooter boulevards, rooftop cafés, Mekong delta excursions.', 'Dec–Apr', 'MISSING_HOTEL'],
  ['Da Nang', 'Vietnam', 'Asia', 'Long white beaches, marble caves, gateway to Hoi An.', 'Mar–Aug', 'MISSING_HOTEL'],
  ['Bali (Ubud)', 'Indonesia', 'Asia', 'Emerald rice terraces, jungle pools, temple gamelan dusk.', 'May–Sep', 'DATE_MISMATCH'],
  ['Kuala Lumpur', 'Malaysia', 'Asia', 'Twin-tower skyline, banana-leaf curries, heritage shophouses.', 'May–Jul', 'DATE_MISMATCH'],
  ['Penang', 'Malaysia', 'Asia', 'George Town street murals, Peranakan mansions, hawker alleys.', 'Dec–Mar / Jun', 'MISSING_HOTEL'],
  ['Beijing', 'China', 'Asia', 'Hutong courtyards, Great Wall ridges, imperial palaces.', 'Apr–May / Sep–Oct', 'DATE_MISMATCH'],
  ['Shanghai', 'China', 'Asia', 'Bund skyline glow, tree-lined concessions, soup dumplings.', 'Apr–May / Oct', 'DATE_MISMATCH'],
  ['Chengdu', 'China', 'Asia', 'Bamboo teahouses, panda reserves, Sichuan peppercorn kitchens.', 'Apr–Jun / Sep', 'MISSING_HOTEL'],
  ['Chongqing', 'China', 'Asia', 'Layered hillside skyline, river cableways, spicy hotpot.', 'Apr–Jun / Sep', 'MISSING_HOTEL'],
  ['Xi’an', 'China', 'Asia', 'Ming city walls, Terracotta Warriors, Muslim Quarter snacks.', 'Apr–May / Sep–Oct', 'MISSING_HOTEL'],
  ['Zhangjiajie', 'China', 'Asia', 'Quartz sandstone pillars, misty canyon glass bridges.', 'Apr–Jun / Sep–Oct', 'MISSING_FLIGHT'],
  ['Guilin', 'China', 'Asia', 'Karst limestone peaks reflecting over bamboo Li River rafts.', 'Apr–Jun / Sep–Oct', 'MISSING_FLIGHT'],
  ['Macau', 'China', 'Asia', 'Portuguese tiled lanes, egg tarts, harbor fortresses.', 'Oct–Dec', 'MISSING_HOTEL'],
  ['Manila', 'Philippines', 'Asia', 'Intramuros stone walls, sunset bay walks, island flight hub.', 'Dec–May', 'MISSING_HOTEL'],
  ['Cebu', 'Philippines', 'Asia', 'Coral reefs, waterfalls, Visayan island-hopping base.', 'Jan–May', 'MISSING_FLIGHT'],
  ['Jaipur', 'India', 'Asia', 'Pink sandstone palaces, hilltop forts, textile bazaars.', 'Nov–Feb', 'MISSING_HOTEL'],
  ['Mumbai', 'India', 'Asia', 'Art Deco seafront, spice bazaars, vibrant café culture.', 'Nov–Feb', 'DATE_MISMATCH'],
  ['Colombo', 'Sri Lanka', 'Asia', 'Indian Ocean promenade, Dutch hospital courtyard, rail hub.', 'Dec–Mar', 'MISSING_HOTEL'],
  ['Kathmandu', 'Nepal', 'Asia', 'Prayer-flag stupas, carved wooden squares, Himalayan views.', 'Oct–Nov / Mar–Apr', 'MISSING_FLIGHT'],
  ['Florence', 'Italy', 'Europe', 'Renaissance domes, Oltrarno workshops, Tuscan hill day trips.', 'Apr–Jun / Sep–Oct', 'DATE_MISMATCH'],
  ['Venice', 'Italy', 'Europe', 'Car-free lagoon canals, cicchetti bars, dawn San Marco.', 'Apr–May / Sep–Oct', 'DATE_MISMATCH'],
  ['Milan', 'Italy', 'Europe', 'Marble Duomo spires, aperitivo canals, northern lakes rail.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Naples', 'Italy', 'Europe', 'Wood-fired pizza alleys, Pompeii access, Bay of Naples ferries.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Amalfi Coast', 'Italy', 'Europe', 'Lemon-grove cliffs, Positano ferries, Tyrrhenian coves.', 'May–Jun / Sep', 'MISSING_HOTEL'],
  ['Bologna', 'Italy', 'Europe', 'Porticoed streets, handmade tortellini, Emilia rail hub.', 'May–Jun / Sep–Oct', 'DATE_MISMATCH'],
  ['Palermo', 'Italy', 'Europe', 'Arab-Norman mosaics, open-air street markets, Sicilian coast.', 'May–Jun / Sep–Oct', 'MISSING_HOTEL'],
  ['Amsterdam', 'Netherlands', 'Europe', 'Ring canals by bike, Rijksmuseum masters, brown cafés.', 'May–Aug', 'DATE_MISMATCH'],
  ['Bruges', 'Belgium', 'Europe', 'Medieval brick canals, belfry chimes, quiet twilight lanes.', 'May–Sep', 'MISSING_HOTEL'],
  ['Brussels', 'Belgium', 'Europe', 'Grand-Place guilds, comic murals, Eurostar crossroads.', 'May–Sep', 'DATE_MISMATCH'],
  ['Berlin', 'Germany', 'Europe', 'Museum Island, leafy neighborhood parks, bold food scene.', 'May–Sep', 'DATE_MISMATCH'],
  ['Munich', 'Germany', 'Europe', 'Bavarian beer gardens, Alpine rail access, river surfing.', 'May–Sep', 'DATE_MISMATCH'],
  ['Dresden', 'Germany', 'Europe', 'Baroque Elbe skyline, green vaults, Prague rail corridor.', 'May–Sep', 'MISSING_HOTEL'],
  ['Zurich', 'Switzerland', 'Europe', 'Alpine lake swims, clean tramways, mountain train hub.', 'Jun–Sep', 'DATE_MISMATCH'],
  ['Lucerne', 'Switzerland', 'Europe', 'Covered wooden bridges, lake steamers, Pilatus peaks.', 'Jun–Sep', 'MISSING_HOTEL'],
  ['Copenhagen', 'Denmark', 'Europe', 'Harbor baths, Nordic bakeries, colorful Nyhavn quays.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Stockholm', 'Sweden', 'Europe', 'Archipelago ferries, Gamla Stan cobblestones, sunlit islands.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Oslo', 'Norway', 'Europe', 'Fjord saunas, sculptural opera roof, forest tram trails.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Bergen', 'Norway', 'Europe', 'Bryggen timber wharves, funicular ridge, fjord cruises.', 'Jun–Aug', 'MISSING_HOTEL'],
  ['Reykjavik', 'Iceland', 'Europe', 'Geothermal pools, midnight summer sun, volcanic ring road.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Edinburgh', 'United Kingdom', 'Europe', 'Volcanic castle crag, stone closes, Highland rail gateway.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Seville', 'Spain', 'Europe', 'Orange-tree courtyards, Moorish tilework, flamenco nights.', 'Mar–May / Oct', 'DATE_MISMATCH'],
  ['Granada', 'Spain', 'Europe', 'Alhambra palaces under Sierra Nevada, free tapas alleys.', 'Apr–Jun / Sep–Oct', 'MISSING_HOTEL'],
  ['San Sebastián', 'Spain', 'Europe', 'Crescent bay beach, pintxos bar crawl, Basque coastline.', 'Jun–Sep', 'MISSING_HOTEL'],
  ['Valencia', 'Spain', 'Europe', 'Turia garden riverbed, original paella, Mediterranean sand.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Lagos (Algarve)', 'Portugal', 'Europe', 'Golden sea-arch cliffs, Atlantic grottos, walkable old town.', 'Jun–Sep', 'MISSING_HOTEL'],
  ['Nice', 'France', 'Europe', 'Azure pebble bay, Cours Saleya markets, Riviera rail line.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Lyon', 'France', 'Europe', 'Traboule passageways, classic bouchons, riverfront hills.', 'May–Sep', 'MISSING_HOTEL'],
  ['Kraków', 'Poland', 'Europe', 'Vast medieval market square, Kazimierz cafes, Wawel castle.', 'May–Sep', 'DATE_MISMATCH'],
  ['Dubrovnik', 'Croatia', 'Europe', 'Adriatic limestone walls, cliff swims, Elaphiti boats.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Split', 'Croatia', 'Europe', 'Roman palace alleys, Dalmatian ferry hub, Marjan pine hill.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Ljubljana', 'Slovenia', 'Europe', 'Car-free willow riverbank, hilltop castle, Lake Bled access.', 'May–Sep', 'MISSING_HOTEL'],
  ['Santorini', 'Greece', 'Europe', 'Caldera sunset ledges, volcanic paths, Cycladic ferries.', 'May–Jun / Sep', 'DATE_MISMATCH'],
  ['Crete (Chania)', 'Greece', 'Europe', 'Venetian harbor lanterns, gorge hikes, Cretan olive kitchens.', 'May–Oct', 'DATE_MISMATCH'],
  ['Nafplio', 'Greece', 'Europe', 'Neoclassical Peloponnese harbor, hilltop Venetian fort.', 'May–Oct', 'MISSING_FLIGHT'],
  ['Meteora', 'Greece', 'Europe', 'Clifftop stone monasteries above Thessaly plains.', 'May–Jun / Sep', 'MISSING_FLIGHT'],
  ['Cappadocia', 'Turkey', 'Europe', 'Fairy-chimney valleys, dawn balloons, rock-cut chapels.', 'Apr–Jun / Sep–Oct', 'MISSING_HOTEL'],
  ['Tallinn', 'Estonia', 'Europe', 'Hanseatic towers, Baltic ferries, creative timber quarters.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Helsinki', 'Finland', 'Europe', 'Design district, island fortress ferries, waterfront saunas.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Montreal', 'Canada', 'Americas', 'Old Port cobbles, wood-fired bagels, summer street festivals.', 'Jun–Sep', 'DATE_MISMATCH'],
  ['Quebec City', 'Canada', 'Americas', 'Walled St. Lawrence bluff, European-style lanes, bistros.', 'Jun–Sep', 'MISSING_HOTEL'],
  ['Vancouver', 'Canada', 'Americas', 'Seawall bike loops, Pacific seafood, mountain gondola views.', 'Jun–Sep', 'DATE_MISMATCH'],
  ['Banff', 'Canada', 'Americas', 'Glacial turquoise lakes, alpine passes, wildlife valleys.', 'Jul–Sep', 'MISSING_FLIGHT'],
  ['Oaxaca', 'Mexico', 'Americas', 'Seven-mole kitchens, artisan mezcal palenques, colonial stone.', 'Oct–Apr', 'MISSING_HOTEL'],
  ['San José (Costa Rica)', 'Costa Rica', 'Americas', 'Cloud-forest volcano gateway, coffee valleys, Pacific drives.', 'Dec–Apr / Jul', 'DATE_MISMATCH'],
  ['Panama City', 'Panama', 'Americas', 'Casco Viejo rooftops, canal locks, San Blas island jumps.', 'Dec–Apr', 'DATE_MISMATCH'],
  ['Bogotá', 'Colombia', 'Americas', 'Andean gold museum, La Candelaria murals, mountain coffee.', 'Jun–Aug', 'DATE_MISMATCH'],
  ['Quito', 'Ecuador', 'Americas', 'High-altitude colonial domes, Andean volcanoes, Galápagos hub.', 'Jun–Sep', 'DATE_MISMATCH'],
  ['Cusco', 'Peru', 'Americas', 'Inca stonework alleys, Sacred Valley rail, Machu Picchu base.', 'May–Sep', 'MISSING_HOTEL'],
  ['Buenos Aires', 'Argentina', 'Americas', 'Palermo parrillas, bookstore theaters, Recoleta boulevards.', 'Oct–Nov / Mar–Apr', 'DATE_MISMATCH'],
  ['Santiago', 'Chile', 'Americas', 'Snow-capped Andes backdrop, Maipo vineyards, coastal Valparaíso.', 'Nov–Mar', 'DATE_MISMATCH'],
  ['Rio de Janeiro', 'Brazil', 'Americas', 'Granite peaks over Ipanema surf, samba street corners.', 'May–Sep', 'DATE_MISMATCH'],
  ['Marrakech', 'Morocco', 'Middle East & Africa', 'Courtyard riads, lantern-lit souks, Atlas mountain views.', 'Mar–May / Oct–Nov', 'DATE_MISMATCH'],
  ['Cairo', 'Egypt', 'Middle East & Africa', 'Giza plateau dawn, Nile feluccas, historic bazaar lanes.', 'Oct–Apr', 'DATE_MISMATCH'],
  ['Cape Town', 'South Africa', 'Middle East & Africa', 'Table Mountain cableway, peninsula penguins, Winelands drives.', 'Nov–Mar', 'DATE_MISMATCH'],
  ['Dubai', 'UAE', 'Middle East & Africa', 'Desert dunes, spice-creek abras, futuristic skyline towers.', 'Nov–Mar', 'DATE_MISMATCH'],
  ['Amman', 'Jordan', 'Middle East & Africa', 'Limestone hills, Levantine bakeries, Petra & Wadi Rum base.', 'Mar–May / Sep–Nov', 'MISSING_HOTEL'],
  ['Zanzibar', 'Tanzania', 'Middle East & Africa', 'Stone Town carved doors, turquoise Indian Ocean reefs.', 'Jun–Oct', 'MISSING_HOTEL'],
  ['Sydney', 'Australia', 'Oceania', 'Harbor bridge ferries, Bondi-to-Coogee cliff walk, coastal dining.', 'Oct–Apr', 'DATE_MISMATCH'],
  ['Melbourne', 'Australia', 'Oceania', 'Espresso laneways, art galleries, Great Ocean Road trips.', 'Oct–Apr', 'DATE_MISMATCH'],
  ['Auckland', 'New Zealand', 'Oceania', 'Volcanic harbor cones, Waiheke wine ferries, North Island hub.', 'Dec–Mar', 'DATE_MISMATCH'],
];

const SAMPLED_DATES = [
  'Jun 1, 2027',
  'Jun 15, 2027',
  'Jun 29, 2027',
  'Jul 13, 2027',
  'Jul 27, 2027',
  'Aug 10, 2027',
] as const;

export const SUMMER_2027_110_DESTINATIONS: DestinationGridCard[] = [
  ...ALIGNED_17.map((card) => ({
    ...card,
    ...cityPhotoFields(card.id),
  })),
  ...UNALIGNED_93_SPECS.map((spec, idx): DestinationGridCard => {
    const [city, country, region, sensoryLine, bestSeason, gapCode] = spec;
    const id = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const fDate = SAMPLED_DATES[idx % SAMPLED_DATES.length] ?? 'Jun 15, 2027';
    const hDate = SAMPLED_DATES[(idx + 2) % SAMPLED_DATES.length] ?? 'Jul 13, 2027';
    const flightUsd = gapCode === 'MISSING_FLIGHT' ? null : 740 + ((idx * 47) % 620);
    const hotel5nUsd = gapCode === 'MISSING_HOTEL' ? null : 580 + ((idx * 53) % 720);
    const gapReason =
      gapCode === 'DATE_MISMATCH'
        ? `Flight sampled ${fDate} while hotel sampled ${hDate} — unaligned components are not summed.`
        : gapCode === 'MISSING_HOTEL'
          ? `Flight sampled ${fDate}, but no same-date 5n hotel quote was captured.`
          : `Hotel sampled ${hDate}, but no direct sampled flight quote was captured.`;

    return {
      id,
      city,
      country,
      region,
      sensoryLine,
      bestSeason,
      alignedHeadlineUsd: null,
      alignedDate: null,
      flightUsd,
      flightDate: flightUsd !== null ? fDate : null,
      flightSource: flightUsd !== null ? 'Flight Cache' : 'Not sampled',
      hotel5nUsd,
      hotelDate: hotel5nUsd !== null ? hDate : null,
      hotelSource: hotel5nUsd !== null ? 'Hotel Cache' : 'Not sampled',
      checkedAt: '2026-12-15',
      truthLabel: 'gap',
      gapCode,
      gapReason,
      nearbyCorridors: [],
      ...cityPhotoFields(id),
    };
  }),
];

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
