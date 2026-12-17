import {
  toDate,
  type ManagedPool,
  type QueryExecutor,
  type QueryResultRow,
} from './pool.js';
import type { JsonObject } from './types.js';

export type PriceMoneyTier = 'bookable' | 'modeled';
export type FlightStopsBucket = 'nonstop' | 'one_stop' | 'multi_stop';
export type HotelTierBand = 'budget' | 'mid' | 'upscale' | 'luxury';
export type CacheGapEntity = 'flight_arc' | 'hotel_stay' | 'excursion';

export type TieredGapReason =
  | 'no_coverage'
  | 'provider_cooldown'
  | 'portal_gated'
  | 'not_researched'
  | 'beyond_booking_window'
  | 'no_bookable_option'
  | 'login_wall'
  | 'unverified_date_slot'
  | 'unaligned_dates';

export const MAX_BATCH_CHUNK_SIZE = 500;
export const DEFAULT_MAX_FUTURE_SKEW_MS = 15 * 60 * 1000;
export const MAX_RAW_METADATA_BYTES = 2048;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IATA_RE = /^[A-Z]{3}$/;
const TIME_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
const RETRYABLE_PG_CODES = new Set(['40P01', '40001']);

export interface BatchUpsertOptions {
  /** Optional strict rejection threshold for future timestamps (in ms). When omitted, SQL CTE clamps observed_at <= NOW(). */
  readonly rejectFutureSkewBeyondMs?: number | undefined;
  /** When true, treats final write failure after retries as best-effort instead of throwing. */
  readonly bestEffort?: boolean | undefined;
}

export interface BatchUpsertResult {
  readonly affectedRows: number;
  readonly deduplicatedCount: number;
  readonly retries: number;
  readonly clampedFutureCount: number;
  readonly failed: boolean;
  readonly error?: string | undefined;
}

export interface FlightGapKeyParts {
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departLocalDate: string;
  readonly returnLocalDate?: string | null | undefined;
  readonly passengers?: number | undefined;
  readonly currencyCode?: string | undefined;
}

export interface HotelGapKeyParts {
  readonly citySlug: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly adults?: number | undefined;
  readonly tierBand?: HotelTierBand | undefined;
  readonly currencyCode?: string | undefined;
}

export interface ExcursionGapKeyParts {
  readonly citySlug: string;
  readonly excursionSlug: string;
  readonly currencyCode?: string | undefined;
}

export function buildCanonicalGapKey(
  entityType: 'flight_arc',
  parts: FlightGapKeyParts,
): string;
export function buildCanonicalGapKey(
  entityType: 'hotel_stay',
  parts: HotelGapKeyParts,
): string;
export function buildCanonicalGapKey(
  entityType: 'excursion',
  parts: ExcursionGapKeyParts,
): string;
export function buildCanonicalGapKey(
  entityType: CacheGapEntity,
  parts: FlightGapKeyParts | HotelGapKeyParts | ExcursionGapKeyParts,
): string {
  if (entityType === 'flight_arc') {
    const p = parts as FlightGapKeyParts;
    const origin = normalizeIata(p.originIata, 'originIata');
    const dest = normalizeIata(p.destinationIata, 'destinationIata');
    const depart = normalizeIsoDate(p.departLocalDate, 'departLocalDate');
    const ret =
      p.returnLocalDate !== undefined && p.returnLocalDate !== null
        ? normalizeIsoDate(p.returnLocalDate, 'returnLocalDate')
        : '0001-01-01';
    const pax = normalizePositiveInt(p.passengers ?? 2, 'passengers');
    const currency = normalizeCurrency(p.currencyCode);
    return `flight_arc:${origin}:${dest}:${depart}:${ret}:${pax}:${currency}`;
  }

  if (entityType === 'hotel_stay') {
    const p = parts as HotelGapKeyParts;
    const city = normalizeSlug(p.citySlug, 'citySlug');
    const checkIn = normalizeIsoDate(p.checkInDate, 'checkInDate');
    const checkOut = normalizeIsoDate(p.checkOutDate, 'checkOutDate');
    const adults = normalizePositiveInt(p.adults ?? 2, 'adults');
    const tierBand = normalizeTierBand(p.tierBand ?? 'mid');
    const currency = normalizeCurrency(p.currencyCode);
    return `hotel_stay:${city}:${checkIn}:${checkOut}:${adults}:${tierBand}:${currency}`;
  }

  const p = parts as ExcursionGapKeyParts;
  const city = normalizeSlug(p.citySlug, 'citySlug');
  const excursion = normalizeSlug(p.excursionSlug, 'excursionSlug');
  const currency = normalizeCurrency(p.currencyCode);
  return `excursion:${city}:${excursion}:${currency}`;
}

function normalizeIata(raw: string, fieldName: string): string {
  const code = raw.trim().toUpperCase();
  if (!IATA_RE.test(code)) {
    throw new RangeError(`Invalid ${fieldName} IATA code: "${raw}"`);
  }
  return code;
}

function normalizeCurrency(raw?: string): string {
  const code = (raw ?? 'USD').trim().toUpperCase();
  if (!IATA_RE.test(code)) {
    throw new RangeError(`Invalid currency_code: "${raw ?? ''}"`);
  }
  return code;
}

function normalizeIsoDate(raw: string, fieldName: string): string {
  const trimmed = raw.trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    throw new RangeError(`Invalid ${fieldName} ISO date (expected YYYY-MM-DD): "${raw}"`);
  }
  return trimmed;
}

function normalizeTime(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const m = TIME_RE.exec(trimmed);
  if (!m) {
    throw new RangeError(`Invalid arrival_local_time (expected HH:MM[:SS]): "${raw}"`);
  }
  return `${m[1]}:${m[2]}:${m[3] ?? '00'}`;
}

function normalizeSlug(raw: string, fieldName: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0) {
    throw new RangeError(`${fieldName} must be a non-empty string`);
  }
  return trimmed;
}

function normalizeNonEmpty(raw: string, fieldName: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new RangeError(`${fieldName} must be a non-empty string`);
  }
  return trimmed;
}

function normalizePositiveInt(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${fieldName} must be a positive integer, received ${String(value)}`);
  }
  return value;
}

function normalizeNonNegativeInt(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a non-negative integer, received ${String(value)}`);
  }
  return value;
}

function normalizeTierBand(value: string): HotelTierBand {
  if (value === 'budget' || value === 'mid' || value === 'upscale' || value === 'luxury') {
    return value;
  }
  throw new RangeError(`Invalid hotel tier_band: "${value}"`);
}

function normalizeStopsBucket(value: string): FlightStopsBucket {
  if (value === 'nonstop' || value === 'one_stop' || value === 'multi_stop') {
    return value;
  }
  throw new RangeError(`Invalid flight stops_bucket: "${value}"`);
}

function assertMetadataWithinCap(rawMetadata: JsonObject | undefined): JsonObject {
  const meta = rawMetadata ?? {};
  const byteLen = Buffer.byteLength(JSON.stringify(meta), 'utf8');
  if (byteLen > MAX_RAW_METADATA_BYTES) {
    throw new RangeError(
      `raw_metadata exceeds ${MAX_RAW_METADATA_BYTES} bytes (${byteLen} bytes)`,
    );
  }
  return meta;
}

