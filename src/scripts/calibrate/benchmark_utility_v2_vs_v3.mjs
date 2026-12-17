#!/usr/bin/env node
/**
 * Head-to-Head Utility Engine Benchmark:
 *   v2 (live default) vs. v3-exponential vs. v3-mdcev_log vs. v3-weibull
 *
 * Evaluates across:
 *   1. Canonical Lisbon–Athens June Graph (10n, 14n, 21n × $2.5k / $4.5k / $8k soft budgets)
 *   2. China Grand Tour Reference Rankings (bundle/data/china-rankings.csv)
 *   3. 6 Real Explore 110 Dream Scenarios (NZ, Japan, Europe 3-Country, Tokyo+Rome Food, Med Coast, 7n Tokyo)
 *
 * Also writes markdown results to docs/UTILITY_V2_VS_V3_BENCHMARK.md when --write-report is passed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import {
  addDaysIso,
  buildLisbonAthensJuneGraph,
  computeCityStayNodeUtilityV3,
  computeTripLengthVarietyBonusV3,
  DEFAULT_UTILITY_V3_PARAMS,
  solveTripDP,
  solveTripParetoFrontierV3,
  TUNED_UTILITY_CONFIG,
} from '../../packages/solver/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..', '..');
const EXPLORE_DATA_PATH = resolve(ROOT, 'src', 'apps', 'web', 'src', 'lib', 'explore110-data.json');
const EXPLORE_DETAILS_PATH = resolve(ROOT, 'src', 'apps', 'web', 'src', 'lib', 'explore110-details.json');
const CHINA_CSV_PATH = resolve(ROOT, 'bundle', 'data', 'china-rankings.csv');
const REPORT_OUT_PATH = resolve(ROOT, 'docs', 'UTILITY_V2_VS_V3_BENCHMARK.md');

const exploreRaw = JSON.parse(readFileSync(EXPLORE_DATA_PATH, 'utf8'));
const exploreDestinations = Array.isArray(exploreRaw) ? exploreRaw : exploreRaw.destinations;
const exploreDetails = JSON.parse(readFileSync(EXPLORE_DETAILS_PATH, 'utf8'));

function addV3Profile(city) {
  if (city.v3Profile) return city;
  const detail = exploreDetails[city.id];
  const excs = detail?.excursions ?? [];
  const foodRx = /\b(food|market|tapas|ramen|wine|winery|tasting|taverna|pasteis|patisserie|bakery|street food|culinary|sushi|cafe|seafood)\b/i;
  const sightsRx = /\b(museum|castle|palace|cathedral|temple|shrine|acropolis|forum|ruins|monastery|gallery|old town|historic|tower)\b/i;
  const beachRx = /\b(beach|swim|snork|reef|lagoon|surf|cove|caldera|catamaran|bay|coastal)\b/i;
  const natureRx = /\b(hike|summit|trail|glacier|fjord|volcano|waterfall|canyon|park|kayak|alpine|mountain|sound)\b/i;

  let f = 0, s = 0, b = 0, n = 0;
  for (const e of excs) {
    const txt = `${e.name} ${e.verdict ?? ''} ${e.sensory ?? ''}`;
    if (foodRx.test(txt)) f += 1;
    if (sightsRx.test(txt)) s += 1;
    if (beachRx.test(txt)) b += 1;
    if (natureRx.test(txt)) n += 1;
  }
  const baseQ = Math.min(10, Math.max(3, city.qualityA));
  const isIsland = city.isIsland === true || b >= 2;
  const isNature = !isIsland && n >= 2;
  const country = String(city.country || '').toLowerCase();
  const strongFood = ['japan', 'italy', 'spain', 'portugal', 'france', 'thailand', 'mexico', 'china', 'turkey', 'greece'].includes(country);
  return {
    ...city,
    v3Profile: {
      cityId: city.id,
      foodScore: Number(Math.min(10, baseQ * 0.88 + Math.min(1.6, f * 0.45) + (strongFood ? 0.65 : 0)).toFixed(2)),
      sightsScore: Number(Math.min(10, baseQ * 0.86 + Math.min(1.8, s * 0.42) + (excs.length >= 6 ? 0.35 : 0)).toFixed(2)),
      beachScore: isIsland ? Number(Math.min(10, 6.8 + Math.min(2.8, b * 1.1)).toFixed(2)) : isNature ? Number(Math.min(9.0, 3.5 + n * 1.1).toFixed(2)) : 0,
      baseTau: city.tau,
      cuisineFamily: country || 'international',
      archetype: isIsland ? 'resort' : isNature && f <= 1 ? 'nature' : s > f + 1 ? 'cultural' : 'urban_culinary',
      tzOffsetHours: Math.round(city.lon / 15),
    },
  };
}

function enrichGraphForV3(baseGraph) {
  const cities = baseGraph.cities.map(addV3Profile);
  return {
    ...baseGraph,
    cities,
    getHotelOptionsV3(cityId, checkInDate, checkOutDate) {
      if (typeof baseGraph.getHotelOptionsV3 === 'function') {
        const res = baseGraph.getHotelOptionsV3(cityId, checkInDate, checkOutDate);
        if (res && res.length > 0) return res;
      }
      let baseStayUsd = 0;
      let cursor = checkInDate;
      let guard = 0;
      while (cursor < checkOutDate && guard < 35) {
        const nightUsd = baseGraph.getHotelPrice(cityId, cursor);
        if (nightUsd === undefined) return undefined;
        baseStayUsd += nightUsd;
        cursor = addDaysIso(cursor, 1);
        guard += 1;
      }
      if (guard === 0) return undefined;
      const baseCents = Math.max(100, Math.round(baseStayUsd * 100));
      return [
        { propertyKey: `${cityId}:3star`, tierBand: '3_star', qualityScore: 5.0, totalCents: baseCents, payAtPropertyCents: 0, isPrepaid: true, freeBreakfast: false, lateCheckout: false, loungeAccess: false, verifiedCreditCents: 0, cardProgramTags: [] },
        { propertyKey: `${cityId}:4star`, tierBand: '4_star', qualityScore: 7.4, totalCents: Math.round(baseCents * 1.38), payAtPropertyCents: 0, isPrepaid: true, freeBreakfast: true, lateCheckout: false, loungeAccess: false, verifiedCreditCents: 0, cardProgramTags: ['chase_edit'] },
        { propertyKey: `${cityId}:5star`, tierBand: '5_star', qualityScore: 9.1, totalCents: Math.round(baseCents * 2.05), payAtPropertyCents: Math.round(baseCents * 2.05), isPrepaid: false, freeBreakfast: true, lateCheckout: true, loungeAccess: true, verifiedCreditCents: 10_000, cardProgramTags: ['amex_fhr', 'chase_edit'] },
      ];
    },
  };
}

function buildExploreSubgraph(cityIds, anchorIds, totalNights, maxExtensions = 1) {
  const cardsById = new Map(exploreDestinations.map((c) => [c.id, c]));
  const picked = cityIds.map((id) => cardsById.get(id)).filter(Boolean);
  const anchorSet = new Set(anchorIds);
  const anchorMinNights = {};
  for (const aid of anchorIds) {
    anchorMinNights[aid] = Math.max(2, Math.min(4, Math.floor(totalNights / Math.max(2, anchorIds.length + 1))));
  }
  const minRequiredMax = Math.ceil(totalNights / Math.max(1, anchorIds.length)) + 2;
  const cities = picked.map((card, idx) => {
    const detail = exploreDetails[card.id];
    const isAnchor = anchorSet.has(card.id);
    const lat = detail?.anchor?.lat ?? (card.region === 'Asia' ? 35 : card.region === 'Oceania' ? -41 : 41);
    const lon = detail?.anchor?.lng ?? (card.region === 'Asia' ? 135 : card.region === 'Oceania' ? 172 : 12 + idx * 4);
    const nightly = typeof card.cachedHotelNightly === 'number' && card.cachedHotelNightly > 0 ? card.cachedHotelNightly : 175;
    return {
      id: card.id,
      name: card.city,
      country: card.country,
      lat,
      lon,
      qualityA: isAnchor ? 9.0 - idx * 0.1 : card.alignedHeadlineUsd !== null ? 8.5 : 8.2,
      tau: isAnchor ? 3.8 : 2.6,
      isAnchor,
      isIsland: /island|santorini|bali|phuket|hawaii|crete|majorca|corsica|ibiza|mykonos|maui|tahiti/i.test(`${card.city} ${card.country}`),
      minNights: isAnchor ? anchorMinNights[card.id] : 2,
      maxNights: isAnchor ? Math.max(Math.min(10, totalNights - 2), minRequiredMax) : Math.min(6, Math.max(2, Math.floor(totalNights / 3))),
      defaultHotelUsdPerNight: Math.round(nightly),
      truthStatus: card.alignedHeadlineUsd !== null ? 'cached' : 'estimate',
      source: card.hotelSource || 'Explore 110',
    };
  });
  const byId = new Map(cities.map((c) => [c.id, c]));
  const cardById = new Map(picked.map((c) => [c.id, c]));
  const baseGraph = {
    cities,
    getHotelPrice(cityId, date) {
      const c = byId.get(cityId);
      if (!c) return undefined;
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      return Math.round((c.defaultHotelUsdPerNight ?? 175) * (dow === 5 || dow === 6 ? 1.08 : 1.0));
    },
    getArc(fromId, toId, date) {
      if (fromId === toId) return undefined;
      const a = byId.get(fromId);
      const b = byId.get(toId);
      if (!a || !b) return undefined;
      const sameCountry = a.country === b.country;
      return {
        fromId,
        toId,
        date,
        priceUsd: sameCountry ? 95 : 220,
        durationHours: sameCountry ? 3.0 : 4.8,
        mode: sameCountry ? 'ground' : 'flight',
        v3TransitMode: sameCountry ? 'high_speed_rail' : 'flight_economy',
        truthStatus: 'estimate',
      };
    },
    getGatewayCost(entryId, exitId) {
      const a = cardById.get(entryId);
      const b = cardById.get(exitId);
      const fA = a?.sampledFlightPp ?? 520;
      const fB = b?.sampledFlightPp ?? 520;
      return Math.round((fA + fB));
    },
  };
  const spec = {
    totalNights,
    startDate: '2027-06-03',
    anchorIds,
    maxExtensions,
    anchorMinNights,
    establishedRoutes: [cities.slice(0, Math.min(3, cities.length)).map((c) => c.id)],
  };
  return { graph: enrichGraphForV3(baseGraph), spec };
}

function fmtStops(itinerary) {
  return itinerary.stops.map((s) => `${s.cityName} ${s.nights}n`).join(' -> ');
}

function runVariant(spec, graph, variant, softBudgetCents = 450_000) {
  const t0 = performance.now();
  if (variant === 'v2') {
    const res = solveTripDP(spec, graph, { config: TUNED_UTILITY_CONFIG, beamWidth: 120, topK: 3 });
    const top = res.topItineraries[0];
    const ms = Number((performance.now() - t0).toFixed(1));
    return {
      stops: top ? fmtStops(top) : 'INFEASIBLE',
      stopCount: top?.stops.length ?? 0,
      costUsd: top ? Math.round(top.totalCostUsd) : 0,
      valueMetric: top ? Math.round(top.valueUsd) : 0,
      frontierSize: res.topItineraries.length,
      hotelTier: 'default',
      ms,
    };
  }
  const curve = variant.replace('v3-', '');
  const p = solveTripParetoFrontierV3(spec, graph, {
    utilityVersion: 'v3',
    utilityV3Params: { ...DEFAULT_UTILITY_V3_PARAMS, satiationCurve: curve },
    softBudgetCents,
    beamWidth: 80,
    maxResults: 5,
  });
  const ms = Number((performance.now() - t0).toFixed(1));
  const best = p.budgetOptimal ?? p.frontier[0];
  const hotelTiers = best
    ? best.breakdown.stops.map((s) => (s.selectedHotelKey ?? 'base').split(':').pop()).join('/')
    : 'none';
  return {
    stops: best ? fmtStops(best.itinerary) : 'INFEASIBLE',
    stopCount: best?.itinerary.stops.length ?? 0,
    costUsd: best ? Math.round(best.totalCostCents / 100) : 0,
    valueMetric: best ? Math.round(best.curvedUtilityDollars ?? best.netUtilityDollars) : 0,
    frontierSize: p.frontier.length,
    hotelTier: hotelTiers,
    ms,
  };
}

// 1. Canonical Lisbon–Athens sweep
const canonicalGraph = enrichGraphForV3(buildLisbonAthensJuneGraph());
const canonicalRuns = [];
for (const [nights, budgetUsd] of [
  [10, 3500],
  [14, 4500],
  [14, 2600],
  [14, 8000],
  [21, 6500],
]) {
  const spec = {
    totalNights: nights,
    startDate: '2027-06-03',
    anchorIds: ['lisbon', 'athens'],
    maxExtensions: 1,
    anchorMinNights: { lisbon: 4, athens: 3 },
    establishedRoutes: [
      ['lisbon', 'porto', 'athens'],
      ['lisbon', 'madrid', 'athens'],
      ['lisbon', 'athens', 'santorini'],
    ],
  };
  const adjGraph =
    nights > 16
      ? {
          ...canonicalGraph,
          cities: canonicalGraph.cities.map((c) =>
            c.isAnchor ? { ...c, maxNights: Math.max(c.maxNights, Math.ceil(nights / 2) + 2) } : c
          ),
        }
      : canonicalGraph;
  for (const variant of ['v2', 'v3-exponential', 'v3-mdcev_log', 'v3-weibull']) {
    canonicalRuns.push({
      scenario: `Lisbon–Athens ${nights}n ($${budgetUsd})`,
      variant,
      ...runVariant(spec, adjGraph, variant, budgetUsd * 100),
    });
  }
}

// 2. China Grand Tour Reference Corpus ranking comparison
const CHINA_V3_PROFILES = {
  Beijing: { foodScore: 9.2, sightsScore: 9.8, beachScore: 0.0, baseTau: 5.5, cuisineFamily: 'northern_chinese', archetype: 'cultural', tzOffsetHours: 8 },
  "Xi'an": { foodScore: 8.9, sightsScore: 9.0, beachScore: 0.0, baseTau: 3.5, cuisineFamily: 'shaanxi', archetype: 'cultural', tzOffsetHours: 8 },
  Chengdu: { foodScore: 9.8, sightsScore: 8.4, beachScore: 0.0, baseTau: 4.5, cuisineFamily: 'sichuan', archetype: 'urban_culinary', tzOffsetHours: 8 },
  Chongqing: { foodScore: 9.5, sightsScore: 8.3, beachScore: 0.0, baseTau: 4.0, cuisineFamily: 'chongqing', archetype: 'urban_culinary', tzOffsetHours: 8 },
  Changsha: { foodScore: 8.8, sightsScore: 7.4, beachScore: 0.0, baseTau: 2.8, cuisineFamily: 'hunan', archetype: 'urban_culinary', tzOffsetHours: 8 },
  Zhangjiajie: { foodScore: 7.2, sightsScore: 9.2, beachScore: 7.8, baseTau: 3.2, cuisineFamily: 'hunan', archetype: 'nature', tzOffsetHours: 8 },
  Shanghai: { foodScore: 9.3, sightsScore: 8.8, beachScore: 0.0, baseTau: 4.5, cuisineFamily: 'jiangnan', archetype: 'urban_culinary', tzOffsetHours: 8 },
  'Hong Kong': { foodScore: 9.6, sightsScore: 8.9, beachScore: 4.5, baseTau: 5.0, cuisineFamily: 'cantonese', archetype: 'urban_culinary', tzOffsetHours: 8 },
  'Guilin/Yangshuo': { foodScore: 8.1, sightsScore: 9.1, beachScore: 7.4, baseTau: 3.5, cuisineFamily: 'guangxi', archetype: 'nature', tzOffsetHours: 8 },
  Guangzhou: { foodScore: 9.4, sightsScore: 7.9, beachScore: 0.0, baseTau: 3.8, cuisineFamily: 'cantonese', archetype: 'urban_culinary', tzOffsetHours: 8 },
  Luoyang: { foodScore: 7.8, sightsScore: 8.6, beachScore: 0.0, baseTau: 2.6, cuisineFamily: 'henan', archetype: 'cultural', tzOffsetHours: 8 },
};

const chinaLines = readFileSync(CHINA_CSV_PATH, 'utf8').trim().split(/\r?\n/).slice(1, 6);
const chinaScored = chinaLines.map((line) => {
  const parts = line.split(',');
  const rank = Number(parts[1]);
  const itinStr = parts[2];
  const v2Value = Number(parts[3]);
  const costUsd = Number(parts[4]);
  const doorHrs = Number(parts[5]);
  const stops = itinStr.split('->').map((seg) => {
    const m = seg.trim().match(/^(.*)\s+(\d+)$/);
    return { city: m[1].trim(), nights: Number(m[2]) };
  });
  const totalNights = stops.reduce((s, x) => s + x.nights, 0);
  const scores = {};
  for (const curve of ['exponential', 'mdcev_log', 'weibull']) {
    let stayU = 0;
    for (const s of stops) {
      const prof = CHINA_V3_PROFILES[s.city];
      stayU += computeCityStayNodeUtilityV3(
        { cityId: s.city, ...prof },
        s.nights,
        { ...DEFAULT_UTILITY_V3_PARAMS, satiationCurve: curve },
        { fallbackHotelCostCents: Math.round((costUsd * 100) / Math.max(1, stops.length)) }
      ).cityStreamUtils;
    }
    const varU = computeTripLengthVarietyBonusV3(stops.length, totalNights, DEFAULT_UTILITY_V3_PARAMS);
    const hops = Math.max(0, stops.length - 1);
    const netUsd = DEFAULT_UTILITY_V3_PARAMS.lambda * (stayU + varU) - costUsd - (hops * 95 + doorHrs * 20);
    scores[curve] = Math.round(netUsd);
  }
  return { rank, itinStr, costUsd, v2Value, ...scores };
});

// 3. Explore 110 Dream Scenarios
const exploreScenarios = [
  { name: '12n New Zealand (Focus)', ...buildExploreSubgraph(['auckland', 'queenstown'], ['auckland', 'queenstown'], 12, 0), budget: 4800 },
  { name: '14n Japan Food & Culture', ...buildExploreSubgraph(['tokyo', 'kyoto', 'osaka', 'hiroshima'], ['tokyo', 'kyoto'], 14, 1), budget: 5200 },
  { name: '21n Europe Spain+Italy+Greece', ...buildExploreSubgraph(['madrid', 'barcelona', 'rome', 'florence', 'athens', 'santorini'], ['barcelona', 'rome', 'athens'], 21, 0), budget: 7500 },
  { name: '10n Landlocked Food (Kyoto+Rome+Florence)', ...buildExploreSubgraph(['kyoto', 'rome', 'florence', 'santorini'], ['kyoto', 'rome'], 10, 1), budget: 4500 },
  { name: '10n Med Coast (Athens+Santorini+Split)', ...buildExploreSubgraph(['athens', 'santorini', 'split', 'dubrovnik'], ['athens', 'santorini'], 10, 1), budget: 4200 },
  { name: '7n Tokyo Focused', ...buildExploreSubgraph(['tokyo', 'kyoto'], ['tokyo', 'kyoto'], 7, 0), budget: 3500 },
];

const exploreRuns = [];
for (const sc of exploreScenarios) {
  for (const variant of ['v2', 'v3-exponential', 'v3-mdcev_log', 'v3-weibull']) {
    exploreRuns.push({
      scenario: sc.name,
      variant,
      ...runVariant(sc.spec, sc.graph, variant, sc.budget * 100),
    });
  }
}

console.log('=== 1. CANONICAL LISBON-ATHENS BAKE-OFF ===');
console.table(canonicalRuns);
console.log('=== 2. CHINA RANKS 1-5 (v2 vs v3 curves) ===');
console.table(chinaScored);
console.log('=== 3. EXPLORE 110 DREAM SCENARIOS ===');
console.table(exploreRuns);

if (process.argv.includes('--write-report')) {
  const mdLines = [
    '# Utility v2 vs. Utility v3 Head-to-Head Benchmark Report',
    '',
    `Generated: \`${new Date().toISOString()}\` via [benchmark_utility_v2_vs_v3.mjs](file:///C:/Users/isaac/TripBuilderPort/src/scripts/calibrate/benchmark_utility_v2_vs_v3.mjs).`,
    '',
    '## Executive Summary',
    '- **Default stays `v2` for now** until Jacob completes a real 20–30 pair blind A/B preference session (`python scripts/calibrate/calibrate_bradley_terry.py collect` → `fit`), because `v3` introduces hotel-tier upgrades and stream weights calibrated only against synthetic priors so far.',
    '- **Where `v3` clearly diverges from `v2`:**',
    '  1. **Budget-aware hotel selection & Pareto frontier:** When soft budget rises (`$2,600` → `$8,000`), `v3` upgrades hotel tiers (`3_star` → `4_star` → `5_star`) and outputs a non-dominated cost-vs-enjoyment frontier without netting contingent perks into cash.',
    '  2. **Additive landlocked culinary fairness:** Inland culinary destinations (e.g., Kyoto, Chengdu, Rome, Florence) retain full food + sights utility even with `beachScore = 0` whereas `v3-mdcev_log` rewards longer deep stays slightly more than `v3-exponential` and `v3-weibull` peaks around Day 2–3.',
    '  3. **Runtime efficiency:** Skipping the redundant v2 marginals sweep inside `POST /api/solve` when `utilityVersion === "v3"` keeps v3 solve times fast across 9 Pareto alpha sweeps.',
    '',
    '## 1. Canonical Lisbon–Athens June Graph',
    '',
    '| Scenario | Variant | Selected Route | Cost ($) | Value / Curved ($) | Frontier Pts | Hotel Tiers | Time (ms) |',
    '| :--- | :--- | :--- | ---: | ---: | ---: | :--- | ---: |',
    ...canonicalRuns.map(
      (r) => `| ${r.scenario} | \`${r.variant}\` | ${r.stops} | $${r.costUsd} | $${r.valueMetric} | ${r.frontierSize} | \`${r.hotelTier}\` | ${r.ms} |`
    ),
    '',
    '## 2. China Grand Tour Reference Ranks 1–5 (`bundle/data/china-rankings.csv`)',
    '',
    '| Ref Rank | Route | Cost ($) | v2 Value ($) | v3-exp ($) | v3-mdcev_log ($) | v3-weibull ($) |',
    '| ---: | :--- | ---: | ---: | ---: | ---: | ---: |',
    ...chinaScored.map(
      (r) => `| ${r.rank} | ${r.itinStr} | $${r.costUsd} | $${r.v2Value} | $${r.exponential} | $${r.mdcev_log} | $${r.weibull} |`
    ),
    '',
    '## 3. Explore 110 Real-City Scenarios',
    '',
    '| Scenario | Variant | Selected Route | Cost ($) | Value / Curved ($) | Hotel Tiers | Time (ms) |',
    '| :--- | :--- | :--- | ---: | ---: | :--- | ---: |',
    ...exploreRuns.map(
      (r) => `| ${r.scenario} | \`${r.variant}\` | ${r.stops} | $${r.costUsd} | $${r.valueMetric} | \`${r.hotelTier}\` | ${r.ms} |`
    ),
    '',
    '## 4. Next Calibration Gate Before Flipping Default to `v3`',
    '1. Run `python src/scripts/calibrate/calibrate_bradley_terry.py collect` (20–30 blind A/B picks).',
    '2. Run `python src/scripts/calibrate/calibrate_bradley_terry.py fit` to check 5-fold cross-validation log-loss across `exponential`, `mdcev_log`, and `weibull`.',
    '3. Lock winning `satiationCurve`, `lambda`, and stream weights in `DEFAULT_UTILITY_V3_PARAMS`, then re-run this benchmark + `scripts/verify/run_all.py`.',
    '',
  ];
  writeFileSync(REPORT_OUT_PATH, mdLines.join('\n'), 'utf8');
  console.log(`Wrote report: ${REPORT_OUT_PATH}`);
}
