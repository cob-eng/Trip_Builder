import { doorToDoorHours } from './geometry.js';
import type {
  CityNode,
  ClassicOverlapAnnotation,
  DatedArc,
  HotelRate,
  ItineraryLabel,
  ItineraryStop,
  RankedItinerary,
  SolveResult,
  TripDpResult,
  TripSpec,
  UtilityConfig,
} from './types.js';
import {
  applyPacePreset,
  citySatiationUtils,
  scoreItinerary,
  TUNED_UTILITY_CONFIG,
  type ScorableArc,
  type ScorableStop,
} from './utility.js';

export interface SolverGraph {
  readonly cities: readonly CityNode[];
  getHotelPrice(cityId: string, date: string): number | undefined;
  getArc(fromId: string, toId: string, date: string): DatedArc | undefined;
  getGatewayCost(
    entryCityId: string,
    exitCityId: string,
    startDate: string,
    endDate: string
  ): number | undefined;
}

export interface DagDpOptions {
  readonly config?: UtilityConfig;
  /** Beam width cap per day layer after Pareto pruning (default: 200) */
  readonly beamWidth?: number;
  /** Maximum number of ranked itineraries returned by solveDagDp (default: 25) */
  readonly maxResults?: number;
  /** Number of top ranked itineraries returned in solveTripDP.topItineraries (default: 4, clamped 3..4 when available) */
  readonly topK?: number;
}

export interface InvariantCheckResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;
const EPS = 1e-9;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure UTC calendar day addition for ISO YYYY-MM-DD local dates.
 */
