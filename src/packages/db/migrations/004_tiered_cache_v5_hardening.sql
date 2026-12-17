-- TripBuilderPort Migration 004: Tiered Cache v5 Hardening
-- Additive migration only (never alters 001..003 in place):
--   1. refresh_inflight_lease: logged table (PgBouncer transaction-mode safe) for cross-instance request coalescing.
--   2. public.maintain_tiered_price_cache(p_refresh_brin BOOLEAN): SECURITY DEFINER maintenance helper.
--   3. Idempotent DO $$ role-guarded grants (skips cleanly on local/CI PG without Neon roles).

BEGIN;

CREATE TABLE IF NOT EXISTS refresh_inflight_lease (
  lease_key TEXT PRIMARY KEY CHECK (length(trim(lease_key)) > 0),
  holder_token TEXT NOT NULL CHECK (length(trim(holder_token)) > 0),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT chk_refresh_lease_expiry CHECK (expires_at > acquired_at)
) WITH (
  fillfactor = 70,
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02
);

CREATE INDEX IF NOT EXISTS idx_refresh_lease_expires
  ON refresh_inflight_lease (expires_at ASC);

CREATE OR REPLACE FUNCTION public.maintain_tiered_price_cache(p_refresh_brin BOOLEAN DEFAULT FALSE)
RETURNS TABLE(table_name TEXT, action TEXT, detail TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  idx_name TEXT;
  tbl_name TEXT;
  brin_indexes TEXT[] := ARRAY[
    'idx_flight_arc_expires_brin',
    'idx_hotel_stay_expires_brin',
    'idx_excursion_expires_brin',
    'idx_price_gap_expires_brin'
  ];
  cache_tables TEXT[] := ARRAY[
    'flight_arc_cache',
    'hotel_stay_cache',
    'excursion_price_cache',
    'price_gap_cache',
    'provider_cooldown_state',
    'refresh_inflight_lease'
  ];
BEGIN
  FOREACH tbl_name IN ARRAY cache_tables LOOP
    IF to_regclass(format('public.%I', tbl_name)) IS NOT NULL THEN
      EXECUTE format('ANALYZE public.%I', tbl_name);
      table_name := tbl_name;
      action := 'analyze';
      detail := 'ok';
      RETURN NEXT;
    END IF;
  END LOOP;

  IF p_refresh_brin THEN
    FOREACH idx_name IN ARRAY brin_indexes LOOP
      IF to_regclass(format('public.%I', idx_name)) IS NOT NULL THEN
        PERFORM pg_catalog.brin_desummarize_range(format('public.%I', idx_name)::regclass, 0);
        PERFORM pg_catalog.brin_summarize_new_values(format('public.%I', idx_name)::regclass);
        table_name := idx_name;
        action := 'brin_refresh';
        detail := 'desummarized_and_resummarized';
        RETURN NEXT;
      END IF;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.maintain_tiered_price_cache(BOOLEAN) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_api_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.refresh_inflight_lease TO web_api_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'worker_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.refresh_inflight_lease TO worker_user;
    GRANT EXECUTE ON FUNCTION public.maintain_tiered_price_cache(BOOLEAN) TO worker_user;
  END IF;
END $$;

COMMIT;
