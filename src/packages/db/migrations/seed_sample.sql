-- TripBuilderPort Sample Seed Data (PostgreSQL 16)
-- Idempotent (ON CONFLICT DO NOTHING) and strictly privacy-clean (zero personal data).
-- Demonstrates:
--   1. 3 cities: lisbon, athens, medellin
--   2. 2 excursions
--   3. 1 aligned flight + hotel pair for medellin (appears in v_aligned_summer_destinations)
--   4. 1 misaligned overnight flight + hotel pair for lisbon (excluded from v_aligned_summer_destinations)
--   5. 1 'estimate' row and 1 named 'gap' row for athens (excluded from v_aligned_summer_destinations)

BEGIN;

INSERT INTO cities (
    id, name, country_code, region, iata_codes, lat, lon,
    role, quality_a, capacity_tau, n_eff, quality_source,
    modeled_hotel_cents, best_season_note
)
VALUES
    (
        'lisbon', 'Lisbon', 'PT', 'europe', ARRAY['LIS'], 38.7223, -9.1393,
        'anchor', 9.2, 6.0, 4.5, 'hand_prior',
        21500, 'Warm dry summer evenings; hill-tram districts walkable.'
    ),
    (
        'athens', 'Athens', 'GR', 'europe', ARRAY['ATH'], 37.9838, 23.7275,
        'anchor', 8.8, 5.5, 3.8, 'hand_prior',
        19000, 'Early morning archaeological visits recommended in summer.'
    ),
    (
        'medellin', 'Medellin', 'CO', 'south_america', ARRAY['MDE'], 6.2442, -75.5812,
        'anchor', 8.5, 5.0, 4.0, 'hand_prior',
        12500, 'Spring-like mountain climate year-round.'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO excursions (
    id, city_id, name, category, verdict, platform,
    raw_rating, review_count, shrunk_rating, calibrated_z,
    duration_hours, forum_verified, official_verified, booking_notes
)
VALUES
    (
        'exc-medellin-comuna13', 'medellin', 'Comuna 13 Street Art & Cable Car Walk',
        'neighborhood_walk', 'anchor', 'sample_directory',
        9.4, 420, 9.15, 1.35,
        3.5, TRUE, FALSE, 'Morning departure avoids afternoon rain showers.'
    ),
    (
        'exc-lisbon-sintra', 'lisbon', 'Sintra Palaces & Coastal Loop',
        'day_trip', 'recommended', 'sample_directory',
        9.1, 310, 8.85, 1.05,
        7.0, TRUE, TRUE, 'Reserve timed palace entry slot ahead of travel.'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO price_observations (
    id, city_id, component, provider, source_label,
    fetched_at, expires_at,
    depart_date, return_date, arrival_local_date, nights, travelers,
    value_cents, taxes_fees_cents, at_property_cents, currency,
    status, gap_reason, gap_detail, is_member_price, is_refundable, option_name
)
VALUES
    -- 1. Medellin ALIGNED pair: flight arrival_local_date (2026-07-10) = hotel depart_date (2026-07-10)
    --    and flight return_date (2026-07-17) = hotel return_date (2026-07-17).
    (
        '10000000-0000-4000-8000-000000000001'::uuid,
        'medellin', 'flight', 'sample_air_feed', 'Sample Air Feed (MDE)',
        '2026-06-01T12:00:00Z', '2026-06-02T12:00:00Z',
        '2026-07-10', '2026-07-17', '2026-07-10', NULL, 2,
        89400, 14200, NULL, 'USD',
        'cached', NULL, NULL, FALSE, FALSE, 'Round-trip Economy Sample'
    ),
    (
        '10000000-0000-4000-8000-000000000002'::uuid,
        'medellin', 'hotel', 'sample_lodging_feed', 'Sample Lodging Feed (MDE)',
        '2026-06-01T12:05:00Z', '2026-06-02T12:05:00Z',
        '2026-07-10', '2026-07-17', NULL, 7, 2,
        87500, 11200, 0, 'USD',
        'cached', NULL, NULL, FALSE, TRUE, 'El Poblado Boutique Hotel (7 nights)'
    ),

    -- 2. Lisbon MISALIGNED overnight pair: overnight flight departs 2026-07-10 and arrives
    --    2026-07-11, while hotel checks in on 2026-07-10 (arrival_local_date != hotel depart_date).
    (
        '10000000-0000-4000-8000-000000000003'::uuid,
        'lisbon', 'flight', 'sample_air_feed', 'Sample Air Feed (LIS)',
        '2026-06-01T12:10:00Z', '2026-06-02T12:10:00Z',
        '2026-07-10', '2026-07-18', '2026-07-11', NULL, 2,
        142000, 21000, NULL, 'USD',
        'cached', NULL, NULL, FALSE, FALSE, 'Overnight Red-Eye Economy Sample'
    ),
    (
        '10000000-0000-4000-8000-000000000004'::uuid,
        'lisbon', 'hotel', 'sample_lodging_feed', 'Sample Lodging Feed (LIS)',
        '2026-06-01T12:15:00Z', '2026-06-02T12:15:00Z',
        '2026-07-10', '2026-07-18', NULL, 8, 2,
        172000, 19500, 3200, 'USD',
        'cached', NULL, NULL, FALSE, TRUE, 'Baixa Central Hotel (Misaligned Check-In)'
    ),

    -- 3. Athens 'estimate' row + named 'gap' row (strictly excluded from aligned view).
    (
        '10000000-0000-4000-8000-000000000005'::uuid,
        'athens', 'flight', 'modeled_prior', 'Historical Seasonal Estimate (ATH)',
        '2026-06-01T12:20:00Z', NULL,
        '2026-07-15', '2026-07-23', '2026-07-16', NULL, 2,
        158000, NULL, NULL, 'USD',
        'estimate', NULL, NULL, FALSE, NULL, 'Modeled Summer Airfare Prior'
    ),
    (
        '10000000-0000-4000-8000-000000000006'::uuid,
        'athens', 'hotel', 'sample_lodging_feed', 'Sample Lodging Feed (ATH)',
        '2026-06-01T12:25:00Z', NULL,
        '2026-07-16', '2026-07-23', NULL, 7, 2,
        NULL, NULL, NULL, 'USD',
        'gap', 'not_researched', 'Lodging inventory for sample window not yet researched.', FALSE, NULL, NULL
    )
ON CONFLICT (id) DO NOTHING;

COMMIT;