export function addDaysIso(dateStr: string, offsetDays: number): string {
  if (!ISO_DATE_RE.test(dateStr)) {
    throw new RangeError(`Invalid ISO date: "${dateStr}"`);
  }
  const parts = dateStr.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const baseMs = Date.UTC(year, month - 1, day);
  const dt = new Date(baseMs + offsetDays * MS_PER_DAY);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createSolverGraphFromTables(params: {
  readonly cities: readonly CityNode[];
  readonly hotelRates: readonly HotelRate[];
  readonly arcs: readonly DatedArc[];
  readonly getGatewayCost: (
    entryCityId: string,
    exitCityId: string,
    startDate: string,
    endDate: string
  ) => number | undefined;
}): SolverGraph {
  const hotelMap = new Map<string, number>();
  for (const hr of params.hotelRates) {
    hotelMap.set(`${hr.cityId}|${hr.date}`, hr.priceUsd);
  }
  const arcMap = new Map<string, DatedArc>();
  for (const arc of params.arcs) {
    arcMap.set(`${arc.fromId}|${arc.toId}|${arc.date}`, arc);
  }
  const cityMap = new Map<string, CityNode>();
  for (const c of params.cities) {
    cityMap.set(c.id, c);
  }

  return {
    cities: params.cities,
    getHotelPrice(cityId: string, date: string): number | undefined {
      const explicit = hotelMap.get(`${cityId}|${date}`);
      if (explicit !== undefined) {
        return explicit;
      }
      return cityMap.get(cityId)?.defaultHotelUsdPerNight;
    },
    getArc(fromId: string, toId: string, date: string): DatedArc | undefined {
      return arcMap.get(`${fromId}|${toId}|${date}`);
    },
    getGatewayCost: params.getGatewayCost,
  };
}

interface StayTrack {
  readonly cityIdx: number;
  readonly nights: number;
  readonly checkInDay: number;
  readonly hotelCostUsd: number;
}

interface DpLabel {
  readonly cityIdx: number;
  readonly visitedMask: number;
  readonly stayNights: number;
  readonly extUsed: number;
  readonly hotelCostUsd: number;
  readonly hopCostUsd: number;
  readonly doorHours: number;
  readonly partialUtils: number;
  readonly effectiveCostUsd: number;
  readonly stays: readonly StayTrack[];
  readonly arcs: readonly DatedArc[];
}

function effectiveMinNights(city: CityNode, isAnchor: boolean, spec: TripSpec): number {
  if (isAnchor) {
    const override = spec.anchorMinNights?.[city.id];
    return override ?? city.minNights;
  }
  return Math.max(city.minNights, spec.extensionMinNights ?? 2);
}

function anchorDepthSingle(isAnchor: boolean, nights: number): number {
  if (!isAnchor || nights <= 3) {
    return 0;
  }
  return Math.log2(nights / 3);
}

/**
 * Returns true if label `a` Pareto-dominates label `b` on (effectiveCost, doorHours, -partialUtils)
 * while having identical `stayNights` (preserving exactness for non-linear satiation & maxNights).
 */
function dominatesLabel(a: DpLabel, b: DpLabel): boolean {
  if (a.stayNights !== b.stayNights || a.extUsed > b.extUsed) {
    return false;
  }
  const costBetterOrEq = a.effectiveCostUsd <= b.effectiveCostUsd + EPS;
  const hrsBetterOrEq = a.doorHours <= b.doorHours + EPS;
  const utilBetterOrEq = a.partialUtils >= b.partialUtils - EPS;
  if (!costBetterOrEq || !hrsBetterOrEq || !utilBetterOrEq) {
    return false;
  }
  const strictlyBetter =
    a.effectiveCostUsd < b.effectiveCostUsd - EPS ||
    a.doorHours < b.doorHours - EPS ||
    a.partialUtils > b.partialUtils + EPS ||
    a.extUsed < b.extUsed;
  return strictlyBetter;
}

function insertParetoBucket(bucket: DpLabel[], candidate: DpLabel): void {
  for (const existing of bucket) {
    if (dominatesLabel(existing, candidate)) {
      return;
    }
    // Exact duplicate check
    if (
      existing.stayNights === candidate.stayNights &&
      existing.extUsed === candidate.extUsed &&
      Math.abs(existing.effectiveCostUsd - candidate.effectiveCostUsd) <= EPS &&
      Math.abs(existing.doorHours - candidate.doorHours) <= EPS &&
      Math.abs(existing.partialUtils - candidate.partialUtils) <= EPS
    ) {
      return;
    }
  }
  for (let i = bucket.length - 1; i >= 0; i -= 1) {
    const existing = bucket[i];
    if (existing !== undefined && dominatesLabel(candidate, existing)) {
      bucket.splice(i, 1);
    }
  }
  bucket.push(candidate);
}

function pruneLayerBeam(
  buckets: Map<string, DpLabel[]>,
  beamWidth: number,
  lambdaUsdPerUtil: number
): Map<string, DpLabel[]> {
  let totalLabels = 0;
  for (const list of buckets.values()) {
    totalLabels += list.length;
  }
  if (totalLabels <= beamWidth) {
    return buckets;
  }

  const all: Array<{ key: string; label: DpLabel; score: number }> = [];
  for (const [key, list] of buckets.entries()) {
    for (const label of list) {
      all.push({
        key,
        label,
        score: lambdaUsdPerUtil * label.partialUtils - label.effectiveCostUsd,
      });
    }
  }

  all.sort((a, b) => b.score - a.score);
  const kept = new Map<string, DpLabel[]>();
  const limit = Math.min(beamWidth, all.length);
  for (let i = 0; i < limit; i += 1) {
    const entry = all[i];
    if (entry === undefined) {
      continue;
    }
    const arr = kept.get(entry.key);
    if (arr === undefined) {
      kept.set(entry.key, [entry.label]);
    } else {
      arr.push(entry.label);
    }
  }
  return kept;
}

function isParetoDominatedResult(a: SolveResult, b: SolveResult): boolean {
  const costBetterOrEq = a.effectiveCostUsd <= b.effectiveCostUsd + EPS;
  const hrsBetterOrEq = a.doorHours <= b.doorHours + EPS;
  const utilBetterOrEq = a.utils >= b.utils - EPS;
  if (!costBetterOrEq || !hrsBetterOrEq || !utilBetterOrEq) {
    return false;
  }
  return (
    a.effectiveCostUsd < b.effectiveCostUsd - EPS ||
    a.doorHours < b.doorHours - EPS ||
    a.utils > b.utils + EPS
  );
}

function attachLabels(results: SolveResult[]): SolveResult[] {
  if (results.length === 0) {
    return results;
  }

  let bestValueIdx = 0;
  let cheapestIdx = 0;
  let fastestIdx = 0;
  let fewestHopsIdx = 0;
  let deepestAnchorsIdx = 0;

  let bestAnchorNights = -1;

  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    if (r === undefined) {
      continue;
    }
    const curBestVal = results[bestValueIdx];
    const curCheapest = results[cheapestIdx];
    const curFastest = results[fastestIdx];
    const curFewest = results[fewestHopsIdx];

    if (curBestVal !== undefined && r.valueUsd > curBestVal.valueUsd) {
      bestValueIdx = i;
    }
    if (curCheapest !== undefined && r.totalCostUsd < curCheapest.totalCostUsd) {
      cheapestIdx = i;
    }
    if (curFastest !== undefined && r.doorHours < curFastest.doorHours) {
      fastestIdx = i;
    }
    if (curFewest !== undefined && r.arcs.length < curFewest.arcs.length) {
      fewestHopsIdx = i;
    }

    let anchorNights = 0;
    for (const s of r.stops) {
      if (s.isAnchor) {
        anchorNights += s.nights;
      }
    }
    if (anchorNights > bestAnchorNights) {
      bestAnchorNights = anchorNights;
      deepestAnchorsIdx = i;
    }
  }

  return results.map((res, idx) => {
    const labels: ItineraryLabel[] = [];
    if (idx === bestValueIdx) {
      labels.push('best_value');
    }
    if (idx === cheapestIdx) {
      labels.push('cheapest');
    }
    if (idx === fastestIdx) {
      labels.push('fastest');
    }
    if (idx === fewestHopsIdx) {
      labels.push('fewest_hops');
    }
    if (idx === deepestAnchorsIdx) {
      labels.push('deepest_anchors');
    }

    let dominated = false;
    for (let j = 0; j < results.length; j += 1) {
      if (j === idx) {
        continue;
      }
      const other = results[j];
      if (other !== undefined && isParetoDominatedResult(other, res)) {
        dominated = true;
        break;
      }
    }
    if (!dominated) {
      labels.push('pareto');
    }

    return { ...res, labels };
  });
}

