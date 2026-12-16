-- Neon / PostgreSQL 16 Bulkhead Roles & Grants Reference Template
-- Execute as database owner over DATABASE_URL_UNPOOLED AFTER applying 003_tiered_price_cache.sql.
-- Replace placeholder passwords before running in Neon; never commit real credentials.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_api_user') THEN
    CREATE ROLE web_api_user WITH LOGIN PASSWORD '<REPLACE_WITH_STRONG_WEB_API_PASSWORD>';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'worker_user') THEN
    CREATE ROLE worker_user WITH LOGIN PASSWORD '<REPLACE_WITH_STRONG_WORKER_PASSWORD>';
  END IF;
END $$;

ALTER ROLE web_api_user SET search_path = public;
ALTER ROLE web_api_user SET statement_timeout = '2500ms';
ALTER ROLE web_api_user SET lock_timeout = '1000ms';

ALTER ROLE worker_user SET search_path = public;
ALTER ROLE worker_user SET statement_timeout = '30000ms';

GRANT USAGE ON SCHEMA public TO web_api_user, worker_user;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO web_api_user;
GRANT DELETE ON TABLE price_gap_cache TO web_api_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO worker_user;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO web_api_user, worker_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO web_api_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO worker_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO web_api_user, worker_user;

COMMIT;
