import { toDate, type QueryExecutor, type QueryResultRow } from '../pool.js';
import type {
  CityRole,
  CityRow,
  ExcursionRow,
  ExcursionVerdict,
  QualitySource,
  UpsertCityInput,
  UpsertExcursionInput,
} from '../types.js';

interface RawCityRow extends QueryResultRow {
  id: string;
  name: string;
  country_code: string;
  region: string;
  iata_codes: string[];
  lat: number;
  lon: number;
  role: CityRole;
  quality_a: number;
  capacity_tau: number;
  n_eff: number | null;
  quality_source: QualitySource;
  z_offset_cell: string | null;
  modeled_hotel_cents: number | null;
  best_season_note: string | null;
  hero_photo_path: string | null;
  hero_photo_credit: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawExcursionRow extends QueryResultRow {
  id: string;
  city_id: string;
  name: string;
  category: string;
  verdict: ExcursionVerdict;
  platform: string;
  reviewer_origin_cell: string | null;
  raw_rating: number | null;
  review_count: number;
  shrunk_rating: number | null;
  calibrated_z: number | null;
  duration_hours: number | null;
  forum_verified: boolean;
  official_verified: boolean;
  photo_path: string | null;
  photo_credit: string | null;
  booking_url: string | null;
  booking_notes: string | null;
  created_at: Date | string;
}

function mapCityRow(row: RawCityRow): CityRow {
  return {
    id: row.id,
    name: row.name,
    countryCode: row.country_code.trim(),
    region: row.region,
    iataCodes: [...row.iata_codes],
    lat: Number(row.lat),
    lon: Number(row.lon),
    role: row.role,
    qualityA: Number(row.quality_a),
    capacityTau: Number(row.capacity_tau),
    nEff: row.n_eff === null ? null : Number(row.n_eff),
    qualitySource: row.quality_source,
    zOffsetCell: row.z_offset_cell,
    modeledHotelCents: row.modeled_hotel_cents === null ? null : Number(row.modeled_hotel_cents),
    bestSeasonNote: row.best_season_note,
    heroPhotoPath: row.hero_photo_path,
    heroPhotoCredit: row.hero_photo_credit,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

function mapExcursionRow(row: RawExcursionRow): ExcursionRow {
  return {
    id: row.id,
    cityId: row.city_id,
    name: row.name,
    category: row.category,
    verdict: row.verdict,
    platform: row.platform,
    reviewerOriginCell: row.reviewer_origin_cell,
    rawRating: row.raw_rating === null ? null : Number(row.raw_rating),
    reviewCount: Number(row.review_count),
    shrunkRating: row.shrunk_rating === null ? null : Number(row.shrunk_rating),
    calibratedZ: row.calibrated_z === null ? null : Number(row.calibrated_z),
    durationHours: row.duration_hours === null ? null : Number(row.duration_hours),
    forumVerified: Boolean(row.forum_verified),
    officialVerified: Boolean(row.official_verified),
    photoPath: row.photo_path,
    photoCredit: row.photo_credit,
    bookingUrl: row.booking_url,
    bookingNotes: row.booking_notes,
    createdAt: toDate(row.created_at),
  };
}

const CITY_SELECT_COLUMNS = `
  id,
  name,
  country_code,
  region,
  iata_codes,
  lat,
  lon,
  role,
  quality_a,
  capacity_tau,
  n_eff,
  quality_source,
  z_offset_cell,
  modeled_hotel_cents,
  best_season_note,
  hero_photo_path,
  hero_photo_credit,
  created_at,
  updated_at
`;

const EXCURSION_SELECT_COLUMNS = `
  id,
  city_id,
  name,
  category,
  verdict,
  platform,
  reviewer_origin_cell,
  raw_rating,
  review_count,
  shrunk_rating,
  calibrated_z,
  duration_hours,
  forum_verified,
  official_verified,
  photo_path,
  photo_credit,
  booking_url,
  booking_notes,
  created_at
`;

export class CitiesRepository {
  readonly #db: QueryExecutor;

  constructor(db: QueryExecutor) {
    this.#db = db;
  }

  async findById(id: string): Promise<CityRow | null> {
    const result = await this.#db.query<RawCityRow>(
      `SELECT ${CITY_SELECT_COLUMNS}
       FROM cities
       WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapCityRow(row) : null;
  }

  async listAll(): Promise<CityRow[]> {
    const result = await this.#db.query<RawCityRow>(
      `SELECT ${CITY_SELECT_COLUMNS}
       FROM cities
       ORDER BY region ASC, quality_a DESC, name ASC`,
    );
    return result.rows.map(mapCityRow);
  }

  async listByRegion(region: string): Promise<CityRow[]> {
    const result = await this.#db.query<RawCityRow>(
      `SELECT ${CITY_SELECT_COLUMNS}
       FROM cities
       WHERE region = $1
       ORDER BY quality_a DESC, name ASC`,
      [region],
    );
    return result.rows.map(mapCityRow);
  }

  async upsertCity(input: UpsertCityInput): Promise<CityRow> {
    const result = await this.#db.query<RawCityRow>(
      `INSERT INTO cities (
         id,
         name,
         country_code,
         region,
         iata_codes,
         lat,
         lon,
         role,
         quality_a,
         capacity_tau,
         n_eff,
         quality_source,
         z_offset_cell,
         modeled_hotel_cents,
         best_season_note,
         hero_photo_path,
         hero_photo_credit
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
       )
       ON CONFLICT (id) DO UPDATE SET
         name                = EXCLUDED.name,
         country_code        = EXCLUDED.country_code,
         region              = EXCLUDED.region,
         iata_codes          = EXCLUDED.iata_codes,
         lat                 = EXCLUDED.lat,
         lon                 = EXCLUDED.lon,
         role                = EXCLUDED.role,
         quality_a           = EXCLUDED.quality_a,
         capacity_tau        = EXCLUDED.capacity_tau,
         n_eff               = EXCLUDED.n_eff,
         quality_source      = EXCLUDED.quality_source,
         z_offset_cell       = EXCLUDED.z_offset_cell,
         modeled_hotel_cents = EXCLUDED.modeled_hotel_cents,
         best_season_note    = EXCLUDED.best_season_note,
         hero_photo_path     = EXCLUDED.hero_photo_path,
         hero_photo_credit   = EXCLUDED.hero_photo_credit,
         updated_at          = NOW()
       RETURNING ${CITY_SELECT_COLUMNS}`,
      [
        input.id,
        input.name,
        input.countryCode.toUpperCase(),
        input.region,
        [...input.iataCodes],
        input.lat,
        input.lon,
        input.role,
        input.qualityA,
        input.capacityTau,
        input.nEff ?? null,
        input.qualitySource,
        input.zOffsetCell ?? null,
        input.modeledHotelCents ?? null,
        input.bestSeasonNote ?? null,
        input.heroPhotoPath ?? null,
        input.heroPhotoCredit ?? null,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error(`Upsert city failed to return row for id=${input.id}`);
    }
    return mapCityRow(row);
  }

  async listExcursionsForCity(cityId: string, limit = 50): Promise<ExcursionRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const result = await this.#db.query<RawExcursionRow>(
      `SELECT ${EXCURSION_SELECT_COLUMNS}
       FROM excursions
       WHERE city_id = $1
       ORDER BY calibrated_z DESC NULLS LAST, review_count DESC, name ASC
       LIMIT $2`,
      [cityId, safeLimit],
    );
    return result.rows.map(mapExcursionRow);
  }

  async upsertExcursion(input: UpsertExcursionInput): Promise<ExcursionRow> {
    const result = await this.#db.query<RawExcursionRow>(
      `INSERT INTO excursions (
         id,
         city_id,
         name,
         category,
         verdict,
         platform,
         reviewer_origin_cell,
         raw_rating,
         review_count,
         shrunk_rating,
         calibrated_z,
         duration_hours,
         forum_verified,
         official_verified,
         photo_path,
         photo_credit,
         booking_url,
         booking_notes
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
       )
       ON CONFLICT (id) DO UPDATE SET
         city_id              = EXCLUDED.city_id,
         name                 = EXCLUDED.name,
         category             = EXCLUDED.category,
         verdict              = EXCLUDED.verdict,
         platform             = EXCLUDED.platform,
         reviewer_origin_cell = EXCLUDED.reviewer_origin_cell,
         raw_rating           = EXCLUDED.raw_rating,
         review_count         = EXCLUDED.review_count,
         shrunk_rating        = EXCLUDED.shrunk_rating,
         calibrated_z         = EXCLUDED.calibrated_z,
         duration_hours       = EXCLUDED.duration_hours,
         forum_verified       = EXCLUDED.forum_verified,
         official_verified    = EXCLUDED.official_verified,
         photo_path           = EXCLUDED.photo_path,
         photo_credit         = EXCLUDED.photo_credit,
         booking_url          = EXCLUDED.booking_url,
         booking_notes        = EXCLUDED.booking_notes
       RETURNING ${EXCURSION_SELECT_COLUMNS}`,
      [
        input.id,
        input.cityId,
        input.name,
        input.category,
        input.verdict,
        input.platform,
        input.reviewerOriginCell ?? null,
        input.rawRating ?? null,
        input.reviewCount ?? 0,
        input.shrunkRating ?? null,
        input.calibratedZ ?? null,
        input.durationHours ?? null,
        input.forumVerified ?? false,
        input.officialVerified ?? false,
        input.photoPath ?? null,
        input.photoCredit ?? null,
        input.bookingUrl ?? null,
        input.bookingNotes ?? null,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error(`Upsert excursion failed to return row for id=${input.id}`);
    }
    return mapExcursionRow(row);
  }
}
