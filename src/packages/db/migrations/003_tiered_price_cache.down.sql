-- Rollback for 003_tiered_price_cache.sql
-- Purely additive objects only; zero impact on 001/002 tables or views.

BEGIN;

DROP TABLE IF EXISTS provider_cooldown_state;
DROP TABLE IF EXISTS price_gap_cache;
DROP TABLE IF EXISTS excursion_price_cache;
DROP TABLE IF EXISTS hotel_stay_cache;
DROP TABLE IF EXISTS flight_arc_cache;
DROP TYPE IF EXISTS cache_gap_entity;
DROP TYPE IF EXISTS flight_stops_bucket;
DROP TYPE IF EXISTS price_money_tier;

COMMIT;
