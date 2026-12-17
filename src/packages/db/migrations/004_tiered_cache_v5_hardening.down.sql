-- Rollback Migration 004: Tiered Cache v5 Hardening
BEGIN;

DROP FUNCTION IF EXISTS public.maintain_tiered_price_cache(BOOLEAN);
DROP INDEX IF EXISTS idx_refresh_lease_expires;
DROP TABLE IF EXISTS refresh_inflight_lease;

COMMIT;
