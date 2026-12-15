-- TripBuilderPort Core Schema (PostgreSQL 16)
-- Executed automatically on container init via /docker-entrypoint-initdb.d
-- Enforces truth discipline:
--   1. Every price observation carries named source, fetched_at, and truth status.
--   2. Gap rows MUST have NULL value_cents and a non-null enumerated gap_reason.
--   3. Non-gap rows MUST have non-negative integer value_cents.
--   4. Aligned summer totals join ONLY same-date arrival-coherent bookable flight + hotel rows
--      and strictly exclude 'estimate' and 'gap' statuses.

BEGIN;

-- ============================================================================
-- 1. CITIES
-- ============================================================================
CREATE TABLE IF NOT EXISTS cities (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    country_code        CHAR(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    region              TEXT NOT NULL,
    iata_codes          TEXT[] NOT NULL DEFAULT '{}',
    lat                 DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90.0 AND 90.0),
    lon                 DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180.0 AND 180.0),
    role                TEXT NOT NULL CHECK (role IN ('anchor', 'extension', 'day_trip', 'gateway')),
    quality_a           DOUBLE PRECISION NOT NULL CHECK (quality_a > 0.0 AND quality_a <= 15.0),
    capacity_tau        DOUBLE PRECISION NOT NULL CHECK (capacity_tau > 0.0 AND capacity_tau <= 20.0),
    n_eff               DOUBLE PRECISION CHECK (n_eff IS NULL OR n_eff >= 0.0),
    quality_source      TEXT NOT NULL CHECK (quality_source IN ('hand_prior', 'measured_excursion_z', 'blended')),
    z_offset_cell       TEXT,
    modeled_hotel_cents INTEGER CHECK (modeled_hotel_cents IS NULL OR modeled_hotel_cents >= 0),
    best_season_note    TEXT,
    hero_photo_path     TEXT,
    hero_photo_credit   TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cities_region_role
    ON cities (region, role);

CREATE INDEX IF NOT EXISTS idx_cities_iata_gin
    ON cities USING GIN (iata_codes);

