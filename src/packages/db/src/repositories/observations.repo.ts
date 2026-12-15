import {
  toDate,
  toIsoDate,
  toNullableDate,
  toNullableIsoDate,
  type QueryExecutor,
  type QueryResultRow,
} from '../pool.js';
import type {
  AlignedSummerDestinationRow,
  GapReason,
  InsertObservationInput,
  JsonObject,
  ObservationStatus,
  ObservationWithFreshness,
  PriceComponent,
  PriceObservationRow,
} from '../types.js';

export const DEFAULT_OBSERVATION_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface CacheLookupQuery {
  readonly cityId: string;
  readonly destinationCityId?: string | null | undefined;
  readonly component: PriceComponent;
  readonly departDate: string;
  readonly returnDate?: string | null | undefined;
  readonly travelers?: number | undefined;
  readonly provider?: string | undefined;
  readonly excludeGaps?: boolean | undefined;
  readonly excludeEstimates?: boolean | undefined;
}

export interface FreshnessOptions {
  readonly now?: Date | undefined;
  readonly maxAgeMs?: number | undefined;
}

export interface AlignedSummerFilter {
  readonly region?: string | undefined;
  readonly travelers?: number | undefined;
  readonly minDepartDate?: string | undefined;
  readonly maxDepartDate?: string | undefined;
  readonly excludeMemberPrices?: boolean | undefined;
  readonly limit?: number | undefined;
}

interface RawObservationRow extends QueryResultRow {
  id: string;
  city_id: string;
  destination_city_id: string | null;
  component: PriceComponent;
  provider: string;
  source_label: string;
  fetched_at: Date | string;
  expires_at: Date | string | null;
  depart_date: Date | string;
  return_date: Date | string | null;
  arrival_local_date: Date | string | null;
  nights: number | null;
  travelers: number;
  value_cents: number | null;
  taxes_fees_cents: number | null;
  at_property_cents: number | null;
  currency: string;
  status: ObservationStatus;
  gap_reason: GapReason | null;
  gap_detail: string | null;
  is_member_price: boolean;
  is_refundable: boolean | null;
  option_name: string | null;
  fare_or_room_spec: JsonObject;
  deep_link: string | null;
  refresh_run_id: string | null;
}

interface RawAlignedSummerRow extends QueryResultRow {
  city_id: string;
  city_name: string;
  country_code: string;
  region: string;
  flight_observation_id: string;
  hotel_observation_id: string;
  flight_depart_date: Date | string;
  arrival_local_date: Date | string;
  hotel_checkin_date: Date | string;
  return_date: Date | string;
  nights: number;
  travelers: number;
  flight_cents: number;
  hotel_cents: number;
  at_property_cents: number;
  aligned_total_cents: number;
  currency: string;
  flight_status: Exclude<ObservationStatus, 'estimate' | 'gap'>;
  hotel_status: Exclude<ObservationStatus, 'estimate' | 'gap'>;
  flight_provider: string;
  hotel_provider: string;
  flight_source_label: string;
  hotel_source_label: string;
  flight_fetched_at: Date | string;
  hotel_fetched_at: Date | string;
  oldest_fetched_at: Date | string;
  is_member_price: boolean;
  flight_option_name: string | null;
  hotel_option_name: string | null;
  flight_deep_link: string | null;
  hotel_deep_link: string | null;
}