/**
 * Exact time-expanded DAG shortest-path DP over:
 *   state = (day x city x visitedMask x stayNightsCappedAtFloor)
 *
 * Enforces directional dated arcs p(u->v, date), anchor & extension night floors,
 * max extensions cap, unique stops, Pareto dominance pruning on
 * (effectiveCost, doorHours, -utilityUtils), and configurable beam cap B (default 200).
 */
export function solveDagDp(
  spec: TripSpec,
  graph: SolverGraph,
  options: DagDpOptions = {}
): SolveResult[] {
  const cities = graph.cities;
  if (cities.length === 0 || spec.totalNights <= 0) {
    return [];
  }
  if (cities.length > 30) {
    throw new RangeError(
      `solveDagDp supports at most 30 cities per bitmask solve (prefilter corridor first); received ${String(cities.length)}`
    );
  }

  const baseConfig = options.config ?? TUNED_UTILITY_CONFIG;
  const config = spec.pace !== undefined ? applyPacePreset(baseConfig, spec.pace) : baseConfig;
  const beamWidth = options.beamWidth ?? 200;
  const maxResults = options.maxResults ?? 25;

  const anchorSet = new Set<string>(spec.anchorIds);
  const mustIncludeSet = new Set<string>(spec.mustIncludeIds ?? []);
  const mustExcludeSet = new Set<string>(spec.mustExcludeIds ?? []);

  const isAnchorByIdx: boolean[] = [];
  const minNightsByIdx: number[] = [];
  let requiredMask = 0;

  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    if (city === undefined) {
      continue;
    }
    const isAnchor = anchorSet.has(city.id) || (spec.anchorIds.length === 0 && city.isAnchor);
    isAnchorByIdx.push(isAnchor);
    minNightsByIdx.push(effectiveMinNights(city, isAnchor, spec));
    if (isAnchor || mustIncludeSet.has(city.id)) {
      if (mustExcludeSet.has(city.id)) {
        return []; // Unsatisfiable spec: required city is also excluded
      }
      requiredMask |= 1 << i;
    }
  }

  // Verify every declared anchorId and mustIncludeId exists in graph.cities
  const cityIdSet = new Set(cities.map((c) => c.id));
  for (const id of anchorSet) {
    if (!cityIdSet.has(id)) {
      return [];
    }
  }
  for (const id of mustIncludeSet) {
    if (!cityIdSet.has(id)) {
      return [];
    }
  }

  // Precompute ISO dates for day 0..totalNights
  const datesByDay: string[] = [];
  for (let d = 0; d <= spec.totalNights; d += 1) {
    datesByDay.push(addDaysIso(spec.startDate, d));
  }

  let currentLayer = new Map<string, DpLabel[]>();

  // Day 1 initialization: spend night 0 (startDate) in starting city i
  const day0Date = datesByDay[0];
  if (day0Date === undefined) {
    return [];
  }

  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const isAnchor = isAnchorByIdx[i];
    const minN = minNightsByIdx[i];
    if (city === undefined || isAnchor === undefined || minN === undefined) {
      continue;
    }
    if (mustExcludeSet.has(city.id)) {
      continue;
    }
    const extUsed = isAnchor ? 0 : 1;
    if (extUsed > spec.maxExtensions) {
      continue;
    }
    const night0Price = graph.getHotelPrice(city.id, day0Date);
    if (night0Price === undefined || !Number.isFinite(night0Price)) {
      continue;
    }

    const mask = 1 << i;
    const cappedStay = Math.min(1, minN);
    // Include entryCityIdx (i) in DP key so open-jaw gateway pricing varying by entry city is preserved
    const key = `${String(i)}|${String(i)}|${String(mask)}|${String(cappedStay)}`;
    const u1 = citySatiationUtils(
      city.qualityA,
      city.tau,
      1,
      config.tauScale,
      config.satiationForm
    );

    const label: DpLabel = {
      cityIdx: i,
      visitedMask: mask,
      stayNights: 1,
      extUsed,
      hotelCostUsd: night0Price,
      hopCostUsd: 0,
      doorHours: 0,
      partialUtils: u1,
      effectiveCostUsd: night0Price,
      stays: [{ cityIdx: i, nights: 1, checkInDay: 0, hotelCostUsd: night0Price }],
      arcs: [],
    };
    const bucket = currentLayer.get(key) ?? [];
    insertParetoBucket(bucket, label);
    currentLayer.set(key, bucket);
  }

  // Expand day d -> d + 1 for d = 1 .. totalNights - 1
  for (let d = 1; d < spec.totalNights; d += 1) {
    const nightDate = datesByDay[d];
    if (nightDate === undefined) {
      break;
    }
    const nextLayer = new Map<string, DpLabel[]>();

    for (const bucket of currentLayer.values()) {
      for (const label of bucket) {
        const u = label.cityIdx;
        const cityU = cities[u];
        const isAnchorU = isAnchorByIdx[u];
        const minNU = minNightsByIdx[u];
        if (cityU === undefined || isAnchorU === undefined || minNU === undefined) {
          continue;
        }

        // Transition 1: STAY one more night in city u
        if (label.stayNights < cityU.maxNights) {
          const stayPrice = graph.getHotelPrice(cityU.id, nightDate);
          if (stayPrice !== undefined && Number.isFinite(stayPrice)) {
            const newStayN = label.stayNights + 1;
            const prevU = citySatiationUtils(
              cityU.qualityA,
              cityU.tau,
              label.stayNights,
              config.tauScale,
              config.satiationForm
            );
            const nextU = citySatiationUtils(
              cityU.qualityA,
              cityU.tau,
              newStayN,
              config.tauScale,
              config.satiationForm
            );
            const deltaAnchorDepth =
              config.anchorDepthWeight *
              (anchorDepthSingle(isAnchorU, newStayN) -
                anchorDepthSingle(isAnchorU, label.stayNights));

            const lastStay = label.stays[label.stays.length - 1];
            if (lastStay !== undefined) {
              const updatedLast: StayTrack = {
                cityIdx: lastStay.cityIdx,
                nights: newStayN,
                checkInDay: lastStay.checkInDay,
                hotelCostUsd: lastStay.hotelCostUsd + stayPrice,
              };
              const newStays = [...label.stays.slice(0, -1), updatedLast];
              const entryCityIdx = label.stays[0]?.cityIdx ?? u;
              const cappedStay = Math.min(newStayN, minNU);
              const nextKey = `${String(entryCityIdx)}|${String(u)}|${String(label.visitedMask)}|${String(cappedStay)}`;
              const nextLabel: DpLabel = {
                cityIdx: u,
                visitedMask: label.visitedMask,
                stayNights: newStayN,
                extUsed: label.extUsed,
                hotelCostUsd: label.hotelCostUsd + stayPrice,
                hopCostUsd: label.hopCostUsd,
                doorHours: label.doorHours,
                partialUtils: label.partialUtils + (nextU - prevU) + deltaAnchorDepth,
                effectiveCostUsd: label.effectiveCostUsd + stayPrice,
                stays: newStays,
                arcs: label.arcs,
              };
              const targetBucket = nextLayer.get(nextKey) ?? [];
              insertParetoBucket(targetBucket, nextLabel);
              nextLayer.set(nextKey, targetBucket);
            }
          }
        }

        // Transition 2: HOP to unvisited city v on day d (spend night d in v)
        if (label.stayNights >= minNU) {
          const remainingNights = spec.totalNights - d;
          for (let v = 0; v < cities.length; v += 1) {
            if ((label.visitedMask & (1 << v)) !== 0) {
              continue; // Enforce unique stops
            }
            const cityV = cities[v];
            const isAnchorV = isAnchorByIdx[v];
            const minNV = minNightsByIdx[v];
            if (cityV === undefined || isAnchorV === undefined || minNV === undefined) {
              continue;
            }
            if (mustExcludeSet.has(cityV.id)) {
              continue;
            }
            // Fast feasibility check: enough nights left for city V's floor
            if (remainingNights < minNV) {
              continue;
            }
            const nextExt = label.extUsed + (isAnchorV ? 0 : 1);
            if (nextExt > spec.maxExtensions) {
              continue;
            }

            const rawArc = graph.getArc(cityU.id, cityV.id, nightDate);
            if (rawArc === undefined || !Number.isFinite(rawArc.priceUsd)) {
              continue;
            }
            const hotelPriceV = graph.getHotelPrice(cityV.id, nightDate);
            if (hotelPriceV === undefined || !Number.isFinite(hotelPriceV)) {
              continue;
            }

            const legHours = doorToDoorHours(cityU, cityV, rawArc.durationHours);
            const resolvedArc: DatedArc = {
              ...rawArc,
              durationHours: legHours,
            };

            const nextStopCount = label.stays.length + 1;
            const uFirstNightV = citySatiationUtils(
              cityV.qualityA,
              cityV.tau,
              1,
              config.tauScale,
              config.satiationForm
            );
            const deltaVariety =
              config.varietyB2 * Math.pow(config.varietyDecay, nextStopCount - 2);

            const entryCityIdx = label.stays[0]?.cityIdx ?? u;
            const nextMask = label.visitedMask | (1 << v);
            const cappedStay = Math.min(1, minNV);
            const nextKey = `${String(entryCityIdx)}|${String(v)}|${String(nextMask)}|${String(cappedStay)}`;

            const nextLabel: DpLabel = {
              cityIdx: v,
              visitedMask: nextMask,
              stayNights: 1,
              extUsed: nextExt,
              hotelCostUsd: label.hotelCostUsd + hotelPriceV,
              hopCostUsd: label.hopCostUsd + rawArc.priceUsd,
              doorHours: label.doorHours + legHours,
              partialUtils: label.partialUtils + uFirstNightV + deltaVariety,
              effectiveCostUsd:
                label.effectiveCostUsd +
                rawArc.priceUsd +
                hotelPriceV +
                config.frictionUsdPerHour * legHours +
                config.hopPenaltyUsd,
              stays: [
                ...label.stays,
                { cityIdx: v, nights: 1, checkInDay: d, hotelCostUsd: hotelPriceV },
              ],
              arcs: [...label.arcs, resolvedArc],
            };

            const targetBucket = nextLayer.get(nextKey) ?? [];
            insertParetoBucket(targetBucket, nextLabel);
            nextLayer.set(nextKey, targetBucket);
          }
        }
      }
    }

    currentLayer = pruneLayerBeam(nextLayer, beamWidth, config.lambdaUsdPerUtil);
  }

  // Collect feasible complete itineraries at day == spec.totalNights
  const endDate = datesByDay[spec.totalNights];
  if (endDate === undefined) {
    return [];
  }

  const rawResults: SolveResult[] = [];
  for (const bucket of currentLayer.values()) {
    for (const label of bucket) {
      const lastMinN = minNightsByIdx[label.cityIdx];
      if (lastMinN === undefined || label.stayNights < lastMinN) {
        continue;
      }
      if ((label.visitedMask & requiredMask) !== requiredMask) {
        continue;
      }

      const firstStay = label.stays[0];
      const lastStay = label.stays[label.stays.length - 1];
      if (firstStay === undefined || lastStay === undefined) {
        continue;
      }
      const entryCity = cities[firstStay.cityIdx];
      const exitCity = cities[lastStay.cityIdx];
      if (entryCity === undefined || exitCity === undefined) {
        continue;
      }

      const gatewayCostUsd = graph.getGatewayCost(
        entryCity.id,
        exitCity.id,
        spec.startDate,
        endDate
      );
      if (gatewayCostUsd === undefined || !Number.isFinite(gatewayCostUsd)) {
        continue;
      }

      const stops: ItineraryStop[] = [];
      const scorableStops: ScorableStop[] = [];
      let validStops = true;

      for (const st of label.stays) {
        const c = cities[st.cityIdx];
        const isAnc = isAnchorByIdx[st.cityIdx];
        const checkInDate = datesByDay[st.checkInDay];
        const checkOutDate = datesByDay[st.checkInDay + st.nights];
        if (
          c === undefined ||
          isAnc === undefined ||
          checkInDate === undefined ||
          checkOutDate === undefined
        ) {
          validStops = false;
          break;
        }
        stops.push({
          cityId: c.id,
          cityName: c.name,
          nights: st.nights,
          checkInDate,
          checkOutDate,
          isAnchor: isAnc,
          hotelCostUsd: round2(st.hotelCostUsd),
        });
        scorableStops.push({
          cityId: c.id,
          cityName: c.name,
          nights: st.nights,
          qualityA: c.qualityA,
          tau: c.tau,
          isAnchor: isAnc,
        });
      }

      if (!validStops) {
        continue;
      }

      const scorableArcs: ScorableArc[] = label.arcs.map((a) => ({
        durationHours: a.durationHours ?? 0,
      }));

      const totalCostUsd = label.hotelCostUsd + label.hopCostUsd + gatewayCostUsd;
      const scored = scoreItinerary(
        scorableStops,
        scorableArcs,
        totalCostUsd,
        config,
        spec.establishedRoutes
      );

      rawResults.push({
        startDate: spec.startDate,
        totalNights: spec.totalNights,
        stops,
        arcs: label.arcs,
        totalCostUsd: round2(totalCostUsd),
        gatewayCostUsd: round2(gatewayCostUsd),
        hotelCostUsd: round2(label.hotelCostUsd),
        hopCostUsd: round2(label.hopCostUsd),
        doorHours: round2(scored.breakdown.doorHours),
        utils: round2(scored.utils),
        valueUsd: round2(scored.valueUsd),
        effectiveCostUsd: round2(scored.effectiveCostUsd),
        breakdown: scored.breakdown,
        labels: [],
      });
    }
  }

  rawResults.sort((a, b) => {
    const valDiff = b.valueUsd - a.valueUsd;
    if (Math.abs(valDiff) > EPS) {
      return valDiff;
    }
    const costDiff = a.totalCostUsd - b.totalCostUsd;
    if (Math.abs(costDiff) > EPS) {
      return costDiff;
    }
    return a.doorHours - b.doorHours;
  });

  const labeled = attachLabels(rawResults);
  return labeled.slice(0, maxResults);
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Classifies a candidate itinerary against established classic routes (CONTEXT.md §1, §7):
 * - 'classic_match': exact stop-set match with an established classic route
 * - 'reveal': information-revealing divergence (shares core cities while adding/dropping stops)
 * - 'unmatched': no established classic routes provided or zero overlap
 */
