import type { SolverGraph } from '../dag-dp.js';
import type { CityNode, DatedArc } from '../types.js';

/**
 * Seeded calibration priors for solver verification & tuning parity.
 *
 * IMPORTANT TRUTH QUARANTINE:
 * Every city, hotel rate, and fare in this catalog is explicitly tagged
 * `truthStatus: 'estimate'` and `source: 'hand_prior_quarantined'`.
 * These numbers are planning/test priors ONLY and must NEVER enter bookable totals.
 */

export const QUARANTINED_PRIOR_TAG = Object.freeze({
  truthStatus: 'estimate' as const,
  source: 'hand_prior_quarantined' as const,
});

export interface QuarantinedCityPrior extends CityNode {
  readonly truthStatus: 'estimate';
  readonly source: 'hand_prior_quarantined';
}

/**
 * 1. Lisbon + Athens June 30-day test grid priors (matches scripts/verify/verify_solver_invariants.py).
 */
export const LISBON_ATHENS_JUNE_CITIES: readonly QuarantinedCityPrior[] = Object.freeze([
  {
    id: 'lisbon',
    name: 'Lisbon',
    country: 'Portugal',
    lat: 38.7223,
    lon: -9.1393,
    qualityA: 8.9,
    tau: 4.0,
    isAnchor: true,
    minNights: 4,
    maxNights: 10,
    defaultHotelUsdPerNight: 210,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'athens',
    name: 'Athens',
    country: 'Greece',
    lat: 37.9838,
    lon: 23.7275,
    qualityA: 8.7,
    tau: 3.5,
    isAnchor: true,
    minNights: 3,
    maxNights: 10,
    defaultHotelUsdPerNight: 195,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'madrid',
    name: 'Madrid',
    country: 'Spain',
    lat: 40.4168,
    lon: -3.7038,
    qualityA: 8.6,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 6,
    defaultHotelUsdPerNight: 200,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'porto',
    name: 'Porto',
    country: 'Portugal',
    lat: 41.1579,
    lon: -8.6291,
    qualityA: 8.5,
    tau: 2.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 175,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'santorini',
    name: 'Santorini',
    country: 'Greece',
    lat: 36.3932,
    lon: 25.4615,
    qualityA: 8.8,
    tau: 2.5,
    isAnchor: false,
    isIsland: true,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 320,
    ...QUARANTINED_PRIOR_TAG,
  },
]);

const LISBON_ATHENS_ARC_BASE: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  'lisbon|athens': [240, 6.2],
  'athens|lisbon': [260, 6.2],
  'lisbon|madrid': [110, 3.8],
  'madrid|lisbon': [120, 3.8],
  'lisbon|porto': [65, 3.2],
  'porto|lisbon': [65, 3.2],
  // Deliberate asymmetric return-hop trap: outbound $130 vs return $540
  'athens|santorini': [130, 3.5],
  'santorini|athens': [540, 3.5],
  'madrid|athens': [210, 5.5],
  'athens|madrid': [225, 5.5],
  'porto|athens': [280, 6.5],
  'athens|porto': [290, 6.5],
  'lisbon|santorini': [360, 6.8],
  'santorini|lisbon': [620, 6.8],
  'madrid|porto': [95, 4.0],
  'porto|madrid': [95, 4.0],
  'madrid|santorini': [310, 6.4],
  'santorini|madrid': [590, 6.4],
  'porto|santorini': [390, 7.2],
  'santorini|porto': [640, 7.2],
});

function dayOfMonthFromIso(dateStr: string): number {
  const parts = dateStr.split('-');
  return Number(parts[2] ?? '1');
}

/**
 * Builds the quarantined Lisbon + Athens June test SolverGraph with weekend hotel
 * surges, late-June flight surges, and the asymmetric Santorini return-hop spike.
 */