function mapObservationRow(row: RawObservationRow): PriceObservationRow {
  return {
    id: row.id,
    cityId: row.city_id,
    destinationCityId: row.destination_city_id,
    component: row.component,
    provider: row.provider,
    sourceLabel: row.source_label,
    fetchedAt: toDate(row.fetched_at),
    expiresAt: toNullableDate(row.expires_at),
    departDate: toIsoDate(row.depart_date),
    returnDate: toNullableIsoDate(row.return_date),
    arrivalLocalDate: toNullableIsoDate(row.arrival_local_date),
    nights: row.nights === null ? null : Number(row.nights),
    travelers: Number(row.travelers),
    valueCents: row.value_cents === null ? null : Number(row.value_cents),
    taxesFeesCents: row.taxes_fees_cents === null ? null : Number(row.taxes_fees_cents),
    atPropertyCents: row.at_property_cents === null ? null : Number(row.at_property_cents),
    currency: row.currency.trim(),
    status: row.status,
    gapReason: row.gap_reason,
    gapDetail: row.gap_detail,
    isMemberPrice: Boolean(row.is_member_price),
    isRefundable: row.is_refundable === null ? null : Boolean(row.is_refundable),
    optionName: row.option_name,
    fareOrRoomSpec: row.fare_or_room_spec ?? {},
    deepLink: row.deep_link,
    refreshRunId: row.refresh_run_id,
  };
}

function mapAlignedSummerRow(row: RawAlignedSummerRow): AlignedSummerDestinationRow {
  return {
    cityId: row.city_id,
    cityName: row.city_name,
    countryCode: row.country_code.trim(),
    region: row.region,
    flightObservationId: row.flight_observation_id,
    hotelObservationId: row.hotel_observation_id,
    flightDepartDate: toIsoDate(row.flight_depart_date),
    arrivalLocalDate: toIsoDate(row.arrival_local_date),
    hotelCheckinDate: toIsoDate(row.hotel_checkin_date),
    returnDate: toIsoDate(row.return_date),
    nights: Number(row.nights),
    travelers: Number(row.travelers),
    flightCents: Number(row.flight_cents),
    hotelCents: Number(row.hotel_cents),
    atPropertyCents: Number(row.at_property_cents),
    alignedTotalCents: Number(row.aligned_total_cents),
    currency: row.currency.trim(),
    flightStatus: row.flight_status,
    hotelStatus: row.hotel_status,
    flightProvider: row.flight_provider,
    hotelProvider: row.hotel_provider,
    flightSourceLabel: row.flight_source_label,
    hotelSourceLabel: row.hotel_source_label,
    flightFetchedAt: toDate(row.flight_fetched_at),
    hotelFetchedAt: toDate(row.hotel_fetched_at),
    oldestFetchedAt: toDate(row.oldest_fetched_at),
    isMemberPrice: Boolean(row.is_member_price),
    flightOptionName: row.flight_option_name,
    hotelOptionName: row.hotel_option_name,
    flightDeepLink: row.flight_deep_link,
    hotelDeepLink: row.hotel_deep_link,
  };
}

/**
 * Computes staleness & truth status from stored status, fetchedAt, and expiresAt.
 * Never upgrades 'gap' or 'estimate' into a bookable status.
 */
export function computeObservationFreshness(
  obs: Pick<PriceObservationRow, 'status' | 'fetchedAt' | 'expiresAt'>,
  options: FreshnessOptions = {},
): { effectiveStatus: ObservationStatus; isFresh: boolean; ageMs: number } {
  const nowMs = (options.now ?? new Date()).getTime();
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_OBSERVATION_MAX_AGE_MS;
  const ageMs = Math.max(0, nowMs - obs.fetchedAt.getTime());

  if (obs.status === 'gap' || obs.status === 'estimate') {
    return { effectiveStatus: obs.status, isFresh: false, ageMs };
  }

  const expiredByTtl = obs.expiresAt !== null && nowMs >= obs.expiresAt.getTime();
  const expiredByAge = ageMs > maxAgeMs;

  if (obs.status === 'stale' || expiredByTtl || expiredByAge) {
    return { effectiveStatus: 'stale', isFresh: false, ageMs };
  }

  // A fresh stored observation served from the DB cache is truthfully labeled 'cached'
  // unless freshly written in the same instant; callers distinguish cache hit vs live fetch.
  return {
    effectiveStatus: obs.status === 'live' ? 'cached' : obs.status,
    isFresh: true,
    ageMs,
  };
}

export function attachFreshness(
  obs: PriceObservationRow,
  options: FreshnessOptions = {},
): ObservationWithFreshness {
  const freshness = computeObservationFreshness(obs, options);
  return {
    ...obs,
    effectiveStatus: freshness.effectiveStatus,
    isFresh: freshness.isFresh,
    ageMs: freshness.ageMs,
  };
}