-- ============================================================================
-- 2. EXCURSIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS excursions (
    id                    TEXT PRIMARY KEY,
    city_id               TEXT NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
    name                  TEXT NOT NULL,
    category              TEXT NOT NULL,
    verdict               TEXT NOT NULL CHECK (verdict IN ('anchor', 'recommended', 'optional', 'skip', 'unverified')),
    platform              TEXT NOT NULL,
    reviewer_origin_cell  TEXT,
    raw_rating            DOUBLE PRECISION CHECK (raw_rating IS NULL OR (raw_rating >= 0.0 AND raw_rating <= 10.0)),
    review_count          INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
    shrunk_rating         DOUBLE PRECISION,
    calibrated_z          DOUBLE PRECISION,
    duration_hours        DOUBLE PRECISION CHECK (duration_hours IS NULL OR duration_hours > 0.0),
    forum_verified        BOOLEAN NOT NULL DEFAULT FALSE,
    official_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    photo_path            TEXT,
    photo_credit          TEXT,
    booking_url           TEXT,
    booking_notes         TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_excursions_city_calibrated_z
    ON excursions (city_id, calibrated_z DESC NULLS LAST);

-- ============================================================================
-- 3. PROVIDER REFRESH RUNS
-- ============================================================================
CREATE TABLE IF NOT EXISTS provider_refresh_runs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    epoch_id        TEXT NOT NULL,
    lane_id         SMALLINT NOT NULL CHECK (lane_id BETWEEN 1 AND 8),
    provider        TEXT NOT NULL,
    batch_index     INTEGER NOT NULL CHECK (batch_index >= 0),
    status          TEXT NOT NULL CHECK (status IN ('running', 'completed', 'partial', 'cooldown', 'paused', 'failed')),
    rows_written    INTEGER NOT NULL DEFAULT 0 CHECK (rows_written >= 0),
    gaps_recorded   INTEGER NOT NULL DEFAULT 0 CHECK (gaps_recorded >= 0),
    http_429_count  INTEGER NOT NULL DEFAULT 0 CHECK (http_429_count >= 0),
    cooldown_until  TIMESTAMPTZ,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at     TIMESTAMPTZ,
    notes           TEXT,
    CONSTRAINT chk_refresh_run_times CHECK (finished_at IS NULL OR finished_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_refresh_runs_provider_started
    ON provider_refresh_runs (provider, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_refresh_runs_epoch_lane
    ON provider_refresh_runs (epoch_id, lane_id, batch_index);

CREATE INDEX IF NOT EXISTS idx_refresh_runs_active_cooldown
    ON provider_refresh_runs (provider, cooldown_until DESC)
    WHERE cooldown_until IS NOT NULL;

-- ============================================================================
-- 4. PRICE OBSERVATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS price_observations (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id              TEXT NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
    destination_city_id  TEXT REFERENCES cities (id) ON DELETE CASCADE,
    component            TEXT NOT NULL CHECK (component IN ('flight', 'hotel', 'hop', 'excursion', 'ground')),
    provider             TEXT NOT NULL,
    source_label         TEXT NOT NULL,
    fetched_at           TIMESTAMPTZ NOT NULL,
    expires_at           TIMESTAMPTZ,
    depart_date          DATE NOT NULL,
    return_date          DATE,
    arrival_local_date   DATE,
    nights               SMALLINT CHECK (nights IS NULL OR nights >= 0),
    travelers            SMALLINT NOT NULL DEFAULT 2 CHECK (travelers > 0),
    value_cents          INTEGER,
    taxes_fees_cents     INTEGER CHECK (taxes_fees_cents IS NULL OR taxes_fees_cents >= 0),
    at_property_cents    INTEGER CHECK (at_property_cents IS NULL OR at_property_cents >= 0),
    currency             CHAR(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
    status               TEXT NOT NULL CHECK (status IN ('live', 'cached', 'stale', 'estimate', 'gap')),
    gap_reason           TEXT CHECK (
        gap_reason IS NULL OR gap_reason IN (
            'no_coverage',
            'provider_cooldown',
            'portal_gated',
            'origin_mismatch',
            'sold_out',
            'not_yet_on_sale',
            'unverified_date_slot',
            'not_researched',
            'login_wall',
            'rate_limited'
        )
    ),
    gap_detail           TEXT,
    is_member_price      BOOLEAN NOT NULL DEFAULT FALSE,
    is_refundable        BOOLEAN,
    option_name          TEXT,
    fare_or_room_spec    JSONB NOT NULL DEFAULT '{}'::jsonb,
    deep_link            TEXT,
    refresh_run_id       UUID REFERENCES provider_refresh_runs (id) ON DELETE SET NULL,
    CONSTRAINT chk_gap_vs_value CHECK (
        (status = 'gap' AND value_cents IS NULL AND gap_reason IS NOT NULL)
        OR (status <> 'gap' AND value_cents IS NOT NULL AND value_cents >= 0)
    ),
    CONSTRAINT chk_return_after_depart CHECK (
        return_date IS NULL OR return_date >= depart_date
    ),
    CONSTRAINT chk_arrival_not_before_depart CHECK (
        arrival_local_date IS NULL OR arrival_local_date >= depart_date
    )
);

-- Primary cache-first lookup index
CREATE INDEX IF NOT EXISTS idx_price_obs_lookup
    ON price_observations (city_id, component, depart_date, return_date, travelers, fetched_at DESC);

-- Inter-city directional hop lookup index
CREATE INDEX IF NOT EXISTS idx_price_obs_hop
    ON price_observations (city_id, destination_city_id, component, depart_date, fetched_at DESC)
    WHERE destination_city_id IS NOT NULL;

-- Provider recency & audit index
CREATE INDEX IF NOT EXISTS idx_price_obs_provider_fetched
    ON price_observations (provider, fetched_at DESC);

-- Partial indexes supporting v_aligned_summer_destinations
CREATE INDEX IF NOT EXISTS idx_price_obs_aligned_flights
    ON price_observations (city_id, arrival_local_date, return_date, travelers, fetched_at DESC)
    WHERE component = 'flight'
      AND status IN ('live', 'cached', 'stale')
      AND arrival_local_date IS NOT NULL
      AND return_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_price_obs_aligned_hotels
    ON price_observations (city_id, depart_date, return_date, travelers, fetched_at DESC)
    WHERE component = 'hotel'
      AND status IN ('live', 'cached', 'stale')
      AND return_date IS NOT NULL;

-- ============================================================================
-- 5. TRIP SNAPSHOTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS trip_snapshots (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                  TEXT NOT NULL UNIQUE,
    title                 TEXT NOT NULL,
    template              TEXT NOT NULL CHECK (template IN ('robbie', 'five_cities', 'china', 'dream', 'custom')),
    is_shareable          BOOLEAN NOT NULL DEFAULT FALSE,
    spec_json             JSONB NOT NULL,
    solution_json         JSONB NOT NULL,
    bookable_total_cents  INTEGER CHECK (bookable_total_cents IS NULL OR bookable_total_cents >= 0),
    is_partial_total      BOOLEAN NOT NULL DEFAULT FALSE,
    truth_summary         JSONB NOT NULL DEFAULT '{}'::jsonb,
    exported_html         TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_snapshots_created_at
    ON trip_snapshots (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trip_snapshots_shareable_created
    ON trip_snapshots (is_shareable, created_at DESC);

-- ============================================================================
-- 6. VIEW: v_aligned_summer_destinations
-- Strict same-date arrival-coherence join:
--   f.arrival_local_date = h.depart_date AND f.return_date = h.return_date
-- Excludes 'estimate' and 'gap' rows so modeled/missing dollars NEVER enter
-- headline aligned totals.
-- ============================================================================
CREATE OR REPLACE VIEW v_aligned_summer_destinations AS
WITH latest_flights AS (
    SELECT DISTINCT ON (city_id, depart_date, arrival_local_date, return_date, travelers)
        id,
        city_id,
        provider,
        source_label,
        fetched_at,
        expires_at,
        depart_date,
        arrival_local_date,
        return_date,
        travelers,
        value_cents,
        taxes_fees_cents,
        currency,
        status,
        is_member_price,
        option_name,
        deep_link
    FROM price_observations
    WHERE component = 'flight'
      AND status IN ('live', 'cached', 'stale')
      AND status NOT IN ('estimate', 'gap')
      AND value_cents IS NOT NULL
      AND arrival_local_date IS NOT NULL
      AND return_date IS NOT NULL
    ORDER BY
        city_id,
        depart_date,
        arrival_local_date,
        return_date,
        travelers,
        fetched_at DESC,
        value_cents ASC
),
latest_hotels AS (
    SELECT DISTINCT ON (city_id, depart_date, return_date, travelers)
        id,
        city_id,
        provider,
        source_label,
        fetched_at,
        expires_at,
        depart_date,
        return_date,
        nights,
        travelers,
        value_cents,
        taxes_fees_cents,
        at_property_cents,
        currency,
        status,
        is_member_price,
        option_name,
        deep_link
    FROM price_observations
    WHERE component = 'hotel'
      AND status IN ('live', 'cached', 'stale')
      AND status NOT IN ('estimate', 'gap')
      AND value_cents IS NOT NULL
      AND return_date IS NOT NULL
    ORDER BY
        city_id,
        depart_date,
        return_date,
        travelers,
        fetched_at DESC,
        value_cents ASC
)
SELECT
    c.id AS city_id,
    c.name AS city_name,
    c.country_code,
    c.region,
    f.id AS flight_observation_id,
    h.id AS hotel_observation_id,
    f.depart_date AS flight_depart_date,
    f.arrival_local_date,
    h.depart_date AS hotel_checkin_date,
    f.return_date,
    COALESCE(h.nights, (h.return_date - h.depart_date)::SMALLINT) AS nights,
    f.travelers,
    f.value_cents AS flight_cents,
    h.value_cents AS hotel_cents,
    COALESCE(h.at_property_cents, 0) AS at_property_cents,
    (f.value_cents + h.value_cents + COALESCE(h.at_property_cents, 0)) AS aligned_total_cents,
    f.currency,
    f.status AS flight_status,
    h.status AS hotel_status,
    f.provider AS flight_provider,
    h.provider AS hotel_provider,
    f.source_label AS flight_source_label,
    h.source_label AS hotel_source_label,
    f.fetched_at AS flight_fetched_at,
    h.fetched_at AS hotel_fetched_at,
    LEAST(f.fetched_at, h.fetched_at) AS oldest_fetched_at,
    (f.is_member_price OR h.is_member_price) AS is_member_price,
    f.option_name AS flight_option_name,
    h.option_name AS hotel_option_name,
    f.deep_link AS flight_deep_link,
    h.deep_link AS hotel_deep_link
FROM latest_flights f
INNER JOIN latest_hotels h
    ON f.city_id = h.city_id
   AND f.travelers = h.travelers
   AND f.currency = h.currency
   AND f.arrival_local_date = h.depart_date
   AND f.return_date = h.return_date
INNER JOIN cities c
    ON c.id = f.city_id;

COMMIT;