export function annotateClassicOverlap(
  solution: SolveResult,
  establishedRoutes?: readonly (readonly string[])[]
): ClassicOverlapAnnotation {
  if (establishedRoutes === undefined || establishedRoutes.length === 0) {
    return {
      kind: 'unmatched',
      jaccardOverlap: 0,
      addedCities: [],
      droppedCities: [],
      reason: 'No established classic route provided for comparison.',
    };
  }

  const solIdByNorm = new Map<string, string>();
  const solNormSet = new Set<string>();
  for (const s of solution.stops) {
    const normId = normalizeToken(s.cityId);
    solNormSet.add(normId);
    solIdByNorm.set(normId, s.cityId);
  }

  let bestRoute: readonly string[] | undefined;
  let bestJaccard = -1;
  let bestAdded: string[] = [];
  let bestDropped: string[] = [];

  for (const route of establishedRoutes) {
    if (route.length === 0) {
      continue;
    }
    const routeNormSet = new Set<string>();
    const routeOrigByNorm = new Map<string, string>();
    for (const member of route) {
      const n = normalizeToken(member);
      routeNormSet.add(n);
      routeOrigByNorm.set(n, member);
    }

    let intersection = 0;
    const added: string[] = [];
    const dropped: string[] = [];

    for (const normId of solNormSet) {
      if (routeNormSet.has(normId)) {
        intersection += 1;
      } else {
        added.push(solIdByNorm.get(normId) ?? normId);
      }
    }
    for (const normMember of routeNormSet) {
      if (!solNormSet.has(normMember)) {
        dropped.push(routeOrigByNorm.get(normMember) ?? normMember);
      }
    }

    const union = solNormSet.size + routeNormSet.size - intersection;
    const jaccard = union === 0 ? 0 : intersection / union;
    if (jaccard > bestJaccard) {
      bestJaccard = jaccard;
      bestRoute = route;
      bestAdded = added;
      bestDropped = dropped;
    }
  }

  if (bestRoute === undefined || bestJaccard <= 0) {
    return {
      kind: 'unmatched',
      jaccardOverlap: 0,
      addedCities: solution.stops.map((s) => s.cityId),
      droppedCities: [],
      reason: 'Zero overlap with established classic routes.',
    };
  }

  const roundedJaccard = Math.round(bestJaccard * 1000) / 1000;

  if (bestAdded.length === 0 && bestDropped.length === 0) {
    return {
      kind: 'classic_match',
      matchedClassicRoute: bestRoute,
      jaccardOverlap: 1,
      addedCities: [],
      droppedCities: [],
      reason: `Exact match with classic route (${bestRoute.join(' + ')}).`,
    };
  }

  const parts: string[] = [];
  if (bestAdded.length > 0) {
    parts.push(`adds ${bestAdded.join(', ')}`);
  }
  if (bestDropped.length > 0) {
    parts.push(`drops ${bestDropped.join(', ')}`);
  }

  return {
    kind: 'reveal',
    matchedClassicRoute: bestRoute,
    jaccardOverlap: roundedJaccard,
    addedCities: bestAdded,
    droppedCities: bestDropped,
    reason: `Reveal vs classic (${bestRoute.join(' + ')}): ${parts.join(' & ')} (Jaccard ${roundedJaccard.toFixed(2)}).`,
  };
}