export function buildLisbonAthensJuneGraph(): SolverGraph {
  const cityById = new Map<string, QuarantinedCityPrior>();
  for (const c of LISBON_ATHENS_JUNE_CITIES) {
    cityById.set(c.id, c);
  }

  return {
    cities: LISBON_ATHENS_JUNE_CITIES,
    getHotelPrice(cityId: string, date: string): number | undefined {
      const city = cityById.get(cityId);
      if (city === undefined || city.defaultHotelUsdPerNight === undefined) {
        return undefined;
      }
      const day = dayOfMonthFromIso(date);
      const weekendMult = day % 7 === 4 || day % 7 === 5 ? 1.15 : 1.0;
      return city.defaultHotelUsdPerNight * weekendMult;
    },
    getArc(fromId: string, toId: string, date: string): DatedArc | undefined {
      if (fromId === toId) {
        return undefined;
      }
      const entry = LISBON_ATHENS_ARC_BASE[`${fromId}|${toId}`];
      if (entry === undefined) {
        return undefined;
      }
      const [basePrice, hours] = entry;
      const day = dayOfMonthFromIso(date);
      const surge = day >= 18 ? 1.12 : 1.0;
      return {
        fromId,
        toId,
        date,
        priceUsd: Math.round(basePrice * surge * 100) / 100,
        durationHours: hours,
        truthStatus: 'estimate',
      };
    },
    getGatewayCost(
      _entryCityId: string,
      exitCityId: string,
      startDate: string,
      _endDate: string
    ): number {
      const startDay = dayOfMonthFromIso(startDate);
      const weekendDelta = startDay % 7 === 4 || startDay % 7 === 5 ? 20 : 0;
      const islandExitDelta = exitCityId === 'santorini' ? 40 : 0;
      return 1450 + weekendDelta + islandExitDelta;
    },
  };
}

/**
 * 2. Europe-12 matrix cities (matches bundle/data/europe-matrix.csv anchors).
 */
export const EUROPE_12_CITIES: readonly QuarantinedCityPrior[] = Object.freeze([
  {
    id: 'lisbon',
    name: 'Lisbon',
    country: 'Portugal',
    lat: 38.7223,
    lon: -9.1393,
    qualityA: 8.9,
    tau: 4.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 210,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'barcelona',
    name: 'Barcelona',
    country: 'Spain',
    lat: 41.3874,
    lon: 2.1686,
    qualityA: 9.0,
    tau: 4.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 260,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'paris',
    name: 'Paris',
    country: 'France',
    lat: 48.8566,
    lon: 2.3522,
    qualityA: 9.4,
    tau: 5.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 310,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'amsterdam',
    name: 'Amsterdam',
    country: 'Netherlands',
    lat: 52.3676,
    lon: 4.9041,
    qualityA: 8.7,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 280,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'prague',
    name: 'Prague',
    country: 'Czechia',
    lat: 50.0755,
    lon: 14.4378,
    qualityA: 8.6,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 185,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'rome',
    name: 'Rome',
    country: 'Italy',
    lat: 41.9028,
    lon: 12.4964,
    qualityA: 9.3,
    tau: 4.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 270,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom',
    lat: 51.5072,
    lon: -0.1276,
    qualityA: 9.4,
    tau: 5.0,
    isAnchor: false,
    isIsland: true,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 330,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'madrid',
    name: 'Madrid',
    country: 'Spain',
    lat: 40.4168,
    lon: -3.7038,
    qualityA: 8.6,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 220,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'berlin',
    name: 'Berlin',
    country: 'Germany',
    lat: 52.52,
    lon: 13.405,
    qualityA: 8.7,
    tau: 4.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 215,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'athens',
    name: 'Athens',
    country: 'Greece',
    lat: 37.9838,
    lon: 23.7275,
    qualityA: 8.7,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 195,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'istanbul',
    name: 'Istanbul',
    country: 'Turkey',
    lat: 41.0082,
    lon: 28.9784,
    qualityA: 9.0,
    tau: 4.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 8,
    defaultHotelUsdPerNight: 190,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'marrakech',
    name: 'Marrakech',
    country: 'Morocco',
    lat: 31.6295,
    lon: -7.9811,
    qualityA: 8.6,
    tau: 3.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 6,
    defaultHotelUsdPerNight: 160,
    ...QUARANTINED_PRIOR_TAG,
  },
]);

/**
 * 3. China 11-city calibration priors matching bundle/docs/CHINA_UTILITY.md lines 25-28 EXACTLY:
 *    Beijing 9.2/5.5/140, Xi'an 8.4/3.5/90, Chengdu 8.8/4.5/90, Chongqing 8.9/4.0/85,
 *    Changsha 7.6/2.8/75, Zhangjiajie 8.7/3.2/80, Shanghai 9.0/4.5/150, Hong Kong 9.3/5.0/200,
 *    Guilin/Yangshuo 8.8/3.5/85, Guangzhou 8.3/3.8/110, Suzhou 8.0/2.5/90.
 */