function toTimestampDate(value: Date | string, fieldName: string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid timestamp for ${fieldName}: "${String(value)}"`);
  }
  return date;
}

function asciiCompare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function chunkArray<T>(items: readonly T[], size = MAX_BATCH_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function getPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') {
    return undefined;
  }
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

async function executeWithDeadlockRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2,
): Promise<{ result: T; retries: number }> {
  let retries = 0;
  while (true) {
    try {
      const result = await operation();
      return { result, retries };
    } catch (err: unknown) {
      const code = getPgErrorCode(err);
      if (code && RETRYABLE_PG_CODES.has(code) && retries < maxRetries) {
        retries += 1;
        const jitterMs = 50 + Math.floor(Math.random() * 101);
        await new Promise<void>((resolve) => setTimeout(resolve, jitterMs));
        continue;
      }
      throw err;
    }
  }
}

export function isEarlyArrivalTime(arrivalLocalTime: string | null): boolean {
  return arrivalLocalTime !== null && arrivalLocalTime < '06:00:00';
}

// ============================================================================
// Domain Models: Flights, Hotels, Excursions, Gaps, Cooldowns
// ============================================================================

export interface FlightCacheLookupKey {
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departLocalDate: string;
  readonly returnLocalDate?: string | null | undefined;
  readonly passengers?: number | undefined;
  readonly currencyCode?: string | undefined;
}

export interface CachedFlightArcRow {
  readonly moneyTier: PriceMoneyTier;
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departLocalDate: string;
  readonly arrivalLocalDate: string;
  readonly arrivalLocalTime: string | null;
  readonly earlyArrivalWarning: boolean;
  readonly returnLocalDate: string | null;
  readonly passengers: number;
  readonly stopsBucket: FlightStopsBucket;
  readonly stops: number | null;
  readonly durationMinutes: number | null;
  readonly totalCents: number;
  readonly currencyCode: string;
  readonly carrierCode: string | null;
  readonly taxInclusive: boolean;
  readonly deepLinkUrl: string | null;
  readonly source: string;
  readonly observedAt: Date;
  readonly staleAfterHours: number;
  readonly expiresAt: Date;
}

export interface UpsertFlightArcInput {
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departLocalDate: string;
  readonly arrivalLocalDate: string;
  readonly arrivalLocalTime?: string | null | undefined;
  readonly returnLocalDate?: string | null | undefined;
  readonly passengers?: number | undefined;
  readonly stopsBucket: FlightStopsBucket;
  readonly stops?: number | null | undefined;
  readonly durationMinutes?: number | null | undefined;
  readonly totalCents: number;
  readonly currencyCode?: string | undefined;
  readonly carrierCode?: string | null | undefined;
  readonly taxInclusive?: boolean | undefined;
  readonly deepLinkUrl?: string | null | undefined;
  readonly source: string;
  readonly providerOfferId?: string | null | undefined;
  readonly observedAt: Date | string;
  readonly staleAfterHours?: number | undefined;
  readonly rawMetadata?: JsonObject | undefined;
}

export interface HotelCacheLookupKey {
  readonly citySlug: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly adults?: number | undefined;
  readonly tierBand?: HotelTierBand | undefined;
  readonly currencyCode?: string | undefined;
}

export interface CachedHotelStayRow {
  readonly moneyTier: PriceMoneyTier;
  readonly citySlug: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nights: number;
  readonly adults: number;
  readonly tierBand: HotelTierBand;
  readonly propertyKey: string;
  readonly propertyName: string | null;
  readonly totalCents: number;
  readonly nightlyCents: number;
  readonly currencyCode: string;
  readonly isPrepaid: boolean;
  readonly isRefundable: boolean;
  readonly cardProgramTags: readonly string[];
  readonly hasCardProgram: boolean;
  readonly taxInclusive: boolean;
  readonly deepLinkUrl: string | null;
  readonly source: string;
  readonly observedAt: Date;
  readonly staleAfterHours: number;
  readonly expiresAt: Date;
}

export interface UpsertHotelStayInput {
  readonly citySlug: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly adults?: number | undefined;
  readonly tierBand?: HotelTierBand | undefined;
  readonly propertyKey: string;
  readonly propertyName?: string | null | undefined;
  readonly totalCents: number;
  readonly nightlyCents: number;
  readonly currencyCode?: string | undefined;
  readonly isPrepaid?: boolean | undefined;
  readonly isRefundable?: boolean | undefined;
  readonly cardProgramTags?: readonly string[] | undefined;
  readonly taxInclusive?: boolean | undefined;
  readonly deepLinkUrl?: string | null | undefined;
  readonly source: string;
  readonly observedAt: Date | string;
  readonly staleAfterHours?: number | undefined;
  readonly rawMetadata?: JsonObject | undefined;
}

export interface ExcursionCacheLookupKey {
  readonly citySlug: string;
  readonly excursionSlug?: string | null | undefined;
  readonly currencyCode?: string | undefined;
}

export interface CachedExcursionPriceRow {
  readonly moneyTier: PriceMoneyTier;
  readonly citySlug: string;
  readonly excursionSlug: string;
  readonly title: string;
  readonly forTwoCents: number;
  readonly currencyCode: string;
  readonly taxInclusive: boolean;
  readonly deepLinkUrl: string | null;
  readonly source: string;
  readonly observedAt: Date;
  readonly staleAfterHours: number;
  readonly expiresAt: Date;
}

export interface UpsertExcursionPriceInput {
  readonly citySlug: string;
  readonly excursionSlug: string;
  readonly title: string;
  readonly forTwoCents: number;
  readonly currencyCode?: string | undefined;
  readonly taxInclusive?: boolean | undefined;
  readonly deepLinkUrl?: string | null | undefined;
  readonly source: string;
  readonly observedAt: Date | string;
  readonly staleAfterHours?: number | undefined;
}

export interface PriceGapLookupKey {
  readonly entityType: CacheGapEntity;
  readonly lookupKey: string;
}

export interface CachedPriceGapRow {
  readonly entityType: CacheGapEntity;
  readonly lookupKey: string;
  readonly source: string;
  readonly gapReason: TieredGapReason;
  readonly detail: string | null;
  readonly observedAt: Date;
  readonly expiresAt: Date;
}

export interface UpsertPriceGapInput {
  readonly entityType: CacheGapEntity;
  readonly lookupKey: string;
  readonly source: string;
  readonly gapReason: TieredGapReason;
  readonly detail?: string | null | undefined;
  readonly observedAt?: Date | string | undefined;
  readonly expiresAt: Date | string;
}

export interface ProviderCooldownRow {
  readonly providerId: string;
  readonly httpStatus: number;
  readonly cooldownUntil: Date;
  readonly consecutiveHits: number;
  readonly lastError: string | null;
  readonly updatedAt: Date;
}

export interface UpsertProviderCooldownInput {
  readonly providerId: string;
  readonly httpStatus?: number | undefined;
  readonly cooldownUntil: Date | string;
  readonly lastError?: string | null | undefined;
}

export interface Stage0CacheQuery {
  readonly flightKeys: readonly FlightCacheLookupKey[];
  readonly hotelKeys: readonly HotelCacheLookupKey[];
  readonly gapKeys: readonly PriceGapLookupKey[];
  readonly includeModeled?: boolean | undefined;
}

export interface Stage0CacheSnapshot {
  readonly bookableFlights: readonly CachedFlightArcRow[];
  readonly modeledFlights: readonly CachedFlightArcRow[];
  readonly bookableHotels: readonly CachedHotelStayRow[];
  readonly modeledHotels: readonly CachedHotelStayRow[];
  readonly activeGaps: readonly CachedPriceGapRow[];
  readonly cooldowns: readonly ProviderCooldownRow[];
}

// ============================================================================
// Raw SQL Row Mappers
// ============================================================================

interface RawFlightRow extends QueryResultRow {
  origin_iata: string;
  destination_iata: string;
  depart_local_date: string;
  arrival_local_date: string;
  arrival_local_time: string | null;
  return_local_date: string | null;
  passengers: number;
  stops_bucket: FlightStopsBucket;
  stops: number | null;
  duration_minutes: number | null;
  total_cents: number;
  currency_code: string;
  carrier_code: string | null;
  tax_inclusive: boolean;
  deep_link_url: string | null;
  source: string;
  observed_at: Date | string;
  stale_after_hours: number;
  expires_at: Date | string;
}

interface RawHotelRow extends QueryResultRow {
  city_slug: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  adults: number;
  tier_band: HotelTierBand;
  property_key: string;
  property_name: string | null;
  total_cents: number;
  nightly_cents: number;
  currency_code: string;
  is_prepaid: boolean;
  is_refundable: boolean;
  card_program_tags: readonly string[];
  has_card_program: boolean;
  tax_inclusive: boolean;
  deep_link_url: string | null;
  source: string;
  observed_at: Date | string;
  stale_after_hours: number;
  expires_at: Date | string;
}

interface RawExcursionRow extends QueryResultRow {
  city_slug: string;
  excursion_slug: string;
  title: string;
  for_two_cents: number;
  currency_code: string;
  tax_inclusive: boolean;
  deep_link_url: string | null;
  source: string;
  observed_at: Date | string;
  stale_after_hours: number;
  expires_at: Date | string;
}

interface RawGapRow extends QueryResultRow {
  entity_type: CacheGapEntity;
  lookup_key: string;
  source: string;
  gap_reason: TieredGapReason;
  detail: string | null;
  observed_at: Date | string;
  expires_at: Date | string;
}

interface RawCooldownRow extends QueryResultRow {
  provider_id: string;
  http_status: number;
  cooldown_until: Date | string;
  consecutive_hits: number;
  last_error: string | null;
  updated_at: Date | string;
}

function mapFlightRow(row: RawFlightRow, moneyTier: PriceMoneyTier): CachedFlightArcRow {
  const arrivalLocalTime = row.arrival_local_time ?? null;
  return {
    moneyTier,
    originIata: row.origin_iata,
    destinationIata: row.destination_iata,
    departLocalDate: row.depart_local_date,
    arrivalLocalDate: row.arrival_local_date,
    arrivalLocalTime,
    earlyArrivalWarning: isEarlyArrivalTime(arrivalLocalTime),
    returnLocalDate: row.return_local_date ?? null,
    passengers: Number(row.passengers),
    stopsBucket: row.stops_bucket,
    stops: row.stops !== null ? Number(row.stops) : null,
    durationMinutes: row.duration_minutes !== null ? Number(row.duration_minutes) : null,
    totalCents: Number(row.total_cents),
    currencyCode: row.currency_code,
    carrierCode: row.carrier_code,
    taxInclusive: Boolean(row.tax_inclusive),
    deepLinkUrl: row.deep_link_url,
    source: row.source,
    observedAt: toDate(row.observed_at),
    staleAfterHours: Number(row.stale_after_hours),
    expiresAt: toDate(row.expires_at),
  };
}

function mapHotelRow(row: RawHotelRow, moneyTier: PriceMoneyTier): CachedHotelStayRow {
  return {
    moneyTier,
    citySlug: row.city_slug,
    checkInDate: row.check_in_date,
    checkOutDate: row.check_out_date,
    nights: Number(row.nights),
    adults: Number(row.adults),
    tierBand: row.tier_band,
    propertyKey: row.property_key,
    propertyName: row.property_name,
    totalCents: Number(row.total_cents),
    nightlyCents: Number(row.nightly_cents),
    currencyCode: row.currency_code,
    isPrepaid: Boolean(row.is_prepaid),
    isRefundable: Boolean(row.is_refundable),
    cardProgramTags: Array.isArray(row.card_program_tags) ? [...row.card_program_tags] : [],
    hasCardProgram: Boolean(row.has_card_program),
    taxInclusive: Boolean(row.tax_inclusive),
    deepLinkUrl: row.deep_link_url,
    source: row.source,
    observedAt: toDate(row.observed_at),
    staleAfterHours: Number(row.stale_after_hours),
    expiresAt: toDate(row.expires_at),
  };
}

function mapExcursionRow(
  row: RawExcursionRow,
  moneyTier: PriceMoneyTier,
): CachedExcursionPriceRow {
  return {
    moneyTier,
    citySlug: row.city_slug,
    excursionSlug: row.excursion_slug,
    title: row.title,
    forTwoCents: Number(row.for_two_cents),
    currencyCode: row.currency_code,
    taxInclusive: Boolean(row.tax_inclusive),
    deepLinkUrl: row.deep_link_url,
    source: row.source,
    observedAt: toDate(row.observed_at),
    staleAfterHours: Number(row.stale_after_hours),
    expiresAt: toDate(row.expires_at),
  };
}

function mapGapRow(row: RawGapRow): CachedPriceGapRow {
  return {
    entityType: row.entity_type,
    lookupKey: row.lookup_key,
    source: row.source,
    gapReason: row.gap_reason,
    detail: row.detail,
    observedAt: toDate(row.observed_at),
    expiresAt: toDate(row.expires_at),
  };
}

function mapCooldownRow(row: RawCooldownRow): ProviderCooldownRow {
  return {
    providerId: row.provider_id,
    httpStatus: Number(row.http_status),
    cooldownUntil: toDate(row.cooldown_until),
    consecutiveHits: Number(row.consecutive_hits),
    lastError: row.last_error,
    updatedAt: toDate(row.updated_at),
  };
}

// ============================================================================
// Flight Reads & Upserts (Hardcoded Bookable vs Modeled Literals)
// ============================================================================

function serializeFlightKeys(keys: readonly FlightCacheLookupKey[]): string {
  const normalized = keys.map((k) => ({
    origin_iata: normalizeIata(k.originIata, 'originIata'),
    destination_iata: normalizeIata(k.destinationIata, 'destinationIata'),
    depart_local_date: normalizeIsoDate(k.departLocalDate, 'departLocalDate'),
    return_local_date:
      k.returnLocalDate !== undefined && k.returnLocalDate !== null
        ? normalizeIsoDate(k.returnLocalDate, 'returnLocalDate')
        : null,
    passengers: normalizePositiveInt(k.passengers ?? 2, 'passengers'),
    currency_code: normalizeCurrency(k.currencyCode),
  }));
  return JSON.stringify(normalized);
}

const READ_BOOKABLE_FLIGHTS_SQL = `
SELECT
  f.origin_iata,
  f.destination_iata,
  to_char(f.depart_local_date, 'YYYY-MM-DD') AS depart_local_date,
  to_char(f.arrival_local_date, 'YYYY-MM-DD') AS arrival_local_date,
  to_char(f.arrival_local_time, 'HH24:MI:SS') AS arrival_local_time,
  to_char(f.return_local_date, 'YYYY-MM-DD') AS return_local_date,
  f.passengers,
  f.stops_bucket,
  f.stops,
  f.duration_minutes,
  f.total_cents,
  f.currency_code,
  f.carrier_code,
  f.tax_inclusive,
  f.deep_link_url,
  f.source,
  f.observed_at,
  f.stale_after_hours,
  f.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  origin_iata TEXT,
  destination_iata TEXT,
  depart_local_date DATE,
  return_local_date DATE,
  passengers SMALLINT,
  currency_code TEXT
)
CROSS JOIN UNNEST(ARRAY['nonstop', 'one_stop', 'multi_stop']::flight_stops_bucket[]) AS sb(stops_bucket)
CROSS JOIN LATERAL (
  SELECT fc.*
  FROM flight_arc_cache fc
  WHERE fc.money_tier = 'bookable'
    AND fc.origin_iata = k.origin_iata
    AND fc.destination_iata = k.destination_iata
    AND fc.depart_local_date = k.depart_local_date
    AND fc.return_date_key = COALESCE(k.return_local_date, DATE '0001-01-01')
    AND fc.passengers = k.passengers
    AND fc.currency_code = k.currency_code
    AND fc.stops_bucket = sb.stops_bucket
    AND fc.expires_at > NOW()
  ORDER BY fc.total_cents ASC
  LIMIT 1
) AS f`;

const READ_MODELED_FLIGHTS_SQL = `
SELECT
  f.origin_iata,
  f.destination_iata,
  to_char(f.depart_local_date, 'YYYY-MM-DD') AS depart_local_date,
  to_char(f.arrival_local_date, 'YYYY-MM-DD') AS arrival_local_date,
  to_char(f.arrival_local_time, 'HH24:MI:SS') AS arrival_local_time,
  to_char(f.return_local_date, 'YYYY-MM-DD') AS return_local_date,
  f.passengers,
  f.stops_bucket,
  f.stops,
  f.duration_minutes,
  f.total_cents,
  f.currency_code,
  f.carrier_code,
  f.tax_inclusive,
  f.deep_link_url,
  f.source,
  f.observed_at,
  f.stale_after_hours,
  f.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  origin_iata TEXT,
  destination_iata TEXT,
  depart_local_date DATE,
  return_local_date DATE,
  passengers SMALLINT,
  currency_code TEXT
)
CROSS JOIN UNNEST(ARRAY['nonstop', 'one_stop', 'multi_stop']::flight_stops_bucket[]) AS sb(stops_bucket)
CROSS JOIN LATERAL (
  SELECT fc.*
  FROM flight_arc_cache fc
  WHERE fc.money_tier = 'modeled'
    AND fc.origin_iata = k.origin_iata
    AND fc.destination_iata = k.destination_iata
    AND fc.depart_local_date = k.depart_local_date
    AND fc.return_date_key = COALESCE(k.return_local_date, DATE '0001-01-01')
    AND fc.passengers = k.passengers
    AND fc.currency_code = k.currency_code
    AND fc.stops_bucket = sb.stops_bucket
    AND fc.expires_at > NOW()
  ORDER BY fc.total_cents ASC
  LIMIT 1
) AS f`;

export interface CachedWindowFlightArcRow extends CachedFlightArcRow {
  readonly requestedDepartLocalDate: string;
  readonly requestedReturnLocalDate: string | null;
  readonly requestedPassengers: number;
  readonly scaledTotalCents: number;
}

const READ_MODELED_FLIGHTS_WINDOW_SQL = `
SELECT
  to_char(k.depart_local_date, 'YYYY-MM-DD') AS requested_depart_local_date,
  to_char(k.return_local_date, 'YYYY-MM-DD') AS requested_return_local_date,
  GREATEST(COALESCE(k.passengers, 1), 1)::int AS requested_passengers,
  f.origin_iata,
  f.destination_iata,
  to_char(f.depart_local_date, 'YYYY-MM-DD') AS depart_local_date,
  to_char(f.arrival_local_date, 'YYYY-MM-DD') AS arrival_local_date,
  to_char(f.arrival_local_time, 'HH24:MI:SS') AS arrival_local_time,
  to_char(f.return_local_date, 'YYYY-MM-DD') AS return_local_date,
  f.passengers,
  f.stops_bucket,
  f.stops,
  f.duration_minutes,
  f.total_cents,
  f.currency_code,
  f.carrier_code,
  f.tax_inclusive,
  f.deep_link_url,
  f.source,
  f.observed_at,
  f.stale_after_hours,
  f.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  origin_iata TEXT,
  destination_iata TEXT,
  depart_local_date DATE,
  return_local_date DATE,
  passengers SMALLINT,
  currency_code TEXT
)
CROSS JOIN LATERAL (
  SELECT fc.*
  FROM flight_arc_cache fc
  WHERE fc.money_tier = 'modeled'
    AND fc.origin_iata = k.origin_iata
    AND fc.destination_iata = k.destination_iata
    AND fc.depart_local_date >= date_trunc('month', k.depart_local_date)::date
    AND fc.depart_local_date < (date_trunc('month', k.depart_local_date) + INTERVAL '1 month')::date
    AND (
      (k.return_local_date IS NULL AND fc.return_local_date IS NULL)
      OR (k.return_local_date IS NOT NULL AND fc.return_local_date IS NOT NULL)
    )
    AND fc.currency_code = k.currency_code
    AND fc.expires_at > NOW()
  ORDER BY ABS(fc.depart_local_date - k.depart_local_date) ASC,
           (fc.total_cents::numeric / GREATEST(fc.passengers, 1)) ASC
  LIMIT 1
) AS f`;

export async function readFreshBookableFlights(
  db: QueryExecutor,
  keys: readonly FlightCacheLookupKey[],
): Promise<CachedFlightArcRow[]> {
  if (keys.length === 0) return [];
  const out: CachedFlightArcRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const res = await db.query<RawFlightRow>(READ_BOOKABLE_FLIGHTS_SQL, [
      serializeFlightKeys(chunk),
    ]);
    for (const row of res.rows) {
      out.push(mapFlightRow(row, 'bookable'));
    }
  }
  return out;
}

export async function readFreshModeledFlights(
  db: QueryExecutor,
  keys: readonly FlightCacheLookupKey[],
): Promise<CachedFlightArcRow[]> {
  if (keys.length === 0) return [];
  const out: CachedFlightArcRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const res = await db.query<RawFlightRow>(READ_MODELED_FLIGHTS_SQL, [
      serializeFlightKeys(chunk),
    ]);
    for (const row of res.rows) {
      out.push(mapFlightRow(row, 'modeled'));
    }
  }
  return out;
}

/**
 * Month-window lookup restricted strictly to `money_tier = 'modeled'` (never promotes or touches `'bookable'`).
 * Matches cached/pre-warmed leads within the same calendar month with matching roundtrip/one-way polarity,
 * choosing the closest departure date and scaling per-pax cents to the requested passenger count.
 */
export async function readFreshModeledFlightsInWindow(
  db: QueryExecutor,
  keys: readonly FlightCacheLookupKey[],
): Promise<CachedWindowFlightArcRow[]> {
  if (keys.length === 0) return [];
  const out: CachedWindowFlightArcRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const res = await db.query<
      RawFlightRow & {
        requested_depart_local_date: string;
        requested_return_local_date: string | null;
        requested_passengers: number;
      }
    >(READ_MODELED_FLIGHTS_WINDOW_SQL, [serializeFlightKeys(chunk)]);
    for (const row of res.rows) {
      const base = mapFlightRow(row, 'modeled');
      const reqPax = Math.max(1, Number(row.requested_passengers ?? base.passengers ?? 1));
      const basePax = Math.max(1, base.passengers);
      const scaledTotalCents =
        basePax === reqPax
          ? base.totalCents
          : Math.round((base.totalCents / basePax) * reqPax);
      out.push({
        ...base,
        requestedDepartLocalDate: row.requested_depart_local_date,
        requestedReturnLocalDate: row.requested_return_local_date ?? null,
        requestedPassengers: reqPax,
        scaledTotalCents,
      });
    }
  }
  return out;
}

interface NormalizedFlightPayload {
  readonly conflictKey: string;
  readonly observedMs: number;
  readonly totalCents: number;
  readonly payload: {
    readonly origin_iata: string;
    readonly destination_iata: string;
    readonly depart_local_date: string;
    readonly arrival_local_date: string;
    readonly arrival_local_time: string | null;
    readonly return_local_date: string | null;
    readonly passengers: number;
    readonly stops_bucket: FlightStopsBucket;
    readonly stops: number | null;
    readonly duration_minutes: number | null;
    readonly total_cents: number;
    readonly currency_code: string;
    readonly carrier_code: string | null;
    readonly tax_inclusive: boolean;
    readonly deep_link_url: string | null;
    readonly source: string;
    readonly provider_offer_id: string | null;
    readonly gap_lookup_key: string;
    readonly observed_at: string;
    readonly stale_after_hours: number;
    readonly raw_metadata: JsonObject;
  };
}

function prepareFlightsBatch(
  rows: readonly UpsertFlightArcInput[],
  tier: PriceMoneyTier,
  options: BatchUpsertOptions = {},
): { items: NormalizedFlightPayload[]; deduplicatedCount: number; clampedFutureCount: number } {
  const nowMs = Date.now();
  const deduped = new Map<string, NormalizedFlightPayload>();
  let clampedFutureCount = 0;

  for (const row of rows) {
    const origin = normalizeIata(row.originIata, 'originIata');
    const dest = normalizeIata(row.destinationIata, 'destinationIata');
    const depart = normalizeIsoDate(row.departLocalDate, 'departLocalDate');
    const arrival = normalizeIsoDate(row.arrivalLocalDate, 'arrivalLocalDate');
    if (arrival < depart) {
      throw new RangeError(
        `arrivalLocalDate (${arrival}) cannot precede departLocalDate (${depart})`,
      );
    }
    const returnDate =
      row.returnLocalDate !== undefined && row.returnLocalDate !== null
        ? normalizeIsoDate(row.returnLocalDate, 'returnLocalDate')
        : null;
    if (returnDate !== null && returnDate < arrival) {
      throw new RangeError(
        `returnLocalDate (${returnDate}) cannot precede arrivalLocalDate (${arrival})`,
      );
    }
    const passengers = normalizePositiveInt(row.passengers ?? 2, 'passengers');
    const stopsBucket = normalizeStopsBucket(row.stopsBucket);
    const totalCents = normalizeNonNegativeInt(row.totalCents, 'totalCents');
    const currency = normalizeCurrency(row.currencyCode);
    const source = normalizeNonEmpty(row.source, 'source');
    const observedDate = toTimestampDate(row.observedAt, 'observedAt');
    const observedMs = observedDate.getTime();

    if (observedMs > nowMs) {
      if (
        options.rejectFutureSkewBeyondMs !== undefined &&
        observedMs - nowMs > options.rejectFutureSkewBeyondMs
      ) {
        throw new RangeError(
          `observedAt (${observedDate.toISOString()}) exceeds max future skew of ${options.rejectFutureSkewBeyondMs}ms`,
        );
      }
      clampedFutureCount += 1;
    }

    const taxInclusive = tier === 'bookable' ? true : Boolean(row.taxInclusive ?? false);
    if (tier === 'bookable' && row.taxInclusive === false) {
      throw new RangeError('Bookable flight arc requires taxInclusive = true');
    }
    const deepLinkUrl =
      row.deepLinkUrl !== undefined && row.deepLinkUrl !== null
        ? row.deepLinkUrl.trim()
        : null;
    if (tier === 'bookable' && (!deepLinkUrl || deepLinkUrl.length === 0)) {
      throw new RangeError('Bookable flight arc requires non-empty deepLinkUrl');
    }

    const rawTtl = normalizePositiveInt(row.staleAfterHours ?? (tier === 'bookable' ? 1 : 24), 'staleAfterHours');
    const staleAfterHours = tier === 'bookable' ? Math.min(rawTtl, 1) : rawTtl;
    const rawMetadata = assertMetadataWithinCap(row.rawMetadata);
    const returnKey = returnDate ?? '0001-01-01';
    const conflictKey = `${origin}\u0000${dest}\u0000${depart}\u0000${returnKey}\u0000${String(passengers).padStart(4, '0')}\u0000${currency}\u0000${stopsBucket}\u0000${source}`;

    const candidate: NormalizedFlightPayload = {
      conflictKey,
      observedMs,
      totalCents,
      payload: {
        origin_iata: origin,
        destination_iata: dest,
        depart_local_date: depart,
        arrival_local_date: arrival,
        arrival_local_time: normalizeTime(row.arrivalLocalTime),
        return_local_date: returnDate,
        passengers,
        stops_bucket: stopsBucket,
        stops: row.stops ?? null,
        duration_minutes: row.durationMinutes ?? null,
        total_cents: totalCents,
        currency_code: currency,
        carrier_code: row.carrierCode ? row.carrierCode.trim().slice(0, 8) : null,
        tax_inclusive: taxInclusive,
        deep_link_url: deepLinkUrl,
        source,
        provider_offer_id: row.providerOfferId ?? null,
        gap_lookup_key: buildCanonicalGapKey('flight_arc', {
          originIata: origin,
          destinationIata: dest,
          departLocalDate: depart,
          returnLocalDate: returnDate,
          passengers,
          currencyCode: currency,
        }),
        observed_at: observedDate.toISOString(),
        stale_after_hours: staleAfterHours,
        raw_metadata: rawMetadata,
      },
    };

    const existing = deduped.get(conflictKey);
    if (
      !existing ||
      candidate.observedMs > existing.observedMs ||
      (candidate.observedMs === existing.observedMs && candidate.totalCents < existing.totalCents)
    ) {
      deduped.set(conflictKey, candidate);
    }
  }

  const items = Array.from(deduped.values()).sort((a, b) =>
    asciiCompare(a.conflictKey, b.conflictKey),
  );
  return {
    items,
    deduplicatedCount: rows.length - items.length,
    clampedFutureCount,
  };
}

const UPSERT_BOOKABLE_FLIGHTS_SQL = `
WITH normalized AS (
  SELECT
    t.origin_iata,
    t.destination_iata,
    t.depart_local_date,
    t.arrival_local_date,
    t.arrival_local_time,
    t.return_local_date,
    t.passengers,
    t.stops_bucket::flight_stops_bucket AS stops_bucket,
    t.stops,
    t.duration_minutes,
    t.total_cents,
    t.currency_code,
    t.carrier_code,
    t.deep_link_url,
    t.source,
    t.provider_offer_id,
    t.gap_lookup_key,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    LEAST(t.stale_after_hours, 1) AS effective_ttl_hours,
    COALESCE(t.raw_metadata, '{}'::jsonb) AS raw_metadata
  FROM jsonb_to_recordset($1::jsonb) AS t(
    origin_iata TEXT,
    destination_iata TEXT,
    depart_local_date DATE,
    arrival_local_date DATE,
    arrival_local_time TIME,
    return_local_date DATE,
    passengers SMALLINT,
    stops_bucket TEXT,
    stops SMALLINT,
    duration_minutes INTEGER,
    total_cents INTEGER,
    currency_code TEXT,
    carrier_code TEXT,
    deep_link_url TEXT,
    source TEXT,
    provider_offer_id TEXT,
    gap_lookup_key TEXT,
    observed_at TIMESTAMPTZ,
    stale_after_hours INTEGER,
    raw_metadata JSONB
  )
),
upserted AS (
  INSERT INTO flight_arc_cache (
    money_tier, origin_iata, destination_iata, depart_local_date,
    arrival_local_date, arrival_local_time, return_local_date,
    passengers, stops_bucket, stops, duration_minutes, total_cents,
    currency_code, carrier_code, tax_inclusive, deep_link_url,
    source, provider_offer_id, observed_at, cached_at,
    stale_after_hours, expires_at, raw_metadata
  )
  SELECT
    'bookable'::price_money_tier,
    n.origin_iata,
    n.destination_iata,
    n.depart_local_date,
    n.arrival_local_date,
    n.arrival_local_time,
    n.return_local_date,
    n.passengers,
    n.stops_bucket,
    n.stops,
    n.duration_minutes,
    n.total_cents,
    n.currency_code,
    n.carrier_code,
    TRUE,
    n.deep_link_url,
    n.source,
    n.provider_offer_id,
    n.effective_observed_at,
    NOW(),
    n.effective_ttl_hours,
    n.effective_observed_at + make_interval(hours => n.effective_ttl_hours),
    n.raw_metadata
  FROM normalized n
  WHERE n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
  ON CONFLICT (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, source
  )
  WHERE money_tier = 'bookable'
  DO UPDATE SET
    arrival_local_date = EXCLUDED.arrival_local_date,
    arrival_local_time = EXCLUDED.arrival_local_time,
    stops = EXCLUDED.stops,
    duration_minutes = EXCLUDED.duration_minutes,
    total_cents = EXCLUDED.total_cents,
    carrier_code = EXCLUDED.carrier_code,
    deep_link_url = EXCLUDED.deep_link_url,
    provider_offer_id = EXCLUDED.provider_offer_id,
    observed_at = EXCLUDED.observed_at,
    cached_at = EXCLUDED.cached_at,
    stale_after_hours = EXCLUDED.stale_after_hours,
    expires_at = EXCLUDED.expires_at,
    raw_metadata = EXCLUDED.raw_metadata
  WHERE EXCLUDED.observed_at >= flight_arc_cache.observed_at
  RETURNING source
),
cleared_gaps AS (
  DELETE FROM price_gap_cache g
  USING normalized n
  WHERE g.entity_type = 'flight_arc'
    AND g.lookup_key = n.gap_lookup_key
    AND g.source = n.source
    AND n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

const UPSERT_MODELED_FLIGHTS_SQL = `
WITH normalized AS (
  SELECT
    t.origin_iata,
    t.destination_iata,
    t.depart_local_date,
    t.arrival_local_date,
    t.arrival_local_time,
    t.return_local_date,
    t.passengers,
    t.stops_bucket::flight_stops_bucket AS stops_bucket,
    t.stops,
    t.duration_minutes,
    t.total_cents,
    t.currency_code,
    t.carrier_code,
    t.tax_inclusive,
    t.deep_link_url,
    t.source,
    t.provider_offer_id,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    GREATEST(1, t.stale_after_hours) AS effective_ttl_hours,
    COALESCE(t.raw_metadata, '{}'::jsonb) AS raw_metadata
  FROM jsonb_to_recordset($1::jsonb) AS t(
    origin_iata TEXT,
    destination_iata TEXT,
    depart_local_date DATE,
    arrival_local_date DATE,
    arrival_local_time TIME,
    return_local_date DATE,
    passengers SMALLINT,
    stops_bucket TEXT,
    stops SMALLINT,
    duration_minutes INTEGER,
    total_cents INTEGER,
    currency_code TEXT,
    carrier_code TEXT,
    tax_inclusive BOOLEAN,
    deep_link_url TEXT,
    source TEXT,
    provider_offer_id TEXT,
    observed_at TIMESTAMPTZ,
    stale_after_hours INTEGER,
    raw_metadata JSONB
  )
),
upserted AS (
  INSERT INTO flight_arc_cache (
    money_tier, origin_iata, destination_iata, depart_local_date,
    arrival_local_date, arrival_local_time, return_local_date,
    passengers, stops_bucket, stops, duration_minutes, total_cents,
    currency_code, carrier_code, tax_inclusive, deep_link_url,
    source, provider_offer_id, observed_at, cached_at,
    stale_after_hours, expires_at, raw_metadata
  )
  SELECT
    'modeled'::price_money_tier,
    n.origin_iata,
    n.destination_iata,
    n.depart_local_date,
    n.arrival_local_date,
    n.arrival_local_time,
    n.return_local_date,
    n.passengers,
    n.stops_bucket,
    n.stops,
    n.duration_minutes,
    n.total_cents,
    n.currency_code,
    n.carrier_code,
    COALESCE(n.tax_inclusive, FALSE),
    n.deep_link_url,
    n.source,
    n.provider_offer_id,
    n.effective_observed_at,
    NOW(),
    n.effective_ttl_hours,
    n.effective_observed_at + make_interval(hours => n.effective_ttl_hours),
    n.raw_metadata
  FROM normalized n
  WHERE n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
  ON CONFLICT (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, source
  )
  WHERE money_tier = 'modeled'
  DO UPDATE SET
    arrival_local_date = EXCLUDED.arrival_local_date,
    arrival_local_time = EXCLUDED.arrival_local_time,
    stops = EXCLUDED.stops,
    duration_minutes = EXCLUDED.duration_minutes,
    total_cents = EXCLUDED.total_cents,
    carrier_code = EXCLUDED.carrier_code,
    tax_inclusive = EXCLUDED.tax_inclusive,
    deep_link_url = EXCLUDED.deep_link_url,
    provider_offer_id = EXCLUDED.provider_offer_id,
    observed_at = EXCLUDED.observed_at,
    cached_at = EXCLUDED.cached_at,
    stale_after_hours = EXCLUDED.stale_after_hours,
    expires_at = EXCLUDED.expires_at,
    raw_metadata = EXCLUDED.raw_metadata
  WHERE EXCLUDED.observed_at >= flight_arc_cache.observed_at
  RETURNING source
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

async function runChunkedUpsert(
  db: QueryExecutor,
  sql: string,
  payloads: readonly unknown[],
  deduplicatedCount: number,
  clampedFutureCount: number,
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  if (payloads.length === 0) {
    return {
      affectedRows: 0,
      deduplicatedCount,
      retries: 0,
      clampedFutureCount,
      failed: false,
    };
  }

  let affectedRows = 0;
  let retries = 0;

  try {
    for (const chunk of chunkArray(payloads)) {
      const { result, retries: chunkRetries } = await executeWithDeadlockRetry(() =>
        db.query<{ affected_rows: number }>(sql, [JSON.stringify(chunk)]),
      );
      retries += chunkRetries;
      affectedRows += Number(result.rows[0]?.affected_rows ?? 0);
    }
    return {
      affectedRows,
      deduplicatedCount,
      retries,
      clampedFutureCount,
      failed: false,
    };
  } catch (err: unknown) {
    if (options.bestEffort) {
      return {
        affectedRows,
        deduplicatedCount,
        retries,
        clampedFutureCount,
        failed: true,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    throw err;
  }
}

export async function upsertBookableFlightsBatch(
  db: QueryExecutor,
  rows: readonly UpsertFlightArcInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const { items, deduplicatedCount, clampedFutureCount } = prepareFlightsBatch(
    rows,
    'bookable',
    options,
  );
  return await runChunkedUpsert(
    db,
    UPSERT_BOOKABLE_FLIGHTS_SQL,
    items.map((item) => item.payload),
    deduplicatedCount,
    clampedFutureCount,
    options,
  );
}

export async function upsertModeledFlightsBatch(
  db: QueryExecutor,
  rows: readonly UpsertFlightArcInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const { items, deduplicatedCount, clampedFutureCount } = prepareFlightsBatch(
    rows,
    'modeled',
    options,
  );
  return await runChunkedUpsert(
    db,
    UPSERT_MODELED_FLIGHTS_SQL,
    items.map((item) => item.payload),
    deduplicatedCount,
    clampedFutureCount,
    options,
  );
}

// ============================================================================
// Hotel Reads & Upserts (Top-3 Overall + Top-2 Card-Program Properties)
// ============================================================================

function serializeHotelKeys(keys: readonly HotelCacheLookupKey[]): string {
  const normalized = keys.map((k) => ({
    city_slug: normalizeSlug(k.citySlug, 'citySlug'),
    check_in_date: normalizeIsoDate(k.checkInDate, 'checkInDate'),
    check_out_date: normalizeIsoDate(k.checkOutDate, 'checkOutDate'),
    adults: normalizePositiveInt(k.adults ?? 2, 'adults'),
    tier_band: normalizeTierBand(k.tierBand ?? 'mid'),
    currency_code: normalizeCurrency(k.currencyCode),
  }));
  return JSON.stringify(normalized);
}

const READ_BOOKABLE_HOTELS_SQL = `
SELECT
  h.city_slug,
  to_char(h.check_in_date, 'YYYY-MM-DD') AS check_in_date,
  to_char(h.check_out_date, 'YYYY-MM-DD') AS check_out_date,
  h.nights,
  h.adults,
  h.tier_band,
  h.property_key,
  h.property_name,
  h.total_cents,
  h.nightly_cents,
  h.currency_code,
  h.is_prepaid,
  h.is_refundable,
  h.card_program_tags,
  h.has_card_program,
  h.tax_inclusive,
  h.deep_link_url,
  h.source,
  h.observed_at,
  h.stale_after_hours,
  h.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  city_slug TEXT,
  check_in_date DATE,
  check_out_date DATE,
  adults SMALLINT,
  tier_band TEXT,
  currency_code TEXT
)
CROSS JOIN LATERAL (
  SELECT DISTINCT ON (picked.property_key) picked.*
  FROM (
    (
      SELECT hc.*
      FROM hotel_stay_cache hc
      WHERE hc.money_tier = 'bookable'
        AND hc.city_slug = k.city_slug
        AND hc.check_in_date = k.check_in_date
        AND hc.check_out_date = k.check_out_date
        AND hc.adults = k.adults
        AND hc.tier_band = k.tier_band
        AND hc.currency_code = k.currency_code
        AND hc.expires_at > NOW()
      ORDER BY hc.total_cents ASC
      LIMIT 3
    )
    UNION ALL
    (
      SELECT hc.*
      FROM hotel_stay_cache hc
      WHERE hc.money_tier = 'bookable'
        AND hc.has_card_program = TRUE
        AND hc.city_slug = k.city_slug
        AND hc.check_in_date = k.check_in_date
        AND hc.check_out_date = k.check_out_date
        AND hc.adults = k.adults
        AND hc.tier_band = k.tier_band
        AND hc.currency_code = k.currency_code
        AND hc.expires_at > NOW()
      ORDER BY hc.total_cents ASC
      LIMIT 2
    )
  ) AS picked
  ORDER BY picked.property_key, picked.total_cents ASC
) AS h
ORDER BY h.city_slug, h.check_in_date, h.total_cents ASC`;

const READ_MODELED_HOTELS_SQL = `
SELECT
  h.city_slug,
  to_char(h.check_in_date, 'YYYY-MM-DD') AS check_in_date,
  to_char(h.check_out_date, 'YYYY-MM-DD') AS check_out_date,
  h.nights,
  h.adults,
  h.tier_band,
  h.property_key,
  h.property_name,
  h.total_cents,
  h.nightly_cents,
  h.currency_code,
  h.is_prepaid,
  h.is_refundable,
  h.card_program_tags,
  h.has_card_program,
  h.tax_inclusive,
  h.deep_link_url,
  h.source,
  h.observed_at,
  h.stale_after_hours,
  h.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  city_slug TEXT,
  check_in_date DATE,
  check_out_date DATE,
  adults SMALLINT,
  tier_band TEXT,
  currency_code TEXT
)
CROSS JOIN LATERAL (
  SELECT DISTINCT ON (picked.property_key) picked.*
  FROM (
    (
      SELECT hc.*
      FROM hotel_stay_cache hc
      WHERE hc.money_tier = 'modeled'
        AND hc.city_slug = k.city_slug
        AND hc.check_in_date = k.check_in_date
        AND hc.check_out_date = k.check_out_date
        AND hc.adults = k.adults
        AND hc.tier_band = k.tier_band
        AND hc.currency_code = k.currency_code
        AND hc.expires_at > NOW()
      ORDER BY hc.total_cents ASC
      LIMIT 3
    )
    UNION ALL
    (
      SELECT hc.*
      FROM hotel_stay_cache hc
      WHERE hc.money_tier = 'modeled'
        AND hc.has_card_program = TRUE
        AND hc.city_slug = k.city_slug
        AND hc.check_in_date = k.check_in_date
        AND hc.check_out_date = k.check_out_date
        AND hc.adults = k.adults
        AND hc.tier_band = k.tier_band
        AND hc.currency_code = k.currency_code
        AND hc.expires_at > NOW()
      ORDER BY hc.total_cents ASC
      LIMIT 2
    )
  ) AS picked
  ORDER BY picked.property_key, picked.total_cents ASC
) AS h
ORDER BY h.city_slug, h.check_in_date, h.total_cents ASC`;

export async function readFreshBookableHotels(
  db: QueryExecutor,
  keys: readonly HotelCacheLookupKey[],
): Promise<CachedHotelStayRow[]> {
  if (keys.length === 0) return [];
  const out: CachedHotelStayRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const res = await db.query<RawHotelRow>(READ_BOOKABLE_HOTELS_SQL, [
      serializeHotelKeys(chunk),
    ]);
    for (const row of res.rows) {
      out.push(mapHotelRow(row, 'bookable'));
    }
  }
  return out;
}

export async function readFreshModeledHotels(
  db: QueryExecutor,
  keys: readonly HotelCacheLookupKey[],
): Promise<CachedHotelStayRow[]> {
  if (keys.length === 0) return [];
  const out: CachedHotelStayRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const res = await db.query<RawHotelRow>(READ_MODELED_HOTELS_SQL, [
      serializeHotelKeys(chunk),
    ]);
    for (const row of res.rows) {
      out.push(mapHotelRow(row, 'modeled'));
    }
  }
  return out;
}

interface NormalizedHotelPayload {
  readonly conflictKey: string;
  readonly observedMs: number;
  readonly totalCents: number;
  readonly payload: {
    readonly city_slug: string;
    readonly check_in_date: string;
    readonly check_out_date: string;
    readonly adults: number;
    readonly tier_band: HotelTierBand;
    readonly property_key: string;
    readonly property_name: string | null;
    readonly total_cents: number;
    readonly nightly_cents: number;
    readonly currency_code: string;
    readonly is_prepaid: boolean;
    readonly is_refundable: boolean;
    readonly card_program_tags: readonly string[];
    readonly tax_inclusive: boolean;
    readonly deep_link_url: string | null;
    readonly source: string;
    readonly gap_lookup_key: string;
    readonly observed_at: string;
    readonly stale_after_hours: number;
    readonly raw_metadata: JsonObject;
  };
}

function diffIsoDays(checkIn: string, checkOut: string): number {
  const inMs = Date.parse(`${checkIn}T00:00:00Z`);
  const outMs = Date.parse(`${checkOut}T00:00:00Z`);
  return Math.round((outMs - inMs) / 86_400_000);
}

function prepareHotelsBatch(
  rows: readonly UpsertHotelStayInput[],
  tier: PriceMoneyTier,
  options: BatchUpsertOptions = {},
): { items: NormalizedHotelPayload[]; deduplicatedCount: number; clampedFutureCount: number } {
  const nowMs = Date.now();
  const deduped = new Map<string, NormalizedHotelPayload>();
  let clampedFutureCount = 0;

  for (const row of rows) {
    const citySlug = normalizeSlug(row.citySlug, 'citySlug');
    const checkIn = normalizeIsoDate(row.checkInDate, 'checkInDate');
    const checkOut = normalizeIsoDate(row.checkOutDate, 'checkOutDate');
    const nights = diffIsoDays(checkIn, checkOut);
    if (nights <= 0) {
      throw new RangeError(`checkOutDate (${checkOut}) must be after checkInDate (${checkIn})`);
    }
    const adults = normalizePositiveInt(row.adults ?? 2, 'adults');
    const tierBand = normalizeTierBand(row.tierBand ?? 'mid');
    const propertyKey = normalizeNonEmpty(row.propertyKey, 'propertyKey');
    const totalCents = normalizeNonNegativeInt(row.totalCents, 'totalCents');
    const nightlyCents = normalizeNonNegativeInt(row.nightlyCents, 'nightlyCents');
    if (Math.abs(totalCents - nightlyCents * nights) > nights) {
      throw new RangeError(
        `Hotel totalCents (${totalCents}) mismatches nightlyCents (${nightlyCents}) * nights (${nights})`,
      );
    }

    const currency = normalizeCurrency(row.currencyCode);
    const source = normalizeNonEmpty(row.source, 'source');
    const observedDate = toTimestampDate(row.observedAt, 'observedAt');
    const observedMs = observedDate.getTime();

    if (observedMs > nowMs) {
      if (
        options.rejectFutureSkewBeyondMs !== undefined &&
        observedMs - nowMs > options.rejectFutureSkewBeyondMs
      ) {
        throw new RangeError(
          `observedAt (${observedDate.toISOString()}) exceeds max future skew of ${options.rejectFutureSkewBeyondMs}ms`,
        );
      }
      clampedFutureCount += 1;
    }

    const taxInclusive = tier === 'bookable' ? true : Boolean(row.taxInclusive ?? false);
    if (tier === 'bookable' && row.taxInclusive === false) {
      throw new RangeError('Bookable hotel stay requires taxInclusive = true');
    }
    const deepLinkUrl =
      row.deepLinkUrl !== undefined && row.deepLinkUrl !== null
        ? row.deepLinkUrl.trim()
        : null;
    if (tier === 'bookable' && (!deepLinkUrl || deepLinkUrl.length === 0)) {
      throw new RangeError('Bookable hotel stay requires non-empty deepLinkUrl');
    }

    const rawTtl = normalizePositiveInt(
      row.staleAfterHours ?? (tier === 'bookable' ? 24 : 72),
      'staleAfterHours',
    );
    const staleAfterHours = tier === 'bookable' ? Math.min(rawTtl, 24) : rawTtl;
    const rawMetadata = assertMetadataWithinCap(row.rawMetadata);
    const cardTags = (row.cardProgramTags ?? [])
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    const conflictKey = `${citySlug}\u0000${checkIn}\u0000${checkOut}\u0000${String(adults).padStart(4, '0')}\u0000${tierBand}\u0000${currency}\u0000${propertyKey}\u0000${source}`;

    const candidate: NormalizedHotelPayload = {
      conflictKey,
      observedMs,
      totalCents,
      payload: {
        city_slug: citySlug,
        check_in_date: checkIn,
        check_out_date: checkOut,
        adults,
        tier_band: tierBand,
        property_key: propertyKey,
        property_name: row.propertyName ?? null,
        total_cents: totalCents,
        nightly_cents: nightlyCents,
        currency_code: currency,
        is_prepaid: Boolean(row.isPrepaid ?? false),
        is_refundable: Boolean(row.isRefundable ?? false),
        card_program_tags: cardTags,
        tax_inclusive: taxInclusive,
        deep_link_url: deepLinkUrl,
        source,
        gap_lookup_key: buildCanonicalGapKey('hotel_stay', {
          citySlug,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults,
          tierBand,
          currencyCode: currency,
        }),
        observed_at: observedDate.toISOString(),
        stale_after_hours: staleAfterHours,
        raw_metadata: rawMetadata,
      },
    };

    const existing = deduped.get(conflictKey);
    if (
      !existing ||
      candidate.observedMs > existing.observedMs ||
      (candidate.observedMs === existing.observedMs && candidate.totalCents < existing.totalCents)
    ) {
      deduped.set(conflictKey, candidate);
    }
  }

  const items = Array.from(deduped.values()).sort((a, b) =>
    asciiCompare(a.conflictKey, b.conflictKey),
  );
  return {
    items,
    deduplicatedCount: rows.length - items.length,
    clampedFutureCount,
  };
}

const UPSERT_BOOKABLE_HOTELS_SQL = `
WITH normalized AS (
  SELECT
    t.city_slug,
    t.check_in_date,
    t.check_out_date,
    t.adults,
    t.tier_band,
    t.property_key,
    t.property_name,
    t.total_cents,
    t.nightly_cents,
    t.currency_code,
    COALESCE(t.is_prepaid, FALSE) AS is_prepaid,
    COALESCE(t.is_refundable, FALSE) AS is_refundable,
    COALESCE(t.card_program_tags, '{}'::text[]) AS card_program_tags,
    t.deep_link_url,
    t.source,
    t.gap_lookup_key,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    LEAST(t.stale_after_hours, 24) AS effective_ttl_hours,
    COALESCE(t.raw_metadata, '{}'::jsonb) AS raw_metadata
  FROM jsonb_to_recordset($1::jsonb) AS t(
    city_slug TEXT,
    check_in_date DATE,
    check_out_date DATE,
    adults SMALLINT,
    tier_band TEXT,
    property_key TEXT,
    property_name TEXT,
    total_cents INTEGER,
    nightly_cents INTEGER,
    currency_code TEXT,
    is_prepaid BOOLEAN,
    is_refundable BOOLEAN,
    card_program_tags TEXT[],
    deep_link_url TEXT,
    source TEXT,
    gap_lookup_key TEXT,
    observed_at TIMESTAMPTZ,
    stale_after_hours INTEGER,
    raw_metadata JSONB
  )
),
upserted AS (
  INSERT INTO hotel_stay_cache (
    money_tier, city_slug, check_in_date, check_out_date,
    adults, tier_band, property_key, property_name,
    total_cents, nightly_cents, currency_code,
    is_prepaid, is_refundable, card_program_tags,
    tax_inclusive, deep_link_url, source,
    observed_at, cached_at, stale_after_hours, expires_at, raw_metadata
  )
  SELECT
    'bookable'::price_money_tier,
    n.city_slug,
    n.check_in_date,
    n.check_out_date,
    n.adults,
    n.tier_band,
    n.property_key,
    n.property_name,
    n.total_cents,
    n.nightly_cents,
    n.currency_code,
    n.is_prepaid,
    n.is_refundable,
    n.card_program_tags,
    TRUE,
    n.deep_link_url,
    n.source,
    n.effective_observed_at,
    NOW(),
    n.effective_ttl_hours,
    n.effective_observed_at + make_interval(hours => n.effective_ttl_hours),
    n.raw_metadata
  FROM normalized n
  WHERE n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
  ON CONFLICT (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, property_key, source
  )
  WHERE money_tier = 'bookable'
  DO UPDATE SET
    property_name = EXCLUDED.property_name,
    total_cents = EXCLUDED.total_cents,
    nightly_cents = EXCLUDED.nightly_cents,
    is_prepaid = EXCLUDED.is_prepaid,
    is_refundable = EXCLUDED.is_refundable,
    card_program_tags = EXCLUDED.card_program_tags,
    deep_link_url = EXCLUDED.deep_link_url,
    observed_at = EXCLUDED.observed_at,
    cached_at = EXCLUDED.cached_at,
    stale_after_hours = EXCLUDED.stale_after_hours,
    expires_at = EXCLUDED.expires_at,
    raw_metadata = EXCLUDED.raw_metadata
  WHERE EXCLUDED.observed_at >= hotel_stay_cache.observed_at
  RETURNING source
),
cleared_gaps AS (
  DELETE FROM price_gap_cache g
  USING normalized n
  WHERE g.entity_type = 'hotel_stay'
    AND g.lookup_key = n.gap_lookup_key
    AND g.source = n.source
    AND n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

const UPSERT_MODELED_HOTELS_SQL = `
WITH normalized AS (
  SELECT
    t.city_slug,
    t.check_in_date,
    t.check_out_date,
    t.adults,
    t.tier_band,
    t.property_key,
    t.property_name,
    t.total_cents,
    t.nightly_cents,
    t.currency_code,
    COALESCE(t.is_prepaid, FALSE) AS is_prepaid,
    COALESCE(t.is_refundable, FALSE) AS is_refundable,
    COALESCE(t.card_program_tags, '{}'::text[]) AS card_program_tags,
    COALESCE(t.tax_inclusive, FALSE) AS tax_inclusive,
    t.deep_link_url,
    t.source,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    GREATEST(1, t.stale_after_hours) AS effective_ttl_hours,
    COALESCE(t.raw_metadata, '{}'::jsonb) AS raw_metadata
  FROM jsonb_to_recordset($1::jsonb) AS t(
    city_slug TEXT,
    check_in_date DATE,
    check_out_date DATE,
    adults SMALLINT,
    tier_band TEXT,
    property_key TEXT,
    property_name TEXT,
    total_cents INTEGER,
    nightly_cents INTEGER,
    currency_code TEXT,
    is_prepaid BOOLEAN,
    is_refundable BOOLEAN,
    card_program_tags TEXT[],
    tax_inclusive BOOLEAN,
    deep_link_url TEXT,
    source TEXT,
    observed_at TIMESTAMPTZ,
    stale_after_hours INTEGER,
    raw_metadata JSONB
  )
),
upserted AS (
  INSERT INTO hotel_stay_cache (
    money_tier, city_slug, check_in_date, check_out_date,
    adults, tier_band, property_key, property_name,
    total_cents, nightly_cents, currency_code,
    is_prepaid, is_refundable, card_program_tags,
    tax_inclusive, deep_link_url, source,
    observed_at, cached_at, stale_after_hours, expires_at, raw_metadata
  )
  SELECT
    'modeled'::price_money_tier,
    n.city_slug,
    n.check_in_date,
    n.check_out_date,
    n.adults,
    n.tier_band,
    n.property_key,
    n.property_name,
    n.total_cents,
    n.nightly_cents,
    n.currency_code,
    n.is_prepaid,
    n.is_refundable,
    n.card_program_tags,
    n.tax_inclusive,
    n.deep_link_url,
    n.source,
    n.effective_observed_at,
    NOW(),
    n.effective_ttl_hours,
    n.effective_observed_at + make_interval(hours => n.effective_ttl_hours),
    n.raw_metadata
  FROM normalized n
  WHERE n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
  ON CONFLICT (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, property_key, source
  )
  WHERE money_tier = 'modeled'
  DO UPDATE SET
    property_name = EXCLUDED.property_name,
    total_cents = EXCLUDED.total_cents,
    nightly_cents = EXCLUDED.nightly_cents,
    is_prepaid = EXCLUDED.is_prepaid,
    is_refundable = EXCLUDED.is_refundable,
    card_program_tags = EXCLUDED.card_program_tags,
    tax_inclusive = EXCLUDED.tax_inclusive,
    deep_link_url = EXCLUDED.deep_link_url,
    observed_at = EXCLUDED.observed_at,
    cached_at = EXCLUDED.cached_at,
    stale_after_hours = EXCLUDED.stale_after_hours,
    expires_at = EXCLUDED.expires_at,
    raw_metadata = EXCLUDED.raw_metadata
  WHERE EXCLUDED.observed_at >= hotel_stay_cache.observed_at
  RETURNING source
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

export async function upsertBookableHotelsBatch(
  db: QueryExecutor,
  rows: readonly UpsertHotelStayInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const { items, deduplicatedCount, clampedFutureCount } = prepareHotelsBatch(
    rows,
    'bookable',
    options,
  );
  return await runChunkedUpsert(
    db,
    UPSERT_BOOKABLE_HOTELS_SQL,
    items.map((item) => item.payload),
    deduplicatedCount,
    clampedFutureCount,
    options,
  );
}

export async function upsertModeledHotelsBatch(
  db: QueryExecutor,
  rows: readonly UpsertHotelStayInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const { items, deduplicatedCount, clampedFutureCount } = prepareHotelsBatch(
    rows,
    'modeled',
    options,
  );
  return await runChunkedUpsert(
    db,
    UPSERT_MODELED_HOTELS_SQL,
    items.map((item) => item.payload),
    deduplicatedCount,
    clampedFutureCount,
    options,
  );
}

// ============================================================================
// Excursion Reads & Upserts (168h TTL)
// ============================================================================

const READ_BOOKABLE_EXCURSIONS_SQL = `
SELECT DISTINCT ON (ec.city_slug, ec.excursion_slug, ec.currency_code)
  ec.city_slug,
  ec.excursion_slug,
  ec.title,
  ec.for_two_cents,
  ec.currency_code,
  ec.tax_inclusive,
  ec.deep_link_url,
  ec.source,
  ec.observed_at,
  ec.stale_after_hours,
  ec.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  city_slug TEXT,
  excursion_slug TEXT,
  currency_code TEXT
)
JOIN excursion_price_cache ec
  ON ec.money_tier = 'bookable'
 AND ec.city_slug = k.city_slug
 AND (k.excursion_slug IS NULL OR ec.excursion_slug = k.excursion_slug)
 AND ec.currency_code = k.currency_code
 AND ec.expires_at > NOW()