function itineraryShapeSignature(sol: SolveResult): string {
  return sol.stops.map((s) => `${s.cityId}:${String(s.nights)}`).join('|');
}

function stopSetSignature(sol: SolveResult): string {
  return [...sol.stops].map((s) => s.cityId).sort().join('|');
}

/**
 * High-level DP solver entry point returning the top 3–4 ranked itineraries
 * (`topItineraries`) annotated with classic-overlap vs `reveal` divergences
 * (CONTEXT.md §1, §7). Prefers distinct stop-set shapes first, then fills with
 * distinct night allocations up to `topK` (default 4).
 */
export function solveTripDP(
  spec: TripSpec,
  graph: SolverGraph,
  options: DagDpOptions = {}
): TripDpResult {
  const topK = Math.max(1, options.topK ?? 4);
  const requestedMax = Math.max(options.maxResults ?? 25, topK);
  // Retrieve full Pareto candidate pool before selecting distinct stop-set winners so
  // night-split variations of the #1 stop-set cannot crowd out competing city shapes.
  const fullPool = solveDagDp(spec, graph, {
    ...options,
    maxResults: Number.MAX_SAFE_INTEGER,
  });
  const allSolutions = fullPool.slice(0, requestedMax);

  const picked: SolveResult[] = [];
  const seenStopSets = new Set<string>();
  const seenShapes = new Set<string>();

  // Pass 1: best itinerary per distinct stop set (maximizes choice diversity across top 3-4)
  for (const sol of fullPool) {
    if (picked.length >= topK) {
      break;
    }
    const setSig = stopSetSignature(sol);
    if (!seenStopSets.has(setSig)) {
      seenStopSets.add(setSig);
      seenShapes.add(itineraryShapeSignature(sol));
      picked.push(sol);
    }
  }

  // Pass 2: fill remaining topK slots with distinct night-allocation / ordering shapes
  if (picked.length < topK) {
    for (const sol of fullPool) {
      if (picked.length >= topK) {
        break;
      }
      const shapeSig = itineraryShapeSignature(sol);
      if (!seenShapes.has(shapeSig)) {
        seenShapes.add(shapeSig);
        picked.push(sol);
      }
    }
  }

  const topItineraries: RankedItinerary[] = picked.map((sol, idx) => ({
    ...sol,
    rank: idx + 1,
    divergence: annotateClassicOverlap(sol, spec.establishedRoutes),
  }));

  return {
    topItineraries,
    allSolutions,
  };
}