export const CHINA_CALIBRATION_CITIES: readonly QuarantinedCityPrior[] = Object.freeze([
  {
    id: 'beijing',
    name: 'Beijing',
    country: 'China',
    lat: 39.9042,
    lon: 116.4074,
    qualityA: 9.2,
    tau: 5.5,
    isAnchor: true,
    minNights: 3,
    maxNights: 7,
    defaultHotelUsdPerNight: 140,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'xian',
    name: "Xi'an",
    country: 'China',
    lat: 34.3416,
    lon: 108.9398,
    qualityA: 8.4,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 90,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'chengdu',
    name: 'Chengdu',
    country: 'China',
    lat: 30.5728,
    lon: 104.0668,
    qualityA: 8.8,
    tau: 4.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 90,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'chongqing',
    name: 'Chongqing',
    country: 'China',
    lat: 29.4316,
    lon: 106.9123,
    qualityA: 8.9,
    tau: 4.0,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 85,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'changsha',
    name: 'Changsha',
    country: 'China',
    lat: 28.2282,
    lon: 112.9388,
    qualityA: 7.6,
    tau: 2.8,
    isAnchor: false,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 75,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'zhangjiajie',
    name: 'Zhangjiajie',
    country: 'China',
    lat: 29.1171,
    lon: 110.4792,
    qualityA: 8.7,
    tau: 3.2,
    isAnchor: false,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 80,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'shanghai',
    name: 'Shanghai',
    country: 'China',
    lat: 31.2304,
    lon: 121.4737,
    qualityA: 9.0,
    tau: 4.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 150,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'hong_kong',
    name: 'Hong Kong',
    country: 'China',
    lat: 22.3193,
    lon: 114.1694,
    qualityA: 9.3,
    tau: 5.0,
    isAnchor: true,
    minNights: 2,
    maxNights: 7,
    defaultHotelUsdPerNight: 200,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'guilin',
    name: 'Guilin/Yangshuo',
    country: 'China',
    lat: 25.2736,
    lon: 110.29,
    qualityA: 8.8,
    tau: 3.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 85,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'guangzhou',
    name: 'Guangzhou',
    country: 'China',
    lat: 23.1291,
    lon: 113.2644,
    qualityA: 8.3,
    tau: 3.8,
    isAnchor: false,
    minNights: 2,
    maxNights: 5,
    defaultHotelUsdPerNight: 110,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    id: 'suzhou',
    name: 'Suzhou',
    country: 'China',
    lat: 31.2989,
    lon: 120.5853,
    qualityA: 8.0,
    tau: 2.5,
    isAnchor: false,
    minNights: 2,
    maxNights: 4,
    defaultHotelUsdPerNight: 90,
    ...QUARANTINED_PRIOR_TAG,
  },
]);

export interface ChinaRankingBenchmarkRow {
  readonly rank: number;
  readonly stops: readonly { readonly cityId: string; readonly nights: number }[];
  readonly modeledCostUsd: number;
  readonly doorHours: number;
  readonly expectedUtils: number;
  readonly expectedValueUsd: number;
  readonly truthStatus: 'estimate';
  readonly source: 'hand_prior_quarantined';
}

/**
 * Exact reference rows from bundle/data/china-rankings.csv (Priors tuned lambda=66).
 */
export const CHINA_RANKINGS_BENCHMARK: readonly ChinaRankingBenchmarkRow[] = Object.freeze([
  {
    rank: 1,
    stops: [
      { cityId: 'beijing', nights: 5 },
      { cityId: 'chengdu', nights: 5 },
      { cityId: 'chongqing', nights: 4 },
      { cityId: 'zhangjiajie', nights: 3 },
      { cityId: 'hong_kong', nights: 4 },
    ],
    modeledCostUsd: 3092,
    doorHours: 18.4,
    expectedUtils: 149.5,
    expectedValueUsd: 5185,
    ...QUARANTINED_PRIOR_TAG,
  },
  {
    rank: 2,
    stops: [
      { cityId: 'beijing', nights: 4 },
      { cityId: 'xian', nights: 3 },
      { cityId: 'chengdu', nights: 4 },
      { cityId: 'chongqing', nights: 4 },
      { cityId: 'zhangjiajie', nights: 3 },
      { cityId: 'hong_kong', nights: 3 },
    ],
    modeledCostUsd: 3045,
    doorHours: 20.4,
    expectedUtils: 153.4,
    expectedValueUsd: 5182,
    ...QUARANTINED_PRIOR_TAG,
  },
]);
