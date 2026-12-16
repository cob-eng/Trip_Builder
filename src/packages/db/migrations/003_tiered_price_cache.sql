-- TripBuilderPort Tiered Price Cache Schema (PostgreSQL 16)
-- Additive migration (v4 Agent-Audited):
--   1. Strict BookableMoney vs. ModeledMoney isolation via price_money_tier enum + CHECK constraints.
--   2. Guaranteed Pareto-frontier (stops_bucket) and Edit/card-program routing (has_card_program) indexes.
--   3. Exact same-date & open-jaw alignment support via arrival_local_date, arrival_local_time,
--      and generated return_date_key = COALESCE(return_local_date, DATE '0001-01-01').
--   4. PG 16 HOT-update-safe fillfactor=85 + BRIN minmax-multi indexes on volatile expires_at.
--   5. 2 KB raw_metadata ceiling (Neon Free Tier 0.5 GB hygiene).

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'price_money_tier') THEN
    CREATE TYPE price_money_tier AS ENUM ('bookable', 'modeled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flight_stops_bucket') THEN
    CREATE TYPE flight_stops_bucket AS ENUM ('nonstop', 'one_stop', 'multi_stop');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'cache_gap_entity') THEN
    CREATE TYPE cache_gap_entity AS ENUM ('flight_arc', 'hotel_stay', 'excursion');
  END IF;
END $$;