/**
 * Mirrors PostgreSQL CONSTRAINT chk_gap_vs_value in TypeScript for fail-fast validation.
 */
export function assertObservationTruthInvariant(input: InsertObservationInput): void {
  if (input.status === 'gap') {
    if (input.valueCents !== null) {
      throw new Error('Truth invariant violation: status="gap" requires valueCents === null.');
    }
    if (!input.gapReason) {
      throw new Error('Truth invariant violation: status="gap" requires a named gapReason.');
    }
    return;
  }

  if (
    typeof input.valueCents !== 'number' ||
    !Number.isInteger(input.valueCents) ||
    input.valueCents < 0
  ) {
    throw new Error(
      `Truth invariant violation: status="${input.status}" requires a non-negative integer valueCents.`,
    );
  }
}

const OBSERVATION_SELECT_COLUMNS = `
  id,
  city_id,
  destination_city_id,
  component,
  provider,
  source_label,
  fetched_at,
  expires_at,
  depart_date,
  return_date,
  arrival_local_date,
  nights,
  travelers,
  value_cents,
  taxes_fees_cents,
  at_property_cents,
  currency,
  status,
  gap_reason,
  gap_detail,
  is_member_price,
  is_refundable,
  option_name,
  fare_or_room_spec,
  deep_link,
  refresh_run_id
`;

export class ObservationsRepository {
  readonly #db: QueryExecutor;

  constructor(db: QueryExecutor) {
    this.#db = db;
  }

  /**
   * Cache-first lookup returning the latest matching observation with computed freshness.
   * Uses strictly parameterized SQL ($1..$n).
   */
  async findCacheFirst(
    query: CacheLookupQuery,
    options: FreshnessOptions = {},
  ): Promise<ObservationWithFreshness | null> {
    const conditions: string[] = ['city_id = $1', 'component = $2', 'depart_date = $3'];
    const params: unknown[] = [query.cityId, query.component, query.departDate];

    if (query.destinationCityId !== undefined) {
      params.push(query.destinationCityId);
      conditions.push(`destination_city_id IS NOT DISTINCT FROM $${params.length}`);
    }

    if (query.returnDate !== undefined) {
      params.push(query.returnDate);
      conditions.push(`return_date IS NOT DISTINCT FROM $${params.length}`);
    }

    if (query.travelers !== undefined) {
      params.push(query.travelers);
      conditions.push(`travelers = $${params.length}`);
    }

    if (query.provider !== undefined) {
      params.push(query.provider);
      conditions.push(`provider = $${params.length}`);
    }

    if (query.excludeGaps) {
      conditions.push(`status <> 'gap'`);
    }

    if (query.excludeEstimates) {
      conditions.push(`status <> 'estimate'`);
    }

    const sql = `
      SELECT ${OBSERVATION_SELECT_COLUMNS}
      FROM price_observations
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        CASE WHEN status IN ('live', 'cached', 'stale') THEN 0 ELSE 1 END ASC,
        fetched_at DESC
      LIMIT 1
    `;

    const result = await this.#db.query<RawObservationRow>(sql, params);
    const row = result.rows[0];
    return row ? attachFreshness(mapObservationRow(row), options) : null;
  }

