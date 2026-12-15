/**
 * Great-circle Haversine distance and door-to-door transit duration model.
 * Pure TypeScript (zero Node/DOM deps).
 */

export interface GeoPoint {
  readonly lat: number;
  readonly lon: number;
  readonly country?: string;
  readonly isIsland?: boolean;
}

export interface DoorToDoorOptions {
  readonly forceFlight?: boolean;
  readonly forceGround?: boolean;
}

export const EARTH_RADIUS_KM = 6371.0088;
export const GROUND_MAX_DISTANCE_KM = 483;
export const GROUND_SPEED_KMH = 72.4205; // 45 mph
export const FLIGHT_SPEED_KMH = 804.672; // 500 mph

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

export function classifyLegMode(
  from: GeoPoint,
  to: GeoPoint,
  options: DoorToDoorOptions = {}
): 'ground' | 'flight' {
  if (options.forceFlight === true) {
    return 'flight';
  }
  if (options.forceGround === true) {
    return 'ground';
  }
  const distKm = haversineKm(from, to);
  const isIslandOrSea = from.isIsland === true || to.isIsland === true;
  if (!isIslandOrSea && distKm <= GROUND_MAX_DISTANCE_KM) {
    return 'ground';
  }
  return 'flight';
}

/**
 * Estimated door-to-door transit hours between two cities:
 * - If overrideDurationHours is provided, returns it directly.
 * - Ground (<= 483 km and not sea/island flight): distKm / 72.4205 + 1.0  (45 mph + 1h)
 * - Flight (> 483 km or sea/island): distKm / 804.672 + (sameCountry ? 1.5 : 2.0) + 0.5
 */
export function doorToDoorHours(
  from: GeoPoint,
  to: GeoPoint,
  overrideDurationHours?: number,
  options: DoorToDoorOptions = {}
): number {
  if (overrideDurationHours !== undefined) {
    if (!Number.isFinite(overrideDurationHours) || overrideDurationHours < 0) {
      throw new RangeError(
        `doorToDoorHours: overrideDurationHours must be finite >= 0, received ${String(overrideDurationHours)}`
      );
    }
    return overrideDurationHours;
  }

  const distKm = haversineKm(from, to);
  if (distKm === 0) {
    return 0;
  }

  const mode = classifyLegMode(from, to, options);
  if (mode === 'ground') {
    return distKm / GROUND_SPEED_KMH + 1.0;
  }

  const sameCountry =
    from.country !== undefined &&
    to.country !== undefined &&
    from.country.trim().toLowerCase() === to.country.trim().toLowerCase();

  return distKm / FLIGHT_SPEED_KMH + (sameCountry ? 1.5 : 2.0) + 0.5;
}