-- 1. Directional dated flight arcs (Pareto-guaranteed stops_bucket + open-jaw/RT separation)
CREATE TABLE IF NOT EXISTS flight_arc_cache (
  id BIGSERIAL PRIMARY KEY,
  money_tier price_money_tier NOT NULL,
  origin_iata TEXT NOT NULL CHECK (origin_iata ~ '^[A-Z]{3}$'),
  destination_iata TEXT NOT NULL CHECK (destination_iata ~ '^[A-Z]{3}$'),
  depart_local_date DATE NOT NULL,
  arrival_local_date DATE NOT NULL,
  arrival_local_time TIME NULL,
  return_local_date DATE NULL,
  return_date_key DATE GENERATED ALWAYS AS (COALESCE(return_local_date, DATE '0001-01-01')) STORED,
  passengers SMALLINT NOT NULL DEFAULT 2 CHECK (passengers > 0),
  stops_bucket flight_stops_bucket NOT NULL DEFAULT 'nonstop',
  stops SMALLINT NULL CHECK (stops IS NULL OR stops >= 0),
  duration_minutes INTEGER NULL CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  currency_code TEXT NOT NULL DEFAULT 'USD' CHECK (currency_code ~ '^[A-Z]{3}$'),
  carrier_code TEXT NULL CHECK (carrier_code IS NULL OR length(carrier_code) <= 8),
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  deep_link_url TEXT NULL,
  source TEXT NOT NULL CHECK (length(trim(source)) > 0),
  provider_offer_id TEXT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stale_after_hours INTEGER NOT NULL CHECK (stale_after_hours > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

  CONSTRAINT chk_flight_dates CHECK (arrival_local_date >= depart_local_date),
  CONSTRAINT chk_flight_return CHECK (return_local_date IS NULL OR return_local_date >= arrival_local_date),
  CONSTRAINT chk_flight_expiry CHECK (expires_at > observed_at),
  CONSTRAINT chk_flight_meta_size CHECK (pg_column_size(raw_metadata) <= 2048),
  CONSTRAINT chk_flight_bookable_invariants CHECK (
    money_tier <> 'bookable' OR (
      tax_inclusive = TRUE
      AND deep_link_url IS NOT NULL
      AND length(trim(deep_link_url)) > 0
      AND stale_after_hours <= 1
    )
  )
) WITH (
  fillfactor = 85,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_flight_arc_bookable
  ON flight_arc_cache (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, source
  )
  WHERE money_tier = 'bookable';

CREATE UNIQUE INDEX IF NOT EXISTS uq_flight_arc_modeled
  ON flight_arc_cache (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, source
  )
  WHERE money_tier = 'modeled';

-- stops_bucket placed before total_cents ASC for guaranteed per-bucket Pareto index seeks
CREATE INDEX IF NOT EXISTS idx_flight_arc_bookable_lookup
  ON flight_arc_cache (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, total_cents ASC
  )
  WHERE money_tier = 'bookable';

CREATE INDEX IF NOT EXISTS idx_flight_arc_modeled_lookup
  ON flight_arc_cache (
    origin_iata, destination_iata, depart_local_date, return_date_key,
    passengers, currency_code, stops_bucket, total_cents ASC
  )
  WHERE money_tier = 'modeled';

-- PG 16 HOT-safe BRIN minmax-multi index for pruning
CREATE INDEX IF NOT EXISTS idx_flight_arc_expires_brin
  ON flight_arc_cache USING brin (expires_at timestamptz_minmax_multi_ops)
  WITH (pages_per_range = 32, autosummarize = on);

-- 2. Aligned hotel stay blocks (multi-property + Edit/card-program routing parity)
CREATE TABLE IF NOT EXISTS hotel_stay_cache (
  id BIGSERIAL PRIMARY KEY,
  money_tier price_money_tier NOT NULL,
  city_slug TEXT NOT NULL CHECK (length(trim(city_slug)) > 0),
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  nights SMALLINT GENERATED ALWAYS AS (check_out_date - check_in_date) STORED,
  adults SMALLINT NOT NULL DEFAULT 2 CHECK (adults > 0),
  tier_band TEXT NOT NULL DEFAULT 'mid' CHECK (tier_band IN ('budget', 'mid', 'upscale', 'luxury')),
  property_key TEXT NOT NULL CHECK (length(trim(property_key)) > 0),
  property_name TEXT NULL,
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  nightly_cents INTEGER NOT NULL CHECK (nightly_cents >= 0),
  currency_code TEXT NOT NULL DEFAULT 'USD' CHECK (currency_code ~ '^[A-Z]{3}$'),
  is_prepaid BOOLEAN NOT NULL DEFAULT FALSE,
  is_refundable BOOLEAN NOT NULL DEFAULT FALSE,
  card_program_tags TEXT[] NOT NULL DEFAULT '{}',
  has_card_program BOOLEAN GENERATED ALWAYS AS (cardinality(card_program_tags) > 0) STORED,
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  deep_link_url TEXT NULL,
  source TEXT NOT NULL CHECK (length(trim(source)) > 0),
  observed_at TIMESTAMPTZ NOT NULL,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stale_after_hours INTEGER NOT NULL CHECK (stale_after_hours > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

  CONSTRAINT chk_hotel_dates CHECK (check_out_date > check_in_date),
  CONSTRAINT chk_hotel_expiry CHECK (expires_at > observed_at),
  CONSTRAINT chk_hotel_meta_size CHECK (pg_column_size(raw_metadata) <= 2048),
  CONSTRAINT chk_hotel_rate_consistency CHECK (
    ABS(total_cents - (nightly_cents * (check_out_date - check_in_date))) <= (check_out_date - check_in_date)
  ),
  CONSTRAINT chk_hotel_bookable_invariants CHECK (
    money_tier <> 'bookable' OR (
      tax_inclusive = TRUE
      AND deep_link_url IS NOT NULL
      AND length(trim(deep_link_url)) > 0
      AND stale_after_hours <= 24
    )
  )
) WITH (
  fillfactor = 85,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hotel_stay_bookable
  ON hotel_stay_cache (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, property_key, source
  )
  WHERE money_tier = 'bookable';

CREATE UNIQUE INDEX IF NOT EXISTS uq_hotel_stay_modeled
  ON hotel_stay_cache (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, property_key, source
  )
  WHERE money_tier = 'modeled';

CREATE INDEX IF NOT EXISTS idx_hotel_stay_bookable_lookup
  ON hotel_stay_cache (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, total_cents ASC
  )
  WHERE money_tier = 'bookable';

-- Dedicated partial index guarantees card-program / Edit properties are never starved by cheaper non-Edit rooms
CREATE INDEX IF NOT EXISTS idx_hotel_stay_bookable_card_lookup
  ON hotel_stay_cache (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, total_cents ASC
  )
  WHERE money_tier = 'bookable' AND has_card_program = TRUE;

CREATE INDEX IF NOT EXISTS idx_hotel_stay_modeled_lookup
  ON hotel_stay_cache (
    city_slug, check_in_date, check_out_date, adults,
    tier_band, currency_code, total_cents ASC
  )
  WHERE money_tier = 'modeled';

CREATE INDEX IF NOT EXISTS idx_hotel_stay_expires_brin
  ON hotel_stay_cache USING brin (expires_at timestamptz_minmax_multi_ops)
  WITH (pages_per_range = 32, autosummarize = on);

-- 3. Excursion price cache (168h TTL per status.ts)
CREATE TABLE IF NOT EXISTS excursion_price_cache (
  id BIGSERIAL PRIMARY KEY,
  money_tier price_money_tier NOT NULL,
  city_slug TEXT NOT NULL CHECK (length(trim(city_slug)) > 0),
  excursion_slug TEXT NOT NULL CHECK (length(trim(excursion_slug)) > 0),
  title TEXT NOT NULL,
  for_two_cents INTEGER NOT NULL CHECK (for_two_cents >= 0),
  currency_code TEXT NOT NULL DEFAULT 'USD' CHECK (currency_code ~ '^[A-Z]{3}$'),
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  deep_link_url TEXT NULL,
  source TEXT NOT NULL CHECK (length(trim(source)) > 0),
  observed_at TIMESTAMPTZ NOT NULL,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stale_after_hours INTEGER NOT NULL CHECK (stale_after_hours > 0),
  expires_at TIMESTAMPTZ NOT NULL,

  CONSTRAINT chk_excursion_expiry CHECK (expires_at > observed_at),
  CONSTRAINT chk_excursion_bookable_invariants CHECK (
    money_tier <> 'bookable' OR (
      tax_inclusive = TRUE
      AND deep_link_url IS NOT NULL
      AND length(trim(deep_link_url)) > 0
      AND stale_after_hours <= 168
    )
  )
) WITH (
  fillfactor = 85,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_excursion_bookable
  ON excursion_price_cache (city_slug, excursion_slug, currency_code, source)
  WHERE money_tier = 'bookable';

CREATE UNIQUE INDEX IF NOT EXISTS uq_excursion_modeled
  ON excursion_price_cache (city_slug, excursion_slug, currency_code, source)
  WHERE money_tier = 'modeled';

CREATE INDEX IF NOT EXISTS idx_excursion_expires_brin
  ON excursion_price_cache USING brin (expires_at timestamptz_minmax_multi_ops)
  WITH (pages_per_range = 32, autosummarize = on);

-- 4. Route/slot negative-cache table (canonical lookup_key; cleared on fresh BookableMoney upsert)
-- Includes all 9 GapReasonCode values from @tripbuilder/truth/src/status.ts & docs/INVARIANTS.md
CREATE TABLE IF NOT EXISTS price_gap_cache (
  entity_type cache_gap_entity NOT NULL,
  lookup_key TEXT NOT NULL CHECK (length(trim(lookup_key)) > 0),
  source TEXT NOT NULL CHECK (length(trim(source)) > 0),
  gap_reason TEXT NOT NULL CHECK (gap_reason IN (
    'no_coverage',
    'provider_cooldown',
    'portal_gated',
    'not_researched',
    'beyond_booking_window',
    'no_bookable_option',
    'login_wall',
    'unverified_date_slot',
    'unaligned_dates'
  )),
  detail TEXT NULL,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (entity_type, lookup_key, source),
  CONSTRAINT chk_gap_expiry CHECK (expires_at > observed_at)
) WITH (
  fillfactor = 85,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

CREATE INDEX IF NOT EXISTS idx_price_gap_expires_brin
  ON price_gap_cache USING brin (expires_at timestamptz_minmax_multi_ops)
  WITH (pages_per_range = 32, autosummarize = on);

-- 5. Shared serverless provider cooldown state (auto-resets consecutive_hits after 15m recovery)
CREATE TABLE IF NOT EXISTS provider_cooldown_state (
  provider_id TEXT PRIMARY KEY CHECK (length(trim(provider_id)) > 0),
  http_status SMALLINT NOT NULL DEFAULT 429,
  cooldown_until TIMESTAMPTZ NOT NULL,
  consecutive_hits INTEGER NOT NULL DEFAULT 1 CHECK (consecutive_hits > 0),
  last_error TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
) WITH (
  fillfactor = 70,
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02
);

COMMIT;