/**
 * Verifies all hard feasibility invariants for a candidate SolveResult.
 */
export function verifyItineraryInvariants(
  solution: SolveResult,
  spec: TripSpec,
  cities: readonly CityNode[]
): InvariantCheckResult {
  const violations: string[] = [];
  const cityById = new Map<string, CityNode>();
  for (const c of cities) {
    cityById.set(c.id, c);
  }

  const anchorSet = new Set<string>(spec.anchorIds);
  const mustIncludeSet = new Set<string>(spec.mustIncludeIds ?? []);
  const mustExcludeSet = new Set<string>(spec.mustExcludeIds ?? []);

  let sumNights = 0;
  const seen = new Set<string>();
  let extensionCount = 0;

  for (let i = 0; i < solution.stops.length; i += 1) {
    const stop = solution.stops[i];
    if (stop === undefined) {
      continue;
    }
    sumNights += stop.nights;

    if (seen.has(stop.cityId)) {
      violations.push(`Duplicate stop visited: ${stop.cityId}`);
    }
    seen.add(stop.cityId);

    if (mustExcludeSet.has(stop.cityId)) {
      violations.push(`Excluded city visited: ${stop.cityId}`);
    }

    const city = cityById.get(stop.cityId);
    if (city === undefined) {
      violations.push(`Unknown city in itinerary: ${stop.cityId}`);
    } else {
      const isAnchor = anchorSet.has(city.id) || (spec.anchorIds.length === 0 && city.isAnchor);
      const floor = effectiveMinNights(city, isAnchor, spec);
      if (stop.nights < floor) {
        violations.push(
          `Minimum nights floor violated for ${city.name}: ${String(stop.nights)} < ${String(floor)}`
        );
      }
      if (stop.nights > city.maxNights) {
        violations.push(
          `Maximum nights cap violated for ${city.name}: ${String(stop.nights)} > ${String(city.maxNights)}`
        );
      }
      if (!isAnchor) {
        extensionCount += 1;
      }
    }

    const expectedCheckOut = addDaysIso(stop.checkInDate, stop.nights);
    if (stop.checkOutDate !== expectedCheckOut) {
      violations.push(
        `Stop ${stop.cityName} date mismatch: ${stop.checkInDate} + ${String(stop.nights)}n !== ${stop.checkOutDate}`
      );
    }

    if (i === 0 && stop.checkInDate !== spec.startDate) {
      violations.push(
        `First stop check-in ${stop.checkInDate} !== spec.startDate ${spec.startDate}`
      );
    }

    if (i > 0) {
      const prev = solution.stops[i - 1];
      if (prev !== undefined && prev.checkOutDate !== stop.checkInDate) {
        violations.push(
          `Non-contiguous stop dates: ${prev.cityName} checks out ${prev.checkOutDate} vs ${stop.cityName} checks in ${stop.checkInDate}`
        );
      }
    }
  }

  if (sumNights !== spec.totalNights) {
    violations.push(
      `Total nights mismatch: sum(stops)=${String(sumNights)} !== spec.totalNights=${String(spec.totalNights)}`
    );
  }

  if (extensionCount > spec.maxExtensions) {
    violations.push(
      `Extension cap violated: ${String(extensionCount)} > ${String(spec.maxExtensions)}`
    );
  }

  for (const anchorId of anchorSet) {
    if (!seen.has(anchorId)) {
      violations.push(`Required anchor missing: ${anchorId}`);
    }
  }

  for (const reqId of mustIncludeSet) {
    if (!seen.has(reqId)) {
      violations.push(`Required mustInclude city missing: ${reqId}`);
    }
  }

  const expectedArcCount = Math.max(0, solution.stops.length - 1);
  if (solution.arcs.length !== expectedArcCount) {
    violations.push(
      `Arc count mismatch: ${String(solution.arcs.length)} !== ${String(expectedArcCount)}`
    );
  } else {
    for (let i = 0; i < solution.arcs.length; i += 1) {
      const arc = solution.arcs[i];
      const fromStop = solution.stops[i];
      const toStop = solution.stops[i + 1];
      if (arc === undefined || fromStop === undefined || toStop === undefined) {
        continue;
      }
      if (arc.fromId !== fromStop.cityId || arc.toId !== toStop.cityId) {
        violations.push(
          `Arc ${String(i)} endpoints (${arc.fromId}->${arc.toId}) do not match stops (${fromStop.cityId}->${toStop.cityId})`
        );
      }
      if (arc.date !== fromStop.checkOutDate) {
        violations.push(
          `Arc ${String(i)} date ${arc.date} does not match departure date ${fromStop.checkOutDate}`
        );
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
