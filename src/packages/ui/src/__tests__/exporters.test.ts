import test from 'node:test';
import assert from 'node:assert/strict';
import type { DestinationGridCard, RobbieTripModel } from '../types.js';
import {
  applyPresetSelection,
  computeTripTotals,
  createDefaultSelection,
  escapeCsvCell,
  exportPlanCsv,
} from '../exporters/csv-export.js';
import { exportPlainSummary } from '../exporters/summary-export.js';
import {
  decodePlanCode,
  encodePlanCode,
  isNonWikipediaBookingUrl,
  isYoutubeOnlyUrl,
} from '../exporters/plan-code.js';
import { computeDisplayedDestinationTotal } from '../components/DestinationsGridView.js';
import {
  isLocalOfflinePhoto,
  renderOfflineGridHtml,
  renderOfflineRobbieHtml,
} from '../exporters/static-html.js';
import { mapElicitationToUtilityParams } from '../components/DreamFlowWizard.js';

function makeSampleTrip(): RobbieTripModel {
  return {
    id: 'lisbon-athens-test',
    title: 'Lisbon & Athens Summer Sample',
    subtitle: '8 nights across two European capitals with verified stay quotes.',
    travelers: 2,
    routePills: [
      { stop: 'Lisbon', nightsLabel: '4 nights' },
      { stop: 'Athens', nightsLabel: '4 nights' },
    ],
    freshnessLabel: 'Indicative hotel & excursion snapshot; fares move',
    checkedAt: '2026-12-15',
    claimDisclaimer:
      'Cheapest found on named sources at check time; manual portals contingent; checkout not verified.',
    defaultPreset: 'value',
    stops: [
      {
        id: 'lisbon',
        city: 'Lisbon',
        country: 'Portugal',
        datesLabel: 'Jun 3–7, 2027',
        nights: 4,
        defaultHotelByPreset: {
          value: 'lis-val',
          mid: 'lis-mid',
          luxury: 'lis-lux',
        },
        paymentNote: 'Generic 2+2 split option available for eligible 2-night hotel credits.',
        hotels: [
          {
            id: 'lis-val',
            name: 'AlmaLusa Baixa',
            neighborhood: 'Baixa',
            tier: 'value',
            nights: 4,
            grossUsd: 920,
            creditUsd: 200,
            creditLabel: 'Annual hotel credit',
            splitEligible: true,
            splitGrossUsd: 940,
            splitCreditUsd: 400,
            splitLabel: '2+2 split stay',
            perks: ['Breakfast included'],
            cancellation: 'Free cancel until May 28',
            provenance: {
              source: 'Direct Hotel Site',
              checkedAt: '2026-12-15',
              truthLabel: 'live',
            },
          },
          {
            id: 'lis-mid',
            name: 'Bairro Alto Hotel',
            neighborhood: 'Chiado',
            tier: 'mid',
            nights: 4,
            grossUsd: 1380,
            creditUsd: 250,
            contingentCredit: true,
            contingentNote: 'Verify portal offer tile before booking',
            perks: ['Late checkout', 'Welcome drink'],
            cancellation: 'Free cancel until May 30',
            provenance: {
              source: 'Hotel Collection Cache',
              checkedAt: '2026-12-15',
              truthLabel: 'cached',
            },
          },
          {
            id: 'lis-lux',
            name: 'Four Seasons Ritz (Modeled Placeholder)',
            neighborhood: 'Marquês de Pombal',
            tier: 'luxury',
            nights: 4,
            grossUsd: 2900,
            creditUsd: 250,
            perks: ['Spa access'],
            cancellation: '7-day cancel',
            provenance: {
              source: 'Prior Model',
              checkedAt: '2026-12-15',
              truthLabel: 'estimate',
              note: 'Modeled rate — must be quarantined out of totals',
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
          value: 'ath-val',
          mid: 'ath-val',
          luxury: 'ath-val',
        },
        paymentNote: 'Direct refundable rate.',
        hotels: [
          {
            id: 'ath-val',
            name: 'Ergon House Athens',
            neighborhood: 'Syntagma / Plaka',
            tier: 'value',
            nights: 4,
            grossUsd: 880,
            creditUsd: 0,
            perks: ['Market courtyard'],
            cancellation: 'Free cancel until Jun 1',
            provenance: {
              source: 'Direct Hotel Site',
              checkedAt: '2026-12-15',
              truthLabel: 'live',
            },
          },
        ],
      },
    ],
    shapes: [
      {
        id: 'base',
        mode: 'baseline',
        title: 'Balanced 4n + 4n',
        summary: '4 nights Lisbon, 4 nights Athens',
        giveUp: 'Skips Porto and Greek islands',
        deltaUsd: 0,
        unpricedNights: 0,
        truthLabel: 'live',
        sourceNote: 'All 8 nights priced',
      },
      {
        id: 'slow',
        mode: 'slow_deep',
        title: 'Slow & Deep (+2 unpriced nights)',
        summary: 'Add 2 unpriced nights in Nafplio',
        giveUp: 'Longer trip and unpriced Peloponnese stay',
        deltaUsd: null,
        unpricedNights: 2,
        truthLabel: 'gap',
        sourceNote: 'Nafplio dates not yet live-quoted',
      },
    ],
    paymentRouting: [
      {
        stopId: 'lisbon',
        stopLabel: 'Lisbon (4n)',
        strategy: 'Apply generic 2+ night hotel credit',
        creditUsd: 200,
        contingent: false,
      },
    ],
    eraserOption: {
      label: 'Generic Travel Purchase Eraser',
      description: 'Apply flexible points at 1c toward remaining verified cash',
      maxOffsetUsd: 300,
      contingent: true,
      note: 'User-entered generic offset; verify redemption eligibility',
    },
    excursions: [
      {
        id: 'exc-sintra',
        stopId: 'lisbon',
        city: 'Lisbon',
        title: 'Sintra Pena & Quinta da Regaleira Small Group',
        summary: 'Early access before tour buses',
        category: 'anchor',
        defaultEnabled: true,
        priceUsd: 190,
        perGroupNote: 'for 2 travelers',
        durationLabel: '7h',
        localPhotoPath: 'https://example.com/remote-should-be-blocked.jpg',
        source: 'GetYourGuide',
        sourceUrl: 'https://www.getyourguide.com/lisbon-l42/sintra-exact-123/',
        checkedAt: '2026-12-15',
        truthLabel: 'live',
      },
      {
        id: 'exc-est',
        stopId: 'athens',
        city: 'Athens',
        title: 'Private Sunset Sail (Rough Estimate)',
        summary: 'Modeled placeholder price',
        category: 'luxury_addon',
        defaultEnabled: false,
        priceUsd: 650,
        perGroupNote: 'for 2 travelers',
        durationLabel: '5h',
        source: 'Unverified charter estimate',
        sourceUrl: 'https://example.org/charter',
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
        fareUsd: 340,
        truthLabel: 'live',
        source: 'Aegean Direct Cache',
        checkedAt: '2026-12-15',
        leads: ['Aegean A3 721 nonstop'],
      },
    ],
    extensions: [
      {
        id: 'ext-porto',
        title: 'Add 2n Porto via Alfa Pendular Rail',
        kind: 'within_trip_swap',
        transitLabel: '2h 50m rail from Lisbon',
        giveUp: 'Cuts Lisbon from 4n to 2n or extends trip',
        estimatedDeltaNote: 'Modeled ~$260 hotels + rail (excluded)',
        truthLabel: 'gap',
        gapReason: 'June 2027 CP rail fares not yet released',
      },
    ],
    gaps: [
      {
        id: 'gap-intl',
        code: 'PORTAL_MANUAL_VERIFY',
        title: 'Long-haul transatlantic positioning fare',
        detail: 'Requires manual issuer portal check for open-jaw pricing.',
        affectedItem: 'Home -> LIS / ATH -> Home',
        actionHint: 'Paste exact portal quote before finalizing',
      },
    ],
  };
}

test('computeTripTotals strictly quarantines estimate and gap prices', () => {
  const trip = makeSampleTrip();
  const baseSel = createDefaultSelection(trip);
  const baseTotals = computeTripTotals(trip, baseSel);

  // Value baseline: Lisbon 920 (-200) + Athens 880 + Hop 340 + Excursion 190 = Gross 2330, Credits 200, Net 2130
  assert.equal(baseTotals.verifiedGrossUsd, 2330);
  assert.equal(baseTotals.verifiedCreditsUsd, 200);
  assert.equal(baseTotals.verifiedNetUsd, 2130);
  assert.equal(baseTotals.isPartialTotal, false);

  // Switch Lisbon to 'estimate' luxury hotel AND enable 'estimate' excursion: neither may enter totals!
  const estSel = {
    ...applyPresetSelection(trip, 'luxury', baseSel),
    enabledExcursionIds: ['exc-sintra', 'exc-est'],
  };
  const estTotals = computeTripTotals(trip, estSel);

  // Only Athens 880 + Hop 340 + Sintra 190 = 1410 (2900 luxury estimate and 650 excursion estimate strictly excluded!)
  assert.equal(estTotals.verifiedGrossUsd, 1410);
  assert.equal(estTotals.verifiedNetUsd, 1410);
  assert.equal(estTotals.isPartialTotal, true);
  assert.match(estTotals.totalLabel, /Partial total/i);
  assert.equal(estTotals.quarantinedItems.length, 2);
});

test('partial-total relabeling triggers on unpriced shape nights and 2+2 split + eraser cap work cleanly', () => {
  const trip = makeSampleTrip();
  const sel = createDefaultSelection(trip);

  // Enable 2+2 split in Lisbon (gross 940, credit 400) + eraser (300) + unpriced shape
  const modified = {
    ...sel,
    splitByStop: { ...sel.splitByStop, lisbon: true },
    eraserEnabled: true,
    selectedShapeId: 'slow',
  };
  const totals = computeTripTotals(trip, modified);

  // Gross: 940 + 880 + 340 + 190 = 2350; Credits: 400 (split) + 300 (eraser) = 700; Net = 1650
  assert.equal(totals.verifiedGrossUsd, 2350);
  assert.equal(totals.verifiedCreditsUsd, 700);
  assert.equal(totals.verifiedNetUsd, 1650);
  assert.equal(totals.isPartialTotal, true);
  assert.match(totals.totalLabel, /Partial total/i);
});

test('escapeCsvCell neutralizes spreadsheet formula injection and preserves RFC-4180 quoting', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(escapeCsvCell('-2+3'), "'-2+3");
  assert.equal(escapeCsvCell('@HYPERLINK("http://x")'), `"'@HYPERLINK(""http://x"")"`);
  assert.equal(escapeCsvCell('  =1+1'), "'  =1+1");
  assert.equal(escapeCsvCell('Lisbon, "Portugal"'), '"Lisbon, ""Portugal"""');
  assert.equal(escapeCsvCell(1250), '1250');
  assert.equal(escapeCsvCell(null), '');
});

test('exportPlanCsv outputs exact columns, excursion provenance, empty gap price cells, and matches computeTripTotals', () => {
  const trip = makeSampleTrip();
  // Inject a formula-shaped hotel name to verify CSV injection defense end-to-end
  trip.stops[1]!.hotels[0]!.name = '=HYPERLINK("https://evil.test","Athens")';
  const sel = createDefaultSelection(trip);
  const csv = exportPlanCsv(trip, sel);
  const lines = csv.trim().split('\r\n');

  assert.equal(lines[0], 'Stop,Dates,Hotel,Gross USD,Credits,Note');
  // Formula-injected hotel name must be prefixed with '
  assert.ok(lines.some((l) => l.includes("'=HYPERLINK")));
  // Enabled excursion must include source + URL + checked date
  assert.ok(
    lines.some(
      (l) =>
        l.includes('Sintra Pena') &&
        l.includes('GetYourGuide') &&
        l.includes('https://www.getyourguide.com/lisbon-l42/sintra-exact-123/') &&
        l.includes('2026-12-15')
    )
  );
  // Explicit Gap row must have empty Gross USD and Credits cells (,,)
  assert.ok(
    lines.some(
      (l) =>
        l.startsWith('Gap,PORTAL_MANUAL_VERIFY,') &&
        l.includes(',,,')
    )
  );
  // Final total row parity with computeTripTotals & exportPlainSummary
  const totals = computeTripTotals(trip, sel);
  const summary = exportPlainSummary(trip, sel);
  assert.ok(lines[lines.length - 1]!.includes(`Net USD: ${totals.verifiedNetUsd}`));
  assert.ok(summary.includes(`Verified Net Total: $2,130`));
});

test('renderOfflineRobbieHtml and renderOfflineGridHtml pass offline, XSS, and privacy audits', () => {
  const trip = makeSampleTrip();
  trip.title = 'Lisbon <script>alert("xss")</script> & Athens';
  const html = renderOfflineRobbieHtml(trip);

  // Remote image URL on excursion must be blocked and replaced with clean text card
  assert.equal(isLocalOfflinePhoto('https://example.com/photo.jpg'), false);
  assert.equal(isLocalOfflinePhoto('./assets/lisbon.jpg'), true);
  assert.equal(/<img[^>]+src=["']https?:\/\//i.test(html), false);
  assert.equal(/<script[^>]+src=["']https?:\/\//i.test(html), false);
  assert.equal(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:\/\//i.test(html), false);

  // XSS title escaped in HTML & JSON script payload
  assert.equal(html.includes('<script>alert("xss")</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));

  // Zero forbidden strings
  const lower = html.toLowerCase();
  for (const forbidden of [
    'dev-verify-panel',
    'credit card balance',
    'bank balance',
    'api_key',
    'ai-generated image',
    'least money',
  ]) {
    assert.equal(lower.includes(forbidden), false, `Found forbidden term: ${forbidden}`);
  }

  // Grid offline HTML audit
  const cards: DestinationGridCard[] = [
    {
      id: 'medellin',
      city: 'Medellín',
      country: 'Colombia',
      region: 'Americas',
      sensoryLine: 'Spring-like mountain valley, cable cars, coffee fincas.',
      bestSeason: 'Jun–Aug',
      alignedHeadlineUsd: 1107,
      alignedDate: 'Aug 10, 2027',
      flightUsd: 547,
      flightDate: 'Aug 10, 2027',
      flightSource: 'Flight Cache',
      hotel5nUsd: 560,
      hotelDate: 'Aug 10, 2027',
      hotelSource: 'Hotel Cache',
      checkedAt: '2026-12-15',
      truthLabel: 'cached',
      nearbyCorridors: ['Cartagena', 'Bogotá'],
    },
    {
      id: 'tokyo',
      city: 'Tokyo',
      country: 'Japan',
      region: 'Asia',
      sensoryLine: 'Lantern alleys, Michelin counters, quiet shrines.',
      bestSeason: 'Apr–May / Oct–Nov',
      alignedHeadlineUsd: null,
      alignedDate: null,
      flightUsd: 1180,
      flightDate: 'Jun 15, 2027',
      flightSource: 'Flight Cache',
      hotel5nUsd: 920,
      hotelDate: 'Jul 13, 2027',
      hotelSource: 'Hotel Cache',
      checkedAt: '2026-12-15',
      truthLabel: 'gap',
      gapCode: 'DATE_MISMATCH',
      gapReason: 'Flight sampled Jun 15 while hotel sampled Jul 13 — unaligned components not summed.',
      nearbyCorridors: ['Kyoto', 'Kanazawa'],
    },
  ];

  const gridHtml = renderOfflineGridHtml(cards);
  assert.equal(/<img[^>]+src=["']https?:\/\//i.test(gridHtml), false);
  assert.equal(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:\/\//i.test(gridHtml), false);
  assert.ok(gridHtml.includes('1/2'));
  assert.ok(gridHtml.includes('DATE_MISMATCH'));
  assert.ok(gridHtml.includes('hotel-nightly extrapolation'));
});

test('plan-code round-trip is lossless, social links are YouTube-only, booking links reject Wikipedia, and night formula is exact', () => {
  const trip = makeSampleTrip();
  const sel = {
    ...createDefaultSelection(trip),
    eraserEnabled: true,
    splitByStop: { lisbon: true, athens: false },
  };
  const code = encodePlanCode('robbie', sel);
  assert.ok(code.startsWith('TBP1.'));
  const decoded = decodePlanCode<typeof sel>(code, 'robbie');
  assert.ok(decoded !== null);
  assert.deepEqual(decoded!.payload, sel);
  assert.equal(decodePlanCode(code, 'dream'), null);
  assert.equal(decodePlanCode('BAD.123', 'robbie'), null);

  // YouTube-only social feel links
  assert.equal(isYoutubeOnlyUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isYoutubeOnlyUrl('https://youtu.be/abc123'), true);
  assert.equal(isYoutubeOnlyUrl('https://www.instagram.com/p/123'), false);
  assert.equal(isYoutubeOnlyUrl('https://www.tiktok.com/@travel/video/1'), false);

  // Booking links never Wikipedia photo pages
  assert.equal(isNonWikipediaBookingUrl('https://www.getyourguide.com/lisbon-l42/'), true);
  assert.equal(isNonWikipediaBookingUrl('https://en.wikipedia.org/wiki/File:Lisbon.jpg'), false);
  assert.equal(isNonWikipediaBookingUrl('https://commons.wikimedia.org/wiki/File:Athens.jpg'), false);

  // Local cached photos permitted; remote, data:, javascript:, and path-traversal rejected
  assert.equal(isLocalOfflinePhoto('/images/cache/cities/lisbon.jpg'), true);
  assert.equal(isLocalOfflinePhoto('./assets/lisbon.jpg'), true);
  assert.equal(isLocalOfflinePhoto('/images/cache/../secret.jpg'), false);
  assert.equal(isLocalOfflinePhoto('https://example.com/lisbon.jpg'), false);
  assert.equal(isLocalOfflinePhoto('data:image/svg+xml,<svg/>'), false);

  // Exact 110 Destinations night formula: 2 * sampled_flight_pp + nights * cached_hotel_nightly
  const card: DestinationGridCard = {
    id: 'medellin',
    city: 'Medellín',
    country: 'Colombia',
    region: 'Americas',
    sensoryLine: 'Mountain valley.',
    bestSeason: 'Jun–Aug',
    alignedHeadlineUsd: 1107,
    alignedDate: 'Aug 10, 2027',
    sampledFlightPp: 273.5,
    cachedHotelNightly: 112,
    flightUsd: 547,
    flightDate: 'Aug 10, 2027',
    flightSource: 'Flight Cache',
    hotel5nUsd: 560,
    hotelDate: 'Aug 10, 2027',
    hotelSource: 'Hotel Cache',
    checkedAt: '2026-12-15',
    truthLabel: 'cached',
    nearbyCorridors: [],
  };
  assert.equal(computeDisplayedDestinationTotal(card, 5), 1107);
  // 2 * 273.5 + 7 * 112 = 547 + 784 = 1331
  assert.equal(computeDisplayedDestinationTotal(card, 7), 1331);
  // 2 * 273.5 + 10 * 112 = 547 + 1120 = 1667
  assert.equal(computeDisplayedDestinationTotal(card, 10), 1667);
  // 2 * 273.5 + 14 * 112 = 547 + 1568 = 2115
  assert.equal(computeDisplayedDestinationTotal(card, 14), 2115);
});

test('mapElicitationToUtilityParams maps plain-English tradeoffs without Advanced Mode', () => {
  const params = mapElicitationToUtilityParams({
    dreamPrompt: 'London and Paris food & museums',
    startDate: '2027-06-03',
    endDate: '2027-06-13',
    nights: 10,
    travelers: 2,
    checkedBags: 1,
    timeValuePerHourUsd: 34,
    paceDepth: 'slow_deep',
    comfortBudget: 'luxury',
    transitTolerance: 'low_friction',
    experienceFocus: 'food_culture',
    dateFlexibility: 'plus_minus_3d',
    rewards: [],
  });
  assert.deepEqual(params, { lambda: 145, mu: 0.28, B: 120 });
});
