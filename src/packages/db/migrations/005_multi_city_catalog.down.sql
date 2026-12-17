-- Rollback Migration 005: Multi-City Catalog
BEGIN;

DROP TABLE IF EXISTS catalog_collections;
DROP TABLE IF EXISTS corridor_edges;
DROP TABLE IF EXISTS destination_airports;
DROP TABLE IF EXISTS airports;
DROP TABLE IF EXISTS destinations;

COMMIT;
