import {
  classifyLegMode,
  doorToDoorHours,
  FLIGHT_SPEED_KMH,
  haversineKm,
  type GeoPoint,
} from './geometry.js';
import type { CityNode, DayTripArc } from './types.js';

/** Day-trip attachment radius (~75 miles = 121 km, CONTEXT.md §7 & §13) */
export const DAY_TRIP_MAX_DISTANCE_KM = 121;

export interface DayTripFilterOptions {
  /** Maximum one-way distance from anchor in km (default: 121 km / ~75 mi) */
  readonly maxDistanceKm?: number;
  /** Maximum one-way door-to-door hours (default: 2.75 h) */
  readonly maxOneWayDoorHours?: number;
}

export interface CorridorFilterOptions {
  /** Max perpendicular/corridor distance from anchor segment or nearest anchor (km). Default: 1200 */
  readonly maxCorridorDistanceKm?: number;
  /** Max estimated pure flight air time (hours) from nearest anchor for flight legs. Default: 2.5 */
  readonly maxFlightHours?: number;
  /** Max door-to-door transit hours from nearest anchor. Default: 5.0 */
  readonly maxDoorHours?: number;
  /** Max extension candidates retained. Default: 10 */
  readonly maxCandidates?: number;
}

export interface CorridorCandidate {
  readonly city: CityNode;
  readonly corridorDistanceKm: number;
  readonly nearestAnchorId: string;
  readonly nearestAnchorDistanceKm: number;
  readonly mode: 'ground' | 'flight';
  readonly estimatedFlightHours: number;
  readonly estimatedDoorHours: number;
  /** True when within DAY_TRIP_MAX_DISTANCE_KM (121 km / ~75 mi) of an anchor */
  readonly isDayTripCandidate: boolean;
  readonly recommendedAttachment: 'day_trip' | 'overnight_extension';
}

export type CorridorRejectionReason =
  | 'is_anchor'
  | 'corridor_too_far'
  | 'flight_too_long'
  | 'door_too_long'
  | 'capped';

export interface RejectedCorridorCandidate {
  readonly city: CityNode;
  readonly reason: CorridorRejectionReason;
  readonly corridorDistanceKm: number;
  readonly estimatedFlightHours: number;
  readonly estimatedDoorHours: number;
}