ORDER BY ec.city_slug, ec.excursion_slug, ec.currency_code, ec.for_two_cents ASC`;

export async function readFreshBookableExcursions(
  db: QueryExecutor,
  keys: readonly ExcursionCacheLookupKey[],
): Promise<CachedExcursionPriceRow[]> {
  if (keys.length === 0) return [];
  const out: CachedExcursionPriceRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const serialized = JSON.stringify(
      chunk.map((k) => ({
        city_slug: normalizeSlug(k.citySlug, 'citySlug'),
        excursion_slug:
          k.excursionSlug !== undefined && k.excursionSlug !== null
            ? normalizeSlug(k.excursionSlug, 'excursionSlug')
            : null,
        currency_code: normalizeCurrency(k.currencyCode),
      })),
    );
    const res = await db.query<RawExcursionRow>(READ_BOOKABLE_EXCURSIONS_SQL, [serialized]);
    for (const row of res.rows) {
      out.push(mapExcursionRow(row, 'bookable'));
    }
  }
  return out;
}

const UPSERT_BOOKABLE_EXCURSIONS_SQL = `
WITH normalized AS (
  SELECT
    t.city_slug,
    t.excursion_slug,
    t.title,
    t.for_two_cents,
    t.currency_code,
    t.deep_link_url,
    t.source,
    t.gap_lookup_key,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    LEAST(t.stale_after_hours, 168) AS effective_ttl_hours
  FROM jsonb_to_recordset($1::jsonb) AS t(
    city_slug TEXT,
    excursion_slug TEXT,
    title TEXT,
    for_two_cents INTEGER,
    currency_code TEXT,
    deep_link_url TEXT,
    source TEXT,
    gap_lookup_key TEXT,
    observed_at TIMESTAMPTZ,
    stale_after_hours INTEGER
  )
),
upserted AS (
  INSERT INTO excursion_price_cache (
    money_tier, city_slug, excursion_slug, title, for_two_cents,
    currency_code, tax_inclusive, deep_link_url, source,
    observed_at, cached_at, stale_after_hours, expires_at
  )
  SELECT
    'bookable'::price_money_tier,
    n.city_slug,
    n.excursion_slug,
    n.title,
    n.for_two_cents,
    n.currency_code,
    TRUE,
    n.deep_link_url,
    n.source,
    n.effective_observed_at,
    NOW(),
    n.effective_ttl_hours,
    n.effective_observed_at + make_interval(hours => n.effective_ttl_hours)
  FROM normalized n
  WHERE n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
  ON CONFLICT (city_slug, excursion_slug, currency_code, source)
  WHERE money_tier = 'bookable'
  DO UPDATE SET
    title = EXCLUDED.title,
    for_two_cents = EXCLUDED.for_two_cents,
    deep_link_url = EXCLUDED.deep_link_url,
    observed_at = EXCLUDED.observed_at,
    cached_at = EXCLUDED.cached_at,
    stale_after_hours = EXCLUDED.stale_after_hours,
    expires_at = EXCLUDED.expires_at
  WHERE EXCLUDED.observed_at >= excursion_price_cache.observed_at
  RETURNING source
),
cleared_gaps AS (
  DELETE FROM price_gap_cache g
  USING normalized n
  WHERE g.entity_type = 'excursion'
    AND g.lookup_key = n.gap_lookup_key
    AND g.source = n.source
    AND n.effective_observed_at + make_interval(hours => n.effective_ttl_hours) > NOW()
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

export async function upsertBookableExcursionsBatch(
  db: QueryExecutor,
  rows: readonly UpsertExcursionPriceInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const nowMs = Date.now();
  const deduped = new Map<
    string,
    {
      conflictKey: string;
      observedMs: number;
      forTwoCents: number;
      payload: Record<string, unknown>;
    }
  >();
  let clampedFutureCount = 0;

  for (const row of rows) {
    const citySlug = normalizeSlug(row.citySlug, 'citySlug');
    const excursionSlug = normalizeSlug(row.excursionSlug, 'excursionSlug');
    const title = normalizeNonEmpty(row.title, 'title');
    const forTwoCents = normalizeNonNegativeInt(row.forTwoCents, 'forTwoCents');
    const currencyCode = normalizeCurrency(row.currencyCode);
    const source = normalizeNonEmpty(row.source, 'source');
    if (row.taxInclusive === false) {
      throw new RangeError('Bookable excursion requires taxInclusive = true');
    }
    const deepLinkUrl = row.deepLinkUrl ? row.deepLinkUrl.trim() : '';
    if (deepLinkUrl.length === 0) {
      throw new RangeError('Bookable excursion requires non-empty deepLinkUrl');
    }

    const observedDate = toTimestampDate(row.observedAt, 'observedAt');
    const observedMs = observedDate.getTime();
    if (observedMs > nowMs) {
      if (
        options.rejectFutureSkewBeyondMs !== undefined &&
        observedMs - nowMs > options.rejectFutureSkewBeyondMs
      ) {
        throw new RangeError(
          `observedAt (${observedDate.toISOString()}) exceeds max future skew of ${options.rejectFutureSkewBeyondMs}ms`,
        );
      }
      clampedFutureCount += 1;
    }

    const staleAfterHours = Math.min(
      normalizePositiveInt(row.staleAfterHours ?? 168, 'staleAfterHours'),
      168,
    );
    const conflictKey = `${citySlug}\u0000${excursionSlug}\u0000${currencyCode}\u0000${source}`;
    const candidate = {
      conflictKey,
      observedMs,
      forTwoCents,
      payload: {
        city_slug: citySlug,
        excursion_slug: excursionSlug,
        title,
        for_two_cents: forTwoCents,
        currency_code: currencyCode,
        deep_link_url: deepLinkUrl,
        source,
        gap_lookup_key: buildCanonicalGapKey('excursion', {
          citySlug,
          excursionSlug,
          currencyCode,
        }),
        observed_at: observedDate.toISOString(),
        stale_after_hours: staleAfterHours,
      },
    };

    const existing = deduped.get(conflictKey);
    if (
      !existing ||
      candidate.observedMs > existing.observedMs ||
      (candidate.observedMs === existing.observedMs &&
        candidate.forTwoCents < existing.forTwoCents)
    ) {
      deduped.set(conflictKey, candidate);
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) =>
    asciiCompare(a.conflictKey, b.conflictKey),
  );
  return await runChunkedUpsert(
    db,
    UPSERT_BOOKABLE_EXCURSIONS_SQL,
    sorted.map((item) => item.payload),
    rows.length - sorted.length,
    clampedFutureCount,
    options,
  );
}

// ============================================================================
// Price Gap Cache Reads & Upserts
// ============================================================================

const READ_ACTIVE_PRICE_GAPS_SQL = `
SELECT
  g.entity_type,
  g.lookup_key,
  g.source,
  g.gap_reason,
  g.detail,
  g.observed_at,
  g.expires_at
FROM jsonb_to_recordset($1::jsonb) AS k(
  entity_type TEXT,
  lookup_key TEXT
)
JOIN price_gap_cache g
  ON g.entity_type = k.entity_type::cache_gap_entity
 AND g.lookup_key = k.lookup_key
 AND g.expires_at > NOW()
ORDER BY g.entity_type, g.lookup_key, g.observed_at DESC`;

export async function readActivePriceGaps(
  db: QueryExecutor,
  keys: readonly PriceGapLookupKey[],
): Promise<CachedPriceGapRow[]> {
  if (keys.length === 0) return [];
  const out: CachedPriceGapRow[] = [];
  for (const chunk of chunkArray(keys)) {
    const serialized = JSON.stringify(
      chunk.map((k) => ({
        entity_type: k.entityType,
        lookup_key: normalizeNonEmpty(k.lookupKey, 'lookupKey'),
      })),
    );
    const res = await db.query<RawGapRow>(READ_ACTIVE_PRICE_GAPS_SQL, [serialized]);
    for (const row of res.rows) {
      out.push(mapGapRow(row));
    }
  }
  return out;
}

const UPSERT_PRICE_GAPS_SQL = `
WITH normalized AS (
  SELECT
    t.entity_type::cache_gap_entity AS entity_type,
    t.lookup_key,
    t.source,
    t.gap_reason,
    t.detail,
    LEAST(t.observed_at, NOW()) AS effective_observed_at,
    t.expires_at
  FROM jsonb_to_recordset($1::jsonb) AS t(
    entity_type TEXT,
    lookup_key TEXT,
    source TEXT,
    gap_reason TEXT,
    detail TEXT,
    observed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ
  )
),
upserted AS (
  INSERT INTO price_gap_cache (
    entity_type, lookup_key, source, gap_reason, detail, observed_at, expires_at
  )
  SELECT
    n.entity_type,
    n.lookup_key,
    n.source,
    n.gap_reason,
    n.detail,
    n.effective_observed_at,
    n.expires_at
  FROM normalized n
  WHERE n.expires_at > NOW()
    AND n.expires_at > n.effective_observed_at
  ON CONFLICT (entity_type, lookup_key, source)
  DO UPDATE SET
    gap_reason = EXCLUDED.gap_reason,
    detail = EXCLUDED.detail,
    observed_at = EXCLUDED.observed_at,
    expires_at = EXCLUDED.expires_at
  WHERE EXCLUDED.observed_at >= price_gap_cache.observed_at
  RETURNING lookup_key
)
SELECT COUNT(*)::int AS affected_rows FROM upserted`;

export async function upsertPriceGapsBatch(
  db: QueryExecutor,
  rows: readonly UpsertPriceGapInput[],
  options: BatchUpsertOptions = {},
): Promise<BatchUpsertResult> {
  const nowMs = Date.now();
  const deduped = new Map<
    string,
    { conflictKey: string; observedMs: number; payload: Record<string, unknown> }
  >();
  let clampedFutureCount = 0;

  for (const row of rows) {
    const lookupKey = normalizeNonEmpty(row.lookupKey, 'lookupKey');
    const source = normalizeNonEmpty(row.source, 'source');
    const observedDate =
      row.observedAt !== undefined ? toTimestampDate(row.observedAt, 'observedAt') : new Date(nowMs);
    const expiresDate = toTimestampDate(row.expiresAt, 'expiresAt');
    const observedMs = observedDate.getTime();
    if (observedMs > nowMs) {
      if (
        options.rejectFutureSkewBeyondMs !== undefined &&
        observedMs - nowMs > options.rejectFutureSkewBeyondMs
      ) {
        throw new RangeError(
          `observedAt (${observedDate.toISOString()}) exceeds max future skew of ${options.rejectFutureSkewBeyondMs}ms`,
        );
      }
      clampedFutureCount += 1;
    }

    const conflictKey = `${row.entityType}\u0000${lookupKey}\u0000${source}`;
    const candidate = {
      conflictKey,
      observedMs,
      payload: {
        entity_type: row.entityType,
        lookup_key: lookupKey,
        source,
        gap_reason: row.gapReason,
        detail: row.detail ?? null,
        observed_at: observedDate.toISOString(),
        expires_at: expiresDate.toISOString(),
      },
    };

    const existing = deduped.get(conflictKey);
    if (!existing || candidate.observedMs >= existing.observedMs) {
      deduped.set(conflictKey, candidate);
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) =>
    asciiCompare(a.conflictKey, b.conflictKey),
  );
  return await runChunkedUpsert(
    db,
    UPSERT_PRICE_GAPS_SQL,
    sorted.map((item) => item.payload),
    rows.length - sorted.length,
    clampedFutureCount,
    options,
  );
}

// ============================================================================
// Provider Cooldown State (15m Recovery Reset)
// ============================================================================

const READ_PROVIDER_COOLDOWNS_SQL = `
SELECT
  provider_id,
  http_status,
  cooldown_until,
  consecutive_hits,
  last_error,
  updated_at
FROM provider_cooldown_state
ORDER BY provider_id ASC`;

const UPSERT_PROVIDER_COOLDOWN_SQL = `
INSERT INTO provider_cooldown_state (
  provider_id, http_status, cooldown_until, consecutive_hits, last_error, updated_at
)
VALUES ($1, $2, $3, 1, $4, NOW())
ON CONFLICT (provider_id) DO UPDATE SET
  http_status = EXCLUDED.http_status,
  cooldown_until = GREATEST(provider_cooldown_state.cooldown_until, EXCLUDED.cooldown_until),
  consecutive_hits = CASE
    WHEN provider_cooldown_state.cooldown_until < NOW() - INTERVAL '15 minutes' THEN 1
    ELSE provider_cooldown_state.consecutive_hits + 1
  END,
  last_error = EXCLUDED.last_error,
  updated_at = NOW()
RETURNING
  provider_id,
  http_status,
  cooldown_until,
  consecutive_hits,
  last_error,
  updated_at`;

const CLEAR_PROVIDER_COOLDOWN_SQL = `
UPDATE provider_cooldown_state
SET cooldown_until = NOW(),
    updated_at = NOW()
WHERE provider_id = $1`;

export async function readProviderCooldowns(
  db: QueryExecutor,
): Promise<ProviderCooldownRow[]> {
  const res = await db.query<RawCooldownRow>(READ_PROVIDER_COOLDOWNS_SQL);
  return res.rows.map(mapCooldownRow);
}

export async function upsertProviderCooldown(
  db: QueryExecutor,
  input: UpsertProviderCooldownInput,
): Promise<ProviderCooldownRow> {
  const providerId = normalizeNonEmpty(input.providerId, 'providerId');
  const httpStatus = input.httpStatus ?? 429;
  const cooldownUntil = toTimestampDate(input.cooldownUntil, 'cooldownUntil');
  const { result } = await executeWithDeadlockRetry(() =>
    db.query<RawCooldownRow>(UPSERT_PROVIDER_COOLDOWN_SQL, [
      providerId,
      httpStatus,
      cooldownUntil.toISOString(),
      input.lastError ?? null,
    ]),
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error(`Failed to upsert provider_cooldown_state for ${providerId}`);
  }
  return mapCooldownRow(row);
}

export async function clearProviderCooldown(
  db: QueryExecutor,
  providerId: string,
): Promise<void> {
  const id = normalizeNonEmpty(providerId, 'providerId');
  await db.query(CLEAR_PROVIDER_COOLDOWN_SQL, [id]);
}

// ============================================================================
// Stage 0 Sequential Single-Client Snapshot (Fluid Compute Pool Safe)
// ============================================================================

/**
 * Executes Stage 0 cache reads (flights, hotels, gaps, cooldowns, plus optional modeled fallbacks)
 * strictly sequentially over ONE checked-out pool client via pool.withClient(),
 * leaving the remaining Fluid Compute pool slot free for concurrent requests.
 */
export async function readStage0CacheSnapshot(
  pool: ManagedPool,
  query: Stage0CacheQuery,
): Promise<Stage0CacheSnapshot> {
  return await pool.withClient(async (client) => {
    const bookableFlights = await readFreshBookableFlights(client, query.flightKeys);
    const bookableHotels = await readFreshBookableHotels(client, query.hotelKeys);
    const activeGaps = await readActivePriceGaps(client, query.gapKeys);
    const cooldowns = await readProviderCooldowns(client);

    const modeledFlights = query.includeModeled
      ? await readFreshModeledFlights(client, query.flightKeys)
      : [];
    const modeledHotels = query.includeModeled
      ? await readFreshModeledHotels(client, query.hotelKeys)
      : [];

    return {
      bookableFlights,
      modeledFlights,
      bookableHotels,
      modeledHotels,
      activeGaps,
      cooldowns,
    };
  });
}

// ============================================================================
// Refresh Inflight Lease (Cross-Instance PgBouncer Transaction-Mode Safe)
// ============================================================================

export interface RefreshLeaseResult {
  readonly acquiredKeys: readonly string[];
  readonly contendedKeys: readonly string[];
}

const ACQUIRE_REFRESH_LEASES_SQL = `
WITH input_rows AS (
  SELECT DISTINCT lease_key
  FROM jsonb_to_recordset($1::jsonb) AS x(lease_key TEXT)
),
upserted AS (
  INSERT INTO refresh_inflight_lease (lease_key, holder_token, acquired_at, expires_at)
  SELECT
    i.lease_key,
    $2::text,
    NOW(),
    NOW() + ($3::integer * INTERVAL '1 second')
  FROM input_rows i
  ON CONFLICT (lease_key) DO UPDATE SET
    holder_token = EXCLUDED.holder_token,
    acquired_at = EXCLUDED.acquired_at,
    expires_at = EXCLUDED.expires_at
  WHERE refresh_inflight_lease.expires_at <= NOW()
     OR refresh_inflight_lease.holder_token = EXCLUDED.holder_token
  RETURNING lease_key
)
SELECT lease_key FROM upserted`;

const RELEASE_REFRESH_LEASES_SQL = `
DELETE FROM refresh_inflight_lease
WHERE holder_token = $1
  AND lease_key = ANY($2::text[])
RETURNING lease_key`;

/**
 * Atomically acquires short-lived refresh leases for a batch of lookup keys.
 * Expired leases (expires_at <= NOW()) are cleanly reclaimed in the same SQL statement.
 */
export async function acquireRefreshLeases(
  db: QueryExecutor,
  leaseKeys: readonly string[],
  holderToken: string,
  ttlSeconds: number = 25,
): Promise<RefreshLeaseResult> {
  const token = normalizeNonEmpty(holderToken, 'holderToken');
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 3600) {
    throw new RangeError(`ttlSeconds must be an integer in 1..3600, got ${String(ttlSeconds)}`);
  }
  const uniqueKeys = Array.from(
    new Set(leaseKeys.map((k) => normalizeNonEmpty(k, 'leaseKey'))),
  ).sort(asciiCompare);

  if (uniqueKeys.length === 0) {
    return { acquiredKeys: [], contendedKeys: [] };
  }

  const payload = JSON.stringify(uniqueKeys.map((lease_key) => ({ lease_key })));
  const { result } = await executeWithDeadlockRetry(() =>
    db.query<{ lease_key: string }>(ACQUIRE_REFRESH_LEASES_SQL, [
      payload,
      token,
      ttlSeconds,
    ]),
  );

  const acquiredSet = new Set(result.rows.map((r) => String(r.lease_key)));
  return {
    acquiredKeys: uniqueKeys.filter((k) => acquiredSet.has(k)),
    contendedKeys: uniqueKeys.filter((k) => !acquiredSet.has(k)),
  };
}

/**
 * Owner-safe lease release: deletes only leases held by the matching holderToken.
 */
export async function releaseRefreshLeases(
  db: QueryExecutor,
  leaseKeys: readonly string[],
  holderToken: string,
): Promise<number> {
  const token = normalizeNonEmpty(holderToken, 'holderToken');
  const uniqueKeys = Array.from(
    new Set(leaseKeys.map((k) => normalizeNonEmpty(k, 'leaseKey'))),
  );
  if (uniqueKeys.length === 0) {
    return 0;
  }
  const res = await db.query<{ lease_key: string }>(RELEASE_REFRESH_LEASES_SQL, [
    token,
    uniqueKeys,
  ]);
  return res.rowCount ?? res.rows.length;
}
