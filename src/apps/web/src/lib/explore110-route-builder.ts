import {
  buildLisbonAthensJuneGraph,
  type CityNode,
  type DatedArc,
  type SolverGraph,
  type TripSpec,
} from '@tripbuilder/solver';
import type { DestinationCityDetail, DestinationGridCard, DreamElicitationAnswers } from '@tripbuilder/ui';
import type { ParsedDreamIntent } from '@tripbuilder/workers';
import explore110DetailsRaw from './explore110-details.json';

export interface RouteGenerationMeta {
  readonly source: 'explore110_dynamic' | 'lisbon_athens_canonical';
  readonly matchedCities: readonly string[];
  readonly matchedRegions: readonly string[];
  readonly anchors: readonly {
    id: string;
    city: string;
    region: string;
    alignedHeadlineUsd: number | null;
    truthLabel: string;
  }[];
  readonly extensionCandidates: readonly string[];
  readonly alignedCitiesInGraph: number;
  readonly pricedCitiesInGraph: number;
  readonly unpricedGapsInGraph: readonly string[];
}

export interface DynamicRouteBuildResult {
  readonly graph: SolverGraph;
  readonly spec: TripSpec;
  readonly meta: RouteGenerationMeta;
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Approximate regional hub centroids so door-to-door hop friction stays realistic across all 110 cities
const REGION_COORDS: Record<DestinationGridCard['region'], readonly [number, number]> = {
  Europe: [45.5, 10.0],
  Asia: [26.0, 114.0],
  Americas: [14.0, -78.0],
  'Middle East & Africa': [22.0, 28.0],
  Oceania: [-33.0, 151.0],
};

const EXPLORE_DETAILS = explore110DetailsRaw as unknown as Record<
  string,
  DestinationCityDetail
>;

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h =
    s1 * s1 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * s2 * s2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function realOrPseudoCoord(
  card: DestinationGridCard,
  index: number,
): readonly [number, number] {
  const anchor = EXPLORE_DETAILS[card.id]?.anchor;
  if (
    anchor &&
    typeof anchor.lat === 'number' &&
    typeof anchor.lng === 'number' &&
    Number.isFinite(anchor.lat) &&
    Number.isFinite(anchor.lng)
  ) {
    return [anchor.lat, anchor.lng];
  }
  const [baseLat, baseLon] = REGION_COORDS[card.region];
  const angle = (index * 137.5 * Math.PI) / 180;
  const radius = 3.5 + (index % 5) * 1.4;
  return [
    Number((baseLat + Math.cos(angle) * radius).toFixed(3)),
    Number((baseLon + Math.sin(angle) * radius).toFixed(3)),
  ];
}

function defaultNightlyFallback(region: DestinationGridCard['region']): number {
  switch (region) {
    case 'Asia':
      return 125;
    case 'Americas':
      return 145;
    case 'Middle East & Africa':
      return 150;
    case 'Oceania':
      return 185;
    case 'Europe':
    default:
      return 175;
  }
}

function defaultFlightPpFallback(region: DestinationGridCard['region']): number {
  switch (region) {
    case 'Americas':
      return 290;
    case 'Europe':
      return 430;
    case 'Middle East & Africa':
      return 520;
    case 'Asia':
      return 560;
    case 'Oceania':
      return 640;
  }
}

const VERIFIED_SAMPLE_HOTEL_CITY_IDS = new Set(['lisbon', 'athens']);

function scoreCandidateForSelection(card: DestinationGridCard): number {
  let score = 0;
  if (card.alignedHeadlineUsd !== null) score += 2000 - Math.min(500, card.alignedHeadlineUsd / 5);
  else if (VERIFIED_SAMPLE_HOTEL_CITY_IDS.has(card.id)) score += 1600;
  else if (card.cachedHotelNightly !== null && card.cachedHotelNightly !== undefined) score += 900;
  if (card.sampledFlightPp !== null && card.sampledFlightPp !== undefined) score += 150;
  return score;
}

const VALID_REGIONS: ReadonlySet<DestinationGridCard['region']> = new Set([
  'Europe',
  'Asia',
  'Americas',
  'Middle East & Africa',
  'Oceania',
]);

function normalizeExploreRegion(raw: string | undefined): DestinationGridCard['region'] | null {
  if (!raw) return null;
  if (VALID_REGIONS.has(raw as DestinationGridCard['region'])) {
    return raw as DestinationGridCard['region'];
  }
  const n = norm(raw);
  if (!n) return null;
  if (
    /(europe|mediterranean|iberia|scandinavia|balkans|alps|uk|britain|portugal|spain|greece|italy|france|germany|switzerland|croatia|iceland|ireland|austria|czech|hungary|netherlands|belgium|poland|nordic|turkey)/i.test(
      n,
    )
  ) {
    return 'Europe';
  }
  if (/(asia|japan|korea|china|taiwan|thailand|vietnam|indonesia|bali|singapore|india|malaysia|philippines|sri lanka|nepal)/i.test(n)) {
    return 'Asia';
  }
  if (
    /(america|caribbean|mexico|canada|usa|united states|latin|patagonia|andes|colombia|peru|argentina|brazil|chile|costa rica|panama|ecuador)/i.test(
      n,
    )
  ) {
    return 'Americas';
  }
  if (/(africa|middle east|morocco|egypt|south africa|kenya|tanzania|jordan|oman|uae|dubai|namibia|mauritius)/i.test(n)) {
    return 'Middle East & Africa';
  }
  if (/(oceania|australia|new zealand|fiji|tahiti|polynesia)/i.test(n)) {
    return 'Oceania';
  }
  return null;
}

/**
 * Builds a real-data-grounded SolverGraph + TripSpec from the Explore 110 dataset
 * guided by ParsedDreamIntent (from lightweight LLM or deterministic fallback).
 */
export function buildExplore110DynamicRoute(
  parsedIntent: ParsedDreamIntent,
  answers: DreamElicitationAnswers,
  destinations: readonly DestinationGridCard[],
): DynamicRouteBuildResult {
  const effectiveNights = Math.min(
    21,
    Math.max(7, parsedIntent.nightsHint ?? answers.nights),
  );

  // 1. Match explicitly requested cities (and countries) from parsedIntent against real Explore 110 rows
  const matchedCards: DestinationGridCard[] = [];
  const seenIds = new Set<string>();
  const explicitCountryNames = new Set<string>();
  const sortedByScore = [...destinations].sort(
    (a, b) => scoreCandidateForSelection(b) - scoreCandidateForSelection(a),
  );
  const promptNorm = ` ${norm(`${parsedIntent.rawPrompt} ${parsedIntent.targetRegions.join(' ')}`)} `;
  for (const rawCity of parsedIntent.targetCities) {
    const q = norm(rawCity);
    if (!q) continue;
    const cityHit = destinations.find(
      (d) =>
        norm(d.city) === q ||
        norm(d.id) === q ||
        norm(d.city).includes(q) ||
        q.includes(norm(d.city)),
    );
    const countryHit = cityHit
      ? null
      : sortedByScore.find((d) => norm(d.country) === q && !seenIds.has(d.id));
    const hit = cityHit ?? countryHit;
    if (hit && !seenIds.has(hit.id)) {
      seenIds.add(hit.id);
      matchedCards.push(hit);
      if (countryHit) {
        explicitCountryNames.add(norm(countryHit.country));
      } else if (norm(hit.country) && promptNorm.includes(` ${norm(hit.country)} `)) {
        explicitCountryNames.add(norm(hit.country));
      }
    }
  }

  // If fewer than 4 explicit cities matched, match distinct country names mentioned in rawPrompt / targetRegions (preserving prompt order)
  if (matchedCards.length < 4) {
    const matchedCountries = new Set(matchedCards.map((c) => norm(c.country)));
    const countryHits: Array<{ pos: number; card: DestinationGridCard }> = [];
    for (const card of sortedByScore) {
      const cNorm = norm(card.country);
      if (!cNorm || matchedCountries.has(cNorm) || seenIds.has(card.id)) continue;
      const pos = promptNorm.indexOf(` ${cNorm} `);
      if (pos !== -1) {
        matchedCountries.add(cNorm);
        explicitCountryNames.add(cNorm);
        countryHits.push({ pos, card });
      }
    }
    countryHits.sort((a, b) => a.pos - b.pos);
    for (const hit of countryHits) {
      if (matchedCards.length >= 4) break;
      if (seenIds.has(hit.card.id)) continue;
      seenIds.add(hit.card.id);
      matchedCards.push(hit.card);
    }
  }

  // Canonical Lisbon-Athens check: if user asked specifically for Lisbon + Athens (or gave no city/region hints),
  // preserve the exact canonical Lisbon–Athens June graph for parity (expanding anchor maxNights only for >20-night trips).
  const isDefaultLisbonAthens =
    (matchedCards.length === 0 && parsedIntent.targetRegions.length === 0) ||
    (matchedCards.length === 2 &&
      matchedCards.some((c) => c.id === 'lisbon') &&
      matchedCards.some((c) => c.id === 'athens'));

  if (isDefaultLisbonAthens) {
    const lisbonCard = destinations.find((d) => d.id === 'lisbon');
    const athensCard = destinations.find((d) => d.id === 'athens');
    const baseGraph = buildLisbonAthensJuneGraph();
    const anchorMaxTotal = baseGraph.cities
      .filter((c) => c.id === 'lisbon' || c.id === 'athens')
      .reduce((acc, c) => acc + c.maxNights, 0);
    const expandedAnchorMax = Math.ceil(effectiveNights / 2) + 2;
    const graph: SolverGraph =
      effectiveNights > anchorMaxTotal
        ? {
            cities: baseGraph.cities.map((c) =>
              c.id === 'lisbon' || c.id === 'athens'
                ? { ...c, maxNights: Math.max(c.maxNights, expandedAnchorMax) }
                : c,
            ),
            getHotelPrice: (cityId, date) => baseGraph.getHotelPrice(cityId, date),
            getArc: (fromId, toId, date) => baseGraph.getArc(fromId, toId, date),
            getGatewayCost: (entryId, exitId, start, end) =>
              baseGraph.getGatewayCost(entryId, exitId, start, end),
            ...(baseGraph.getHotelOptionsV3
              ? {
                  getHotelOptionsV3: (cityId, ci, co) =>
                    baseGraph.getHotelOptionsV3!(cityId, ci, co),
                }
              : {}),
          }
        : baseGraph;
    const spec: TripSpec = {
      totalNights: effectiveNights,
      startDate: answers.startDate,
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      establishedRoutes: [
        ['lisbon', 'porto', 'athens'],
        ['lisbon', 'madrid', 'athens'],
        ['lisbon', 'athens', 'santorini'],
      ],
    };
    return {
      graph,
      spec,
      meta: {
        source: 'lisbon_athens_canonical',
        matchedCities: matchedCards.map((c) => c.city),
        matchedRegions: parsedIntent.targetRegions,
        anchors: [
          {
            id: 'lisbon',
            city: 'Lisbon',
            region: 'Europe',
            alignedHeadlineUsd: lisbonCard?.alignedHeadlineUsd ?? null,
            truthLabel: lisbonCard?.truthLabel ?? 'cached',
          },
          {
            id: 'athens',
            city: 'Athens',
            region: 'Europe',
            alignedHeadlineUsd: athensCard?.alignedHeadlineUsd ?? null,
            truthLabel: athensCard?.truthLabel ?? 'gap',
          },
        ],
        extensionCandidates: ['Porto', 'Madrid', 'Santorini'],
        alignedCitiesInGraph: [lisbonCard, athensCard].filter((c) => c?.alignedHeadlineUsd !== null).length,
        pricedCitiesInGraph: 2,
        unpricedGapsInGraph: [lisbonCard, athensCard]
          .filter((c) => c && c.alignedHeadlineUsd === null)
          .map((c) => c!.city),
      },
    };
  }

  // 2. Select 2 anchor cities: matched cities first, then best real Explore 110 cities in target region
  const primaryRegion: DestinationGridCard['region'] =
    matchedCards[0]?.region ??
    parsedIntent.targetRegions
      .map((r) => normalizeExploreRegion(r))
      .find((r): r is DestinationGridCard['region'] => r !== null) ??
    'Europe';

  const regionalPool = destinations
    .filter((d) => d.region === primaryRegion && !seenIds.has(d.id))
    .sort((a, b) => scoreCandidateForSelection(b) - scoreCandidateForSelection(a));

  const maxExplicitAnchors = effectiveNights >= 12 ? 4 : effectiveNights >= 9 ? 3 : 2;
  const anchors: DestinationGridCard[] = [...matchedCards.slice(0, maxExplicitAnchors)];
  while (anchors.length < 2 && regionalPool.length > 0) {
    // Prefer additional cities inside an explicitly requested country before falling back to other regional countries
    const sameCountryIdx =
      explicitCountryNames.size > 0
        ? regionalPool.findIndex((d) => explicitCountryNames.has(norm(d.country)))
        : -1;
    const next =
      sameCountryIdx >= 0
        ? regionalPool.splice(sameCountryIdx, 1)[0]!
        : regionalPool.shift()!;
    seenIds.add(next.id);
    anchors.push(next);
  }
  // Global fallback guarantees >=2 anchors even if a region filter ever has fewer than 2 rows
  if (anchors.length < 2) {
    for (const fallback of sortedByScore) {
      if (anchors.length >= 2) break;
      if (seenIds.has(fallback.id)) continue;
      seenIds.add(fallback.id);
      anchors.push(fallback);
    }
  }

  // Sort extension candidates by score minus geographic distance penalty from anchor centroid
  const anchorCoords = anchors.map((a, idx) => realOrPseudoCoord(a, idx));
  const centroidLat =
    anchorCoords.reduce((acc, c) => acc + c[0], 0) / Math.max(1, anchorCoords.length);
  const centroidLon =
    anchorCoords.reduce((acc, c) => acc + c[1], 0) / Math.max(1, anchorCoords.length);

  const proximitySortedPool = [...regionalPool].sort((a, b) => {
    const [aLat, aLon] = realOrPseudoCoord(a, 10);
    const [bLat, bLon] = realOrPseudoCoord(b, 11);
    const distA = haversineKm(centroidLat, centroidLon, aLat, aLon);
    const distB = haversineKm(centroidLat, centroidLon, bLat, bLon);
    const scoreA = scoreCandidateForSelection(a) - Math.max(0, distA - 450) * 0.45;
    const scoreB = scoreCandidateForSelection(b) - Math.max(0, distB - 450) * 0.45;
    return scoreB - scoreA;
  });

  // 3. Pick up to 4 extension candidates near the selected anchors
  const extraRequested = matchedCards.slice(anchors.length, anchors.length + 3);
  const nearbyExtensions = proximitySortedPool
    .filter((c) => {
      const [cLat, cLon] = realOrPseudoCoord(c, 20);
      return haversineKm(centroidLat, centroidLon, cLat, cLon) <= 1800;
    });
  const extensionPool =
    nearbyExtensions.length >= 2 ? nearbyExtensions : proximitySortedPool;
  const extensions: DestinationGridCard[] = [
    ...extraRequested,
    ...extensionPool.slice(0, Math.max(0, 4 - extraRequested.length)),
  ];

  const graphCards: DestinationGridCard[] = [...anchors, ...extensions];
  const cardById = new Map(graphCards.map((c) => [c.id, c]));

  const anchorCount = anchors.length;
  const multiAnchorMin = Math.max(1, Math.min(3, Math.floor(effectiveNights / Math.max(1, anchorCount))));
  const minAnchorForIndex = (idx: number): number => {
    if (anchorCount <= 2) {
      return idx === 0
        ? Math.min(4, Math.max(2, Math.floor(effectiveNights * 0.35)))
        : Math.min(3, Math.max(2, Math.floor(effectiveNights * 0.25)));
    }
    return multiAnchorMin;
  };
  // Guarantee sum(anchor.maxNights) >= effectiveNights so anchors-only baseline & marginals are always feasible (e.g. 21 nights)
  const minRequiredAnchorMax = Math.ceil(effectiveNights / Math.max(1, anchorCount)) + 2;
  const anchorMaxNights = Math.max(Math.min(10, effectiveNights - 2), minRequiredAnchorMax);
  const extMaxNights = Math.min(6, Math.max(2, Math.floor(effectiveNights / 3)));

  const cities: CityNode[] = graphCards.map((card, idx) => {
    const isAnchor = idx < anchors.length;
    const [lat, lon] = realOrPseudoCoord(card, idx);
    const nightly =
      typeof card.cachedHotelNightly === 'number' && card.cachedHotelNightly > 0
        ? card.cachedHotelNightly
        : defaultNightlyFallback(card.region);
    // Higher quality prior for explicitly requested anchors & aligned cities
    const qualityA = isAnchor ? 9.1 - idx * 0.15 : card.alignedHeadlineUsd !== null ? 8.5 : 8.2;

    return {
      id: card.id,
      name: card.city,
      country: card.country,
      lat,
      lon,
      qualityA,
      tau: isAnchor ? 3.8 : 2.6,
      isAnchor,
      minNights: isAnchor ? minAnchorForIndex(idx) : 2,
      maxNights: isAnchor ? anchorMaxNights : extMaxNights,
      defaultHotelUsdPerNight: Math.round(nightly),
      truthStatus: card.alignedHeadlineUsd !== null ? 'cached' : 'estimate',
      source: card.hotelSource || 'Explore 110 snapshot',
    };
  });

  const graph: SolverGraph = {
    cities,
    getHotelPrice(cityId: string, date: string): number | undefined {
      const card = cardById.get(cityId);
      if (!card) return undefined;
      const base =
        typeof card.cachedHotelNightly === 'number' && card.cachedHotelNightly > 0
          ? card.cachedHotelNightly
          : defaultNightlyFallback(card.region);
      // Slight deterministic weekend factor (Fri/Sat +8%) for realistic date-window sensitivity
      const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay();
      const mult = dayOfWeek === 5 || dayOfWeek === 6 ? 1.08 : 1.0;
      return Math.round(base * mult);
    },
    getArc(fromId: string, toId: string, date: string): DatedArc | undefined {
      if (fromId === toId) return undefined;
      const fromCard = cardById.get(fromId);
      const toCard = cardById.get(toId);
      if (!fromCard || !toCard) return undefined;
      const sameCountry = fromCard.country === toCard.country;
      const sameRegion = fromCard.region === toCard.region;
      const mode: 'ground' | 'flight' = sameCountry ? 'ground' : 'flight';
      const baseFare = sameCountry ? 85 : sameRegion ? 195 : 420;
      const durationHours = sameCountry ? 3.2 : sameRegion ? 4.8 : 9.5;
      return {
        fromId,
        toId,
        date,
        priceUsd: baseFare * Math.max(1, answers.travelers) / 2,
        durationHours,
        mode,
        truthStatus: 'estimate',
      };
    },
    getGatewayCost(entryCityId: string, exitCityId: string): number | undefined {
      const entry = cardById.get(entryCityId);
      const exit = cardById.get(exitCityId);
      if (!entry || !exit) return undefined;
      const fEntry =
        typeof entry.sampledFlightPp === 'number' && entry.sampledFlightPp > 0
          ? entry.sampledFlightPp
          : defaultFlightPpFallback(entry.region);
      const fExit =
        typeof exit.sampledFlightPp === 'number' && exit.sampledFlightPp > 0
          ? exit.sampledFlightPp
          : defaultFlightPpFallback(exit.region);
      // Open-jaw roundtrip for travelers (2 * avg flight pp scaled by travelers)
      const perTravelerRt = (fEntry + fExit) / 2;
      return Math.round(perTravelerRt * Math.max(1, answers.travelers));
    },
  };

  const anchorIds = anchors.map((a) => a.id);
  const anchorMinNights: Record<string, number> = {};
  anchors.forEach((a, i) => {
    anchorMinNights[a.id] = minAnchorForIndex(i);
  });

  const establishedRoutes: string[][] = extensions.slice(0, 3).map((ext) => [
    ...anchorIds.slice(0, -1),
    ext.id,
    ...(anchorIds.length > 0 ? [anchorIds[anchorIds.length - 1]!] : []),
  ]);

  // When the user names 2+ exact cities or asks for a single country with 2+ in-country anchors (for <=17 nights),
  // keep the primary itinerary focused on those anchors while leaving alternatives in Extension Scout.
  const wantsExtraStops =
    /\b(extra stop|add\b|more cities|three cities|3 cities|open to (?:two or )?three|or more|side[- ]?trip|extension)\b/i.test(
      parsedIntent.rawPrompt,
    );
  const singleCountryFocused =
    explicitCountryNames.size === 1 &&
    matchedCards.length >= 1 &&
    anchors.length >= 2 &&
    anchors.every((a) => explicitCountryNames.has(norm(a.country)));
  const maxExtensions =
    (matchedCards.length >= 2 || singleCountryFocused) &&
    !wantsExtraStops &&
    effectiveNights < 18
      ? 0
      : 1;

  const spec: TripSpec = {
    totalNights: effectiveNights,
    startDate: answers.startDate,
    anchorIds,
    maxExtensions,
    anchorMinNights,
    establishedRoutes,
  };

  const alignedCitiesInGraph = graphCards.filter((c) => c.alignedHeadlineUsd !== null).length;
  const pricedCitiesInGraph = graphCards.filter(
    (c) => c.alignedHeadlineUsd !== null || c.cachedHotelNightly !== null || c.sampledFlightPp !== null,
  ).length;
  const unpricedGapsInGraph = graphCards
    .filter((c) => c.alignedHeadlineUsd === null)
    .map((c) => c.city);

  return {
    graph,
    spec,
    meta: {
      source: 'explore110_dynamic',
      matchedCities: matchedCards.map((c) => c.city),
      matchedRegions: parsedIntent.targetRegions,
      anchors: anchors.map((a) => ({
        id: a.id,
        city: a.city,
        region: a.region,
        alignedHeadlineUsd: a.alignedHeadlineUsd,
        truthLabel: a.truthLabel,
      })),
      extensionCandidates: extensions.map((e) => e.city),
      alignedCitiesInGraph,
      pricedCitiesInGraph,
      unpricedGapsInGraph,
    },
  };
}