export interface CorridorFilterResult {
  readonly accepted: readonly CorridorCandidate[];
  readonly rejected: readonly RejectedCorridorCandidate[];
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function toUnitVector(p: GeoPoint): Vec3 {
  const lat = (p.lat * Math.PI) / 180;
  const lon = (p.lon * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: cosLat * Math.sin(lon),
    z: Math.sin(lat),
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/**
 * Shortest great-circle distance (km) from point P to the geodesic segment AB.
 */
export function pointToSegmentDistanceKm(
  point: GeoPoint,
  segA: GeoPoint,
  segB: GeoPoint
): number {
  const distA = haversineKm(point, segA);
  const distB = haversineKm(point, segB);
  const segLen = haversineKm(segA, segB);
  if (segLen < 1e-6) {
    return distA;
  }

  const va = toUnitVector(segA);
  const vb = toUnitVector(segB);
  const vp = toUnitVector(point);

  // Normal to great-circle plane containing A and B
  const n = cross(va, vb);
  const nLen = norm(n);
  if (nLen < 1e-12) {
    return Math.min(distA, distB);
  }
  const nUnit: Vec3 = { x: n.x / nLen, y: n.y / nLen, z: n.z / nLen };

  // Project vp onto the plane of AB
  const signedDist = dot(vp, nUnit);
  const projRaw: Vec3 = {
    x: vp.x - signedDist * nUnit.x,
    y: vp.y - signedDist * nUnit.y,
    z: vp.z - signedDist * nUnit.z,
  };
  const projLen = norm(projRaw);
  if (projLen < 1e-12) {
    return Math.min(distA, distB);
  }
  const proj: Vec3 = {
    x: projRaw.x / projLen,
    y: projRaw.y / projLen,
    z: projRaw.z / projLen,
  };

  // Check if projection lies between A and B along the minor arc
  const abAngle = Math.acos(Math.min(1, Math.max(-1, dot(va, vb))));
  const apAngle = Math.acos(Math.min(1, Math.max(-1, dot(va, proj))));
  const bpAngle = Math.acos(Math.min(1, Math.max(-1, dot(vb, proj))));

  if (apAngle + bpAngle <= abAngle + 1e-6) {
    const crossTrackRad = Math.asin(Math.min(1, Math.max(0, Math.abs(signedDist))));
    return crossTrackRad * 6371.0088;
  }

  return Math.min(distA, distB);
}

function minCorridorDistanceKm(
  candidate: CityNode,
  anchors: readonly CityNode[]
): number {
  if (anchors.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  if (anchors.length === 1) {
    const only = anchors[0];
    return only !== undefined ? haversineKm(candidate, only) : Number.POSITIVE_INFINITY;
  }
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < anchors.length; i += 1) {
    const ai = anchors[i];
    if (ai === undefined) {
      continue;
    }
    for (let j = i + 1; j < anchors.length; j += 1) {
      const aj = anchors[j];
      if (aj === undefined) {
        continue;
      }
      const d = pointToSegmentDistanceKm(candidate, ai, aj);
      if (d < best) {
        best = d;
      }
    }
  }
  return best;
}

/**
 * Prefilters candidate extension cities along the anchor corridor:
 *   - corridor distance <= 1200 km (default)
 *   - flight air time <= 2.5 h (for flight legs)
 *   - door-to-door time <= 5.0 h
 *   - capped at maxCandidates (default 10)
 */
export function prefilterCorridorCandidates(
  anchors: readonly CityNode[],
  candidates: readonly CityNode[],
  options: CorridorFilterOptions = {}
): CorridorFilterResult {
  const maxCorridorDistanceKm = options.maxCorridorDistanceKm ?? 1200;
  const maxFlightHours = options.maxFlightHours ?? 2.5;
  const maxDoorHours = options.maxDoorHours ?? 5.0;
  const maxCandidates = options.maxCandidates ?? 10;

  const anchorIds = new Set(anchors.map((a) => a.id));
  const passed: CorridorCandidate[] = [];
  const rejected: RejectedCorridorCandidate[] = [];

  for (const city of candidates) {
    if (anchorIds.has(city.id)) {
      rejected.push({
        city,
        reason: 'is_anchor',
        corridorDistanceKm: 0,
        estimatedFlightHours: 0,
        estimatedDoorHours: 0,
      });
      continue;
    }

    let nearestAnchor: CityNode | undefined;
    let nearestDistKm = Number.POSITIVE_INFINITY;
    for (const anchor of anchors) {
      const d = haversineKm(city, anchor);
      if (d < nearestDistKm) {
        nearestDistKm = d;
        nearestAnchor = anchor;
      }
    }

    if (nearestAnchor === undefined) {
      rejected.push({
        city,
        reason: 'corridor_too_far',
        corridorDistanceKm: Number.POSITIVE_INFINITY,
        estimatedFlightHours: Number.POSITIVE_INFINITY,
        estimatedDoorHours: Number.POSITIVE_INFINITY,
      });
      continue;
    }

    const corridorDistanceKm = minCorridorDistanceKm(city, anchors);
    const mode = classifyLegMode(nearestAnchor, city);
    const estimatedDoorHours = doorToDoorHours(nearestAnchor, city);
    const estimatedFlightHours = mode === 'flight' ? nearestDistKm / FLIGHT_SPEED_KMH : 0;

    if (corridorDistanceKm > maxCorridorDistanceKm) {
      rejected.push({
        city,
        reason: 'corridor_too_far',
        corridorDistanceKm,
        estimatedFlightHours,
        estimatedDoorHours,
      });
      continue;
    }

    if (mode === 'flight' && estimatedFlightHours > maxFlightHours) {
      rejected.push({
        city,
        reason: 'flight_too_long',
        corridorDistanceKm,
        estimatedFlightHours,
        estimatedDoorHours,
      });
      continue;
    }

    if (estimatedDoorHours > maxDoorHours) {
      rejected.push({
        city,
        reason: 'door_too_long',
        corridorDistanceKm,
        estimatedFlightHours,
        estimatedDoorHours,
      });
      continue;
    }

    const isDayTripCandidate = nearestDistKm <= DAY_TRIP_MAX_DISTANCE_KM;
    passed.push({
      city,
      corridorDistanceKm,
      nearestAnchorId: nearestAnchor.id,
      nearestAnchorDistanceKm: nearestDistKm,
      mode,
      estimatedFlightHours,
      estimatedDoorHours,
      isDayTripCandidate,
      recommendedAttachment: isDayTripCandidate ? 'day_trip' : 'overnight_extension',
    });
  }

  // Deterministic ranking: closest to corridor first, then higher qualityA, then city id
  passed.sort((a, b) => {
    const distDiff = a.corridorDistanceKm - b.corridorDistanceKm;
    if (Math.abs(distDiff) > 1e-6) {
      return distDiff;
    }
    const qualDiff = b.city.qualityA - a.city.qualityA;
    if (Math.abs(qualDiff) > 1e-6) {
      return qualDiff;
    }
    return a.city.id.localeCompare(b.city.id);
  });

  const accepted = passed.slice(0, maxCandidates);
  for (const extra of passed.slice(maxCandidates)) {
    rejected.push({
      city: extra.city,
      reason: 'capped',
      corridorDistanceKm: extra.corridorDistanceKm,
      estimatedFlightHours: extra.estimatedFlightHours,
      estimatedDoorHours: extra.estimatedDoorHours,
    });
  }

  return { accepted, rejected };
}

/**
 * Identifies 0-night day-trip arcs within <= 121 km (~75 mi) of any anchor city
 * (e.g., Suzhou from Shanghai, Delphi from Athens, Sintra from Lisbon).
 */
export function findDayTripArcs(
  anchors: readonly CityNode[],
  candidates: readonly CityNode[],
  options: DayTripFilterOptions = {}
): DayTripArc[] {
  const maxDistanceKm = options.maxDistanceKm ?? DAY_TRIP_MAX_DISTANCE_KM;
  const maxOneWayDoorHours = options.maxOneWayDoorHours ?? 2.75;
  const anchorIds = new Set(anchors.map((a) => a.id));
  const arcs: DayTripArc[] = [];

  for (const candidate of candidates) {
    if (anchorIds.has(candidate.id)) {
      continue;
    }

    let bestAnchor: CityNode | undefined;
    let bestDistKm = Number.POSITIVE_INFINITY;
    for (const anchor of anchors) {
      const d = haversineKm(anchor, candidate);
      if (d < bestDistKm) {
        bestDistKm = d;
        bestAnchor = anchor;
      }
    }

    if (bestAnchor === undefined || bestDistKm > maxDistanceKm) {
      continue;
    }

    const mode = classifyLegMode(bestAnchor, candidate);
    const oneWayDoorHours = doorToDoorHours(bestAnchor, candidate);
    if (oneWayDoorHours > maxOneWayDoorHours) {
      continue;
    }

    const arc: DayTripArc =
      candidate.truthStatus !== undefined
        ? {
            anchorCityId: bestAnchor.id,
            destinationCityId: candidate.id,
            destinationName: candidate.name,
            distanceKm: Math.round(bestDistKm * 10) / 10,
            oneWayDoorHours: Math.round(oneWayDoorHours * 100) / 100,
            roundTripDoorHours: Math.round(oneWayDoorHours * 2 * 100) / 100,
            nights: 0,
            mode,
            truthStatus: candidate.truthStatus,
          }
        : {
            anchorCityId: bestAnchor.id,
            destinationCityId: candidate.id,
            destinationName: candidate.name,
            distanceKm: Math.round(bestDistKm * 10) / 10,
            oneWayDoorHours: Math.round(oneWayDoorHours * 100) / 100,
            roundTripDoorHours: Math.round(oneWayDoorHours * 2 * 100) / 100,
            nights: 0,
            mode,
          };

    arcs.push(arc);
  }

  arcs.sort((a, b) => {
    const distDiff = a.distanceKm - b.distanceKm;
    if (Math.abs(distDiff) > 1e-6) {
      return distDiff;
    }
    return a.destinationCityId.localeCompare(b.destinationCityId);
  });

  return arcs;
}
