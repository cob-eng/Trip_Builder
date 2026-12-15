-- TripBuilderPort Dev / Validation Tables (PostgreSQL 16)
-- Strictly for offline calibration, expert-corpus scoring, and bookability proof gates.
-- NEVER expose these tables in shareable production snapshots or public endpoints.

BEGIN;

-- ============================================================================
-- 1. EXPERT ROUTES (mirrors bundle/data/expert-corpus.csv)
-- ============================================================================
CREATE TABLE IF NOT EXISTS expert_routes (
    route_id               TEXT PRIMARY KEY,
    source                 TEXT NOT NULL,
    operator_or_publisher  TEXT NOT NULL,
    route_name             TEXT NOT NULL,
    region                 TEXT NOT NULL,
    countries              TEXT[] NOT NULL DEFAULT '{}',
    city_sequence          TEXT[] NOT NULL DEFAULT '{}',
    nights_sequence        INTEGER[],
    total_nights           INTEGER CHECK (total_nights IS NULL OR total_nights >= 0),
    stops                  INTEGER NOT NULL CHECK (stops > 0),
    season                 TEXT,
    budget_tier            TEXT,
    source_url             TEXT NOT NULL,
    accessed_date          DATE NOT NULL,
    notes                  TEXT,
    route_family_id        TEXT NOT NULL,
    family_size            INTEGER NOT NULL DEFAULT 1 CHECK (family_size >= 1),
    corpus_part            TEXT NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_nights_seq_matches_cities CHECK (
        nights_sequence IS NULL
        OR array_length(nights_sequence, 1) = array_length(city_sequence, 1)
    )
);

CREATE INDEX IF NOT EXISTS idx_expert_routes_region_part
    ON expert_routes (region, corpus_part);

CREATE INDEX IF NOT EXISTS idx_expert_routes_family
    ON expert_routes (route_family_id);

CREATE INDEX IF NOT EXISTS idx_expert_routes_publisher
    ON expert_routes (operator_or_publisher);

-- ============================================================================
-- 2. BOOKABILITY AUDITS (Track A artifact & Track B market proof gate)
-- Pass rule (BOOKABILITY_PROOF.md):
--   >= 14/15 (>= 90%) line items bookable AND >= 90% of bookable items within 2%
--   of named quote AND 0 P0 defects.
-- ============================================================================
CREATE TABLE IF NOT EXISTS bookability_audits (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    audit_label           TEXT NOT NULL,
    track                 TEXT NOT NULL CHECK (track IN ('track_a_artifact', 'track_b_market')),
    preregistered_at      TIMESTAMPTZ NOT NULL,
    executed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    total_line_items      INTEGER NOT NULL CHECK (total_line_items > 0),
    bookable_count        INTEGER NOT NULL CHECK (bookable_count >= 0 AND bookable_count <= total_line_items),
    within_2pct_count     INTEGER NOT NULL CHECK (within_2pct_count >= 0 AND within_2pct_count <= bookable_count),
    in_band_denominator   INTEGER NOT NULL DEFAULT 0 CHECK (in_band_denominator >= 0),
    in_band_count         INTEGER NOT NULL DEFAULT 0 CHECK (in_band_count >= 0 AND in_band_count <= in_band_denominator),
    median_abs_error_pct  DOUBLE PRECISION CHECK (median_abs_error_pct IS NULL OR median_abs_error_pct >= 0.0),
    max_abs_error_pct     DOUBLE PRECISION CHECK (max_abs_error_pct IS NULL OR max_abs_error_pct >= 0.0),
    p0_defect_count       INTEGER NOT NULL DEFAULT 0 CHECK (p0_defect_count >= 0),
    p0_defects            JSONB NOT NULL DEFAULT '[]'::jsonb,
    failure_taxonomy      JSONB NOT NULL DEFAULT '{}'::jsonb,
    line_items_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
    passed                BOOLEAN GENERATED ALWAYS AS (
        total_line_items >= 15
        AND bookable_count >= 14
        AND (bookable_count::DOUBLE PRECISION / total_line_items::DOUBLE PRECISION) >= 0.9
        AND (within_2pct_count::DOUBLE PRECISION / GREATEST(bookable_count, 1)::DOUBLE PRECISION) >= 0.9
        AND p0_defect_count = 0
    ) STORED,
    checker_notes         TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_audit_executed_after_prereg CHECK (executed_at >= preregistered_at)
);

CREATE INDEX IF NOT EXISTS idx_bookability_audits_track_executed
    ON bookability_audits (track, executed_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookability_audits_passed
    ON bookability_audits (passed, executed_at DESC);

COMMIT;
