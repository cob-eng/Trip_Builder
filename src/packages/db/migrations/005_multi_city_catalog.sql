-- TripBuilderPort Migration 005: Multi-City Catalog (Tier 1 US + Collections)
-- Strictly additive static catalog tables alongside Explore 110:
--   Never alters 001..004 tables, v_aligned_summer_destinations, or pg.types parsers.

BEGIN;

CREATE TABLE IF NOT EXISTS destinations (
  city_slug TEXT PRIMARY KEY CHECK (length(trim(city_slug)) > 0),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  country_code CHAR(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  admin1_code TEXT NULL,
  region_cluster TEXT NOT NULL CHECK (length(trim(region_cluster)) > 0),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90.0 AND 90.0),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180.0 AND 180.0),
  timezone_iana TEXT NOT NULL CHECK (length(trim(timezone_iana)) > 0),
  catalog_tier SMALLINT NOT NULL DEFAULT 1 CHECK (catalog_tier IN (1, 2)),
  context TEXT NOT NULL DEFAULT 'urban_culinary',
  food_score DOUBLE PRECISION NULL CHECK (food_score IS NULL OR (food_score >= 0.0 AND food_score <= 10.0)),
  sights_score DOUBLE PRECISION NULL CHECK (sights_score IS NULL OR (sights_score >= 0.0 AND sights_score <= 10.0)),
  beach_nature_score DOUBLE PRECISION NULL CHECK (beach_nature_score IS NULL OR (beach_nature_score >= 0.0 AND beach_nature_score <= 10.0)),
  tau_food_nights DOUBLE PRECISION NULL CHECK (tau_food_nights IS NULL OR tau_food_nights > 0.0),
  tau_sights_nights DOUBLE PRECISION NULL CHECK (tau_sights_nights IS NULL OR tau_sights_nights > 0.0),
  tau_beach_nature_nights DOUBLE PRECISION NULL CHECK (tau_beach_nature_nights IS NULL OR tau_beach_nature_nights > 0.0),
  cuisine_family TEXT NULL,
  cuisine_tags TEXT[] NOT NULL DEFAULT '{}',
  enrichment_source TEXT NULL,
  enriched_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_destinations_country_tier
  ON destinations (country_code, catalog_tier);

CREATE INDEX IF NOT EXISTS idx_destinations_unenriched
  ON destinations (catalog_tier, city_slug)
  WHERE enriched_at IS NULL;

CREATE TABLE IF NOT EXISTS airports (
  iata_code TEXT PRIMARY KEY CHECK (iata_code ~ '^[A-Z]{3}$'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  faa_hub_class TEXT NOT NULL CHECK (faa_hub_class IN ('large', 'medium', 'small', 'nonhub')),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90.0 AND 90.0),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180.0 AND 180.0),
  timezone_iana TEXT NOT NULL CHECK (length(trim(timezone_iana)) > 0)
);

CREATE TABLE IF NOT EXISTS destination_airports (
  city_slug TEXT NOT NULL REFERENCES destinations (city_slug) ON DELETE CASCADE,
  iata_code TEXT NOT NULL REFERENCES airports (iata_code) ON DELETE CASCADE,
  transfer_minutes SMALLINT NOT NULL CHECK (transfer_minutes >= 0),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (city_slug, iata_code)
);

CREATE INDEX IF NOT EXISTS idx_destination_airports_iata
  ON destination_airports (iata_code);

CREATE TABLE IF NOT EXISTS corridor_edges (
  from_city_slug TEXT NOT NULL REFERENCES destinations (city_slug) ON DELETE CASCADE,
  to_city_slug TEXT NOT NULL REFERENCES destinations (city_slug) ON DELETE CASCADE,
  distance_km INTEGER NOT NULL CHECK (distance_km > 0 AND distance_km <= 1200),
  rail_available BOOLEAN NOT NULL DEFAULT FALSE,
  est_rail_minutes SMALLINT NULL CHECK (est_rail_minutes IS NULL OR est_rail_minutes > 0),
  est_drive_minutes SMALLINT NOT NULL CHECK (est_drive_minutes > 0),
  PRIMARY KEY (from_city_slug, to_city_slug),
  CONSTRAINT chk_corridor_distinct_cities CHECK (from_city_slug <> to_city_slug)
);

CREATE INDEX IF NOT EXISTS idx_corridor_edges_rail
  ON corridor_edges (from_city_slug, to_city_slug)
  WHERE rail_available = TRUE;

CREATE TABLE IF NOT EXISTS catalog_collections (
  collection_slug TEXT NOT NULL CHECK (length(trim(collection_slug)) > 0),
  city_slug TEXT NOT NULL REFERENCES destinations (city_slug) ON DELETE CASCADE,
  display_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_slug, city_slug)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_api_user') THEN
    GRANT SELECT ON TABLE public.destinations, public.airports, public.destination_airports, public.corridor_edges, public.catalog_collections TO web_api_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'worker_user') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.destinations, public.airports, public.destination_airports, public.corridor_edges, public.catalog_collections TO worker_user;
  END IF;
END $$;

COMMIT;