  async insertObservation(input: InsertObservationInput): Promise<PriceObservationRow> {
    assertObservationTruthInvariant(input);

    const result = await this.#db.query<RawObservationRow>(
      `INSERT INTO price_observations (
         city_id,
         destination_city_id,
         component,
         provider,
         source_label,
         fetched_at,
         expires_at,
         depart_date,
         return_date,
         arrival_local_date,
         nights,
         travelers,
         value_cents,
         taxes_fees_cents,
         at_property_cents,
         currency,
         status,
         gap_reason,
         gap_detail,
         is_member_price,
         is_refundable,
         option_name,
         fare_or_room_spec,
         deep_link,
         refresh_run_id
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
         $16, $17, $18, $19, $20, $21, $22, $23::jsonb, $24, $25
       )
       RETURNING ${OBSERVATION_SELECT_COLUMNS}`,
      [
        input.cityId,
        input.destinationCityId ?? null,
        input.component,
        input.provider,
        input.sourceLabel,
        input.fetchedAt.toISOString(),
        input.expiresAt ? input.expiresAt.toISOString() : null,
        input.departDate,
        input.returnDate ?? null,
        input.arrivalLocalDate ?? null,
        input.nights ?? null,
        input.travelers ?? 2,
        input.valueCents,
        input.taxesFeesCents ?? null,
        input.atPropertyCents ?? null,
        (input.currency ?? 'USD').toUpperCase(),
        input.status,
        input.status === 'gap' ? input.gapReason : null,
        input.gapDetail ?? null,
        input.isMemberPrice ?? false,
        input.isRefundable ?? null,
        input.optionName ?? null,
        JSON.stringify(input.fareOrRoomSpec ?? {}),
        input.deepLink ?? null,
        input.refreshRunId ?? null,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Insert price_observation failed to return inserted row.');
    }
    return mapObservationRow(row);
  }

  /**
   * Lists strictly same-date arrival-coherent summer destinations from
   * v_aligned_summer_destinations (excludes 'estimate' and 'gap' rows).
   * Strictly parameterized SQL ($1..$n).
   */
  async listAlignedSummerDestinations(
    filter: AlignedSummerFilter = {},
  ): Promise<AlignedSummerDestinationRow[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.region !== undefined) {
      params.push(filter.region);
      conditions.push(`region = $${params.length}`);
    }

    if (filter.travelers !== undefined) {
      params.push(filter.travelers);
      conditions.push(`travelers = $${params.length}`);
    }

    if (filter.minDepartDate !== undefined) {
      params.push(filter.minDepartDate);
      conditions.push(`flight_depart_date >= $${params.length}`);
    }

    if (filter.maxDepartDate !== undefined) {
      params.push(filter.maxDepartDate);
      conditions.push(`flight_depart_date <= $${params.length}`);
    }

    if (filter.excludeMemberPrices) {
      conditions.push(`is_member_price = FALSE`);
    }

    const safeLimit = Math.max(1, Math.min(500, Math.trunc(filter.limit ?? 200)));
    params.push(safeLimit);
    const limitParam = `$${params.length}`;

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        city_id,
        city_name,
        country_code,
        region,
        flight_observation_id,
        hotel_observation_id,
        flight_depart_date,
        arrival_local_date,
        hotel_checkin_date,
        return_date,
        nights,
        travelers,
        flight_cents,
        hotel_cents,
        at_property_cents,
        aligned_total_cents,
        currency,
        flight_status,
        hotel_status,
        flight_provider,
        hotel_provider,
        flight_source_label,
        hotel_source_label,
        flight_fetched_at,
        hotel_fetched_at,
        oldest_fetched_at,
        is_member_price,
        flight_option_name,
        hotel_option_name,
        flight_deep_link,
        hotel_deep_link
      FROM v_aligned_summer_destinations
      ${whereClause}
      ORDER BY aligned_total_cents ASC, city_name ASC
      LIMIT ${limitParam}
    `;

    const result = await this.#db.query<RawAlignedSummerRow>(sql, params);
    return result.rows.map(mapAlignedSummerRow);
  }

  async listLatestByCity(
    cityId: string,
    options: FreshnessOptions & { readonly limit?: number | undefined } = {},
  ): Promise<ObservationWithFreshness[]> {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(options.limit ?? 100)));
    const result = await this.#db.query<RawObservationRow>(
      `SELECT ${OBSERVATION_SELECT_COLUMNS}
       FROM price_observations
       WHERE city_id = $1
       ORDER BY fetched_at DESC
       LIMIT $2`,
      [cityId, safeLimit],
    );
    return result.rows.map((row) => attachFreshness(mapObservationRow(row), options));
  }
}
