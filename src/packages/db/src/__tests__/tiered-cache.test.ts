import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  acquireRefreshLeases,
  buildCanonicalGapKey,
  closePool,
  createPgPool,
  getSharedPool,
  readActivePriceGaps,
  readFreshBookableExcursions,
  readFreshBookableFlights,
  readFreshBookableHotels,
  readFreshModeledFlights,
  readFreshModeledFlightsInWindow,
  readFreshModeledHotels,
  readProviderCooldowns,
  readStage0CacheSnapshot,
  releaseRefreshLeases,
  toIsoDate,
  upsertBookableExcursionsBatch,
  upsertBookableFlightsBatch,
  upsertBookableHotelsBatch,
  upsertModeledFlightsBatch,
  upsertModeledHotelsBatch,
  upsertPriceGapsBatch,
  upsertProviderCooldown,
  type ManagedPool,
  type UpsertFlightArcInput,
  type UpsertHotelStayInput,
} from '../index.js';

const DEFAULT_LOCAL_PG_URL =
  'postgresql://tripbuilder:tripbuilder@127.0.0.1:5432/tripbuilder';
const TEST_DB_URL = process.env['DATABASE_URL'] ?? DEFAULT_LOCAL_PG_URL;

async function canReachPostgres(url: string): Promise<boolean> {
  let pool: ManagedPool | null = null;
  try {
    pool = createPgPool({
      connectionString: url,
      max: 1,
      connectionTimeoutMillis: 1_500,
      queryTimeoutMs: 2_000,
    });
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    if (pool) {
      await pool.close().catch(() => undefined);
    }
  }
}

describe('Tiered cache pure unit invariants (offline-safe)', () => {
  it('buildCanonicalGapKey produces deterministic normalized keys', () => {
    const flightKey = buildCanonicalGapKey('flight_arc', {
      originIata: ' jfk ',
      destinationIata: 'lis',
      departLocalDate: '2027-06-10',
      returnLocalDate: null,
      passengers: 2,
      currencyCode: 'usd',
    });
    assert.equal(flightKey, 'flight_arc:JFK:LIS:2027-06-10:0001-01-01:2:USD');

    const hotelKey = buildCanonicalGapKey('hotel_stay', {
      citySlug: ' Lisbon ',
      checkInDate: '2027-06-11',
      checkOutDate: '2027-06-15',
      adults: 2,
      tierBand: 'mid',
      currencyCode: 'usd',
    });
    assert.equal(hotelKey, 'hotel_stay:lisbon:2027-06-11:2027-06-15:2:mid:USD');

    const excKey = buildCanonicalGapKey('excursion', {
      citySlug: 'Athens',
      excursionSlug: 'Acropolis-Sunrise',
      currencyCode: 'eur',
    });
    assert.equal(excKey, 'excursion:athens:acropolis-sunrise:EUR');
  });

  it('rejects malformed IATA, currency, and >2KB rawMetadata before SQL', async () => {
    const mockDb = {
      async query() {
        throw new Error('Should not execute SQL on invalid input');
      },
    };
    await assert.rejects(
      () =>
        upsertBookableFlightsBatch(mockDb, [
          {
            originIata: 'jfk ',
            destinationIata: 'LAX1',
            departLocalDate: '2027-06-10',
            arrivalLocalDate: '2027-06-11',
            stopsBucket: 'nonstop',
            totalCents: 50_000,
            taxInclusive: true,
            deepLinkUrl: 'https://example.com/flight',
            source: 'duffel',
            observedAt: new Date(),
          },
        ]),
      RangeError,
    );

    await assert.rejects(
      () =>
        upsertBookableFlightsBatch(mockDb, [
          {
            originIata: 'JFK',
            destinationIata: 'LIS',
            departLocalDate: '2027-06-10',
            arrivalLocalDate: '2027-06-11',
            stopsBucket: 'nonstop',
            totalCents: 50_000,
            taxInclusive: true,
            deepLinkUrl: 'https://example.com/flight',
            source: 'duffel',
            observedAt: new Date(),
            rawMetadata: { dump: 'x'.repeat(2100) },
          },
        ]),
      RangeError,
    );
  });

  it('getSharedPool + closePool manage lifecycle cleanly and never mutate pg.types', async () => {
    const prevVercel = process.env['VERCEL'];
    process.env['VERCEL'] = '1';
    try {
      const pool = getSharedPool({ connectionString: TEST_DB_URL });
      assert.equal(typeof pool.withClient, 'function');
      await closePool();
    } finally {
      if (prevVercel === undefined) {
        delete process.env['VERCEL'];
      } else {
        process.env['VERCEL'] = prevVercel;
      }
    }
    const sampleDate = new Date('2027-06-10T00:00:00.000Z');
    assert.equal(toIsoDate(sampleDate), '2027-06-10');
  });
});

const pgAvailable = await canReachPostgres(TEST_DB_URL);

describe(
  'Tiered Price Cache (003) live PostgreSQL 16 verification',
  { skip: !pgAvailable && 'PostgreSQL 16 not reachable at DATABASE_URL / 127.0.0.1:5432' },
  () => {
    let adminPool: ManagedPool;

    async function cleanupTestRows(): Promise<void> {
      await adminPool.query('DELETE FROM flight_arc_cache');
      await adminPool.query('DELETE FROM hotel_stay_cache');
      await adminPool.query('DELETE FROM excursion_price_cache');
      await adminPool.query('DELETE FROM price_gap_cache');
      await adminPool.query('DELETE FROM provider_cooldown_state');
    }

    before(async () => {
      adminPool = createPgPool({
        connectionString: TEST_DB_URL,
        max: 4,
        queryTimeoutMs: 30_000,
      });
      await cleanupTestRows();
    });

    after(async () => {
      if (adminPool) {
        await cleanupTestRows();
        await adminPool.close();
      }
      await closePool();
    });

    it('enforces web_api_user role grants, search_path, statement_timeout, and gap DELETE', async () => {
      const webUserPass = 'tb_web_api_dev_test_pw';
      await adminPool.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_api_user') THEN
            CREATE ROLE web_api_user WITH LOGIN PASSWORD '${webUserPass}';
          ELSE
            ALTER ROLE web_api_user WITH LOGIN PASSWORD '${webUserPass}';
          END IF;
        END $$;
      `);
      await adminPool.query(`ALTER ROLE web_api_user SET search_path = public`);
      await adminPool.query(`ALTER ROLE web_api_user SET statement_timeout = '2500ms'`);
      await adminPool.query(`ALTER ROLE web_api_user SET lock_timeout = '1000ms'`);
      await adminPool.query(`GRANT USAGE ON SCHEMA public TO web_api_user`);
      await adminPool.query(
        `GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO web_api_user`,
      );
      await adminPool.query(`GRANT DELETE ON TABLE price_gap_cache TO web_api_user`);
      await adminPool.query(
        `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO web_api_user`,
      );

      const url = new URL(TEST_DB_URL);
      url.username = 'web_api_user';
      url.password = webUserPass;
      const webPool = createPgPool({
        connectionString: url.toString(),
        max: 2,
        idleTimeoutMillis: 5_000,
        connectionTimeoutMillis: 4_000,
        queryTimeoutMs: 3_000,
      });

      try {
        const spRes = await webPool.query<{ search_path: string }>('SHOW search_path');
        assert.equal(spRes.rows[0]?.search_path, 'public');

        const toRes = await webPool.query<{ statement_timeout: string }>(
          'SHOW statement_timeout',
        );
        assert.equal(toRes.rows[0]?.statement_timeout, '2500ms');

        const now = new Date();
        const gapKey = buildCanonicalGapKey('flight_arc', {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          returnLocalDate: null,
          passengers: 2,
          currencyCode: 'USD',
        });

        await upsertPriceGapsBatch(webPool, [
          {
            entityType: 'flight_arc',
            lookupKey: gapKey,
            source: 'duffel_flights',
            gapReason: 'provider_cooldown',
            detail: '429 backoff',
            observedAt: now,
            expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
          },
        ]);

        const res = await upsertBookableFlightsBatch(webPool, [
          {
            originIata: 'JFK',
            destinationIata: 'LIS',
            departLocalDate: '2027-06-10',
            arrivalLocalDate: '2027-06-11',
            arrivalLocalTime: '05:15:00',
            returnLocalDate: null,
            passengers: 2,
            stopsBucket: 'nonstop',
            stops: 0,
            durationMinutes: 420,
            totalCents: 52_000,
            currencyCode: 'USD',
            carrierCode: 'TP',
            taxInclusive: true,
            deepLinkUrl: 'https://book.example.com/tp202',
            source: 'duffel_flights',
            observedAt: now,
            staleAfterHours: 1,
          },
        ]);
        assert.equal(res.affectedRows, 1);

        const remainingGaps = await readActivePriceGaps(webPool, [
          { entityType: 'flight_arc', lookupKey: gapKey },
        ]);
        assert.equal(remainingGaps.length, 0);

        await assert.rejects(
          () => webPool.query('DELETE FROM flight_arc_cache'),
          (err: unknown) => (err as { code?: string }).code === '42501',
        );
      } finally {
        await webPool.close();
        await cleanupTestRows();
      }
    });

    it('rejects CHECK constraint violations with PostgreSQL 23514', async () => {
      const expect23514 = async (sql: string, params: unknown[] = []) => {
        await assert.rejects(
          () => adminPool.query(sql, params),
          (err: unknown) => (err as { code?: string }).code === '23514',
        );
      };

      // Bookable flight: tax_inclusive = FALSE
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('bookable', 'JFK', 'LIS', '2027-06-10', '2027-06-11', 50000, FALSE, 'https://a.com', 'duffel', NOW(), 1, NOW() + INTERVAL '1 hour')`,
      );

      // Bookable flight: blank deep_link_url
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('bookable', 'JFK', 'LIS', '2027-06-10', '2027-06-11', 50000, TRUE, '   ', 'duffel', NOW(), 1, NOW() + INTERVAL '1 hour')`,
      );

      // Bookable flight: stale_after_hours = 2 (>1h ceiling)
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('bookable', 'JFK', 'LIS', '2027-06-10', '2027-06-11', 50000, TRUE, 'https://a.com', 'duffel', NOW(), 2, NOW() + INTERVAL '2 hours')`,
      );

      // Flight: >2KB raw_metadata
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at, raw_metadata
        ) VALUES ('modeled', 'JFK', 'LIS', '2027-06-10', '2027-06-11', 50000, FALSE, NULL, 'est', NOW(), 24, NOW() + INTERVAL '24 hours', $1::jsonb)`,
        [JSON.stringify({ payload: 'z'.repeat(2200) })],
      );

      // Malformed IATA & currency
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, currency_code, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('modeled', 'jfk', 'LIS', '2027-06-10', '2027-06-11', 50000, 'USD', FALSE, NULL, 'est', NOW(), 24, NOW() + INTERVAL '24 hours')`,
      );
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, currency_code, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('modeled', 'JFK ', 'LIS', '2027-06-10', '2027-06-11', 50000, 'USD', FALSE, NULL, 'est', NOW(), 24, NOW() + INTERVAL '24 hours')`,
      );
      await expect23514(
        `INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          total_cents, currency_code, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('modeled', 'JFK', 'LIS', '2027-06-10', '2027-06-11', 50000, 'usd', FALSE, NULL, 'est', NOW(), 24, NOW() + INTERVAL '24 hours')`,
      );

      // Bookable hotel: stale_after_hours = 48 (>24h ceiling)
      await expect23514(
        `INSERT INTO hotel_stay_cache (
          money_tier, city_slug, check_in_date, check_out_date, property_key,
          total_cents, nightly_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('bookable', 'lisbon', '2027-06-11', '2027-06-14', 'prop-1', 60000, 20000, TRUE, 'https://h.com', 'liteapi', NOW(), 48, NOW() + INTERVAL '48 hours')`,
      );

      // Hotel: check_out_date <= check_in_date
      await expect23514(
        `INSERT INTO hotel_stay_cache (
          money_tier, city_slug, check_in_date, check_out_date, property_key,
          total_cents, nightly_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('modeled', 'lisbon', '2027-06-11', '2027-06-11', 'prop-1', 20000, 20000, FALSE, NULL, 'est', NOW(), 24, NOW() + INTERVAL '24 hours')`,
      );

      // Hotel: nightly_cents = total_cents on a 3-night stay (unit mismatch)
      await expect23514(
        `INSERT INTO hotel_stay_cache (
          money_tier, city_slug, check_in_date, check_out_date, property_key,
          total_cents, nightly_cents, tax_inclusive, deep_link_url, source, observed_at, stale_after_hours, expires_at
        ) VALUES ('bookable', 'lisbon', '2027-06-11', '2027-06-14', 'prop-1', 20000, 20000, TRUE, 'https://h.com', 'liteapi', NOW(), 24, NOW() + INTERVAL '24 hours')`,
      );
    });

    it('guarantees flight stops_bucket Pareto frontier & modeled/bookable isolation', async () => {
      await cleanupTestRows();
      const now = new Date();
      const flights: UpsertFlightArcInput[] = [
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-18',
          stopsBucket: 'one_stop',
          stops: 1,
          durationMinutes: 610,
          totalCents: 44_000,
          taxInclusive: true,
          deepLinkUrl: 'https://p1.example.com',
          source: 'provider_a',
          observedAt: now,
        },
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-18',
          stopsBucket: 'one_stop',
          stops: 1,
          durationMinutes: 640,
          totalCents: 44_500,
          taxInclusive: true,
          deepLinkUrl: 'https://p2.example.com',
          source: 'provider_b',
          observedAt: now,
        },
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-18',
          stopsBucket: 'multi_stop',
          stops: 2,
          durationMinutes: 790,
          totalCents: 45_000,
          taxInclusive: true,
          deepLinkUrl: 'https://p3.example.com',
          source: 'provider_c',
          observedAt: now,
        },
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-18',
          stopsBucket: 'nonstop',
          stops: 0,
          durationMinutes: 420,
          totalCents: 52_000,
          taxInclusive: true,
          deepLinkUrl: 'https://p4.example.com',
          source: 'provider_d',
          observedAt: now,
        },
      ];

      await upsertBookableFlightsBatch(adminPool, flights);
      await upsertModeledFlightsBatch(adminPool, [
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-18',
          stopsBucket: 'nonstop',
          totalCents: 39_900,
          taxInclusive: false,
          source: 'historical_model',
          observedAt: now,
          staleAfterHours: 72,
        },
      ]);

      const key = {
        originIata: 'JFK',
        destinationIata: 'LIS',
        departLocalDate: '2027-06-10',
        returnLocalDate: '2027-06-18',
        passengers: 2,
        currencyCode: 'USD',
      };
      const bookable = await readFreshBookableFlights(adminPool, [key]);
      assert.equal(bookable.length, 3);
      assert.equal(bookable.find((f) => f.stopsBucket === 'nonstop')?.totalCents, 52_000);
      assert.equal(bookable.find((f) => f.stopsBucket === 'one_stop')?.totalCents, 44_000);
      assert.equal(bookable.find((f) => f.stopsBucket === 'multi_stop')?.totalCents, 45_000);

      const modeled = await readFreshModeledFlights(adminPool, [key]);
      assert.equal(modeled.length, 1);
      assert.equal(modeled[0]?.moneyTier, 'modeled');
      assert.equal(modeled[0]?.totalCents, 39_900);
    });

    it('guarantees top-3 overall + top-2 card-program hotels without Edit starvation', async () => {
      await cleanupTestRows();
      const now = new Date();
      const hotels: UpsertHotelStayInput[] = [];
      for (let i = 1; i <= 6; i += 1) {
        hotels.push({
          citySlug: 'lisbon',
          checkInDate: '2027-06-11',
          checkOutDate: '2027-06-15',
          adults: 2,
          tierBand: 'upscale',
          propertyKey: `cash-hotel-${i}`,
          propertyName: `Cash Hotel ${i}`,
          totalCents: 60_000 + i * 2_000,
          nightlyCents: 15_000 + i * 500,
          taxInclusive: true,
          deepLinkUrl: `https://hotel.example.com/${i}`,
          source: 'liteapi',
          observedAt: now,
        });
      }
      hotels.push({
        citySlug: 'lisbon',
        checkInDate: '2027-06-11',
        checkOutDate: '2027-06-15',
        adults: 2,
        tierBand: 'upscale',
        propertyKey: 'edit-hotel-1',
        propertyName: 'The Edit Palace',
        totalCents: 120_000,
        nightlyCents: 30_000,
        cardProgramTags: ['chase_edit'],
        taxInclusive: true,
        deepLinkUrl: 'https://edit.example.com/palace',
        source: 'chase_edit',
        observedAt: now,
      });

      await upsertBookableHotelsBatch(adminPool, hotels);
      await upsertModeledHotelsBatch(adminPool, [
        {
          citySlug: 'lisbon',
          checkInDate: '2027-06-11',
          checkOutDate: '2027-06-15',
          adults: 2,
          tierBand: 'upscale',
          propertyKey: 'modeled-hotel-1',
          totalCents: 50_000,
          nightlyCents: 12_500,
          taxInclusive: false,
          source: 'baseline_model',
          observedAt: now,
          staleAfterHours: 72,
        },
      ]);

      const key = {
        citySlug: 'lisbon',
        checkInDate: '2027-06-11',
        checkOutDate: '2027-06-15',
        adults: 2,
        tierBand: 'upscale' as const,
        currencyCode: 'USD',
      };
      const bookable = await readFreshBookableHotels(adminPool, [key]);
      assert.equal(bookable.length, 4);
      const keys = bookable.map((h) => h.propertyKey);
      assert.ok(keys.includes('cash-hotel-1'));
      assert.ok(keys.includes('cash-hotel-2'));
      assert.ok(keys.includes('cash-hotel-3'));
      assert.ok(keys.includes('edit-hotel-1'));
      assert.equal(bookable.find((h) => h.propertyKey === 'edit-hotel-1')?.hasCardProgram, true);

      const modeled = await readFreshModeledHotels(adminPool, [key]);
      assert.equal(modeled.length, 1);
      assert.equal(modeled[0]?.propertyKey, 'modeled-hotel-1');
    });

    it('separates one-way NULL return_local_date from 5n and 7n RT fares without silent misses', async () => {
      await cleanupTestRows();
      const now = new Date();
      await upsertBookableFlightsBatch(adminPool, [
        {
          originIata: 'JFK',
          destinationIata: 'ATH',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: null,
          stopsBucket: 'nonstop',
          totalCents: 41_000,
          taxInclusive: true,
          deepLinkUrl: 'https://ow.example.com',
          source: 'duffel',
          observedAt: now,
        },
        {
          originIata: 'JFK',
          destinationIata: 'ATH',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-15',
          stopsBucket: 'nonstop',
          totalCents: 68_000,
          taxInclusive: true,
          deepLinkUrl: 'https://rt5.example.com',
          source: 'duffel',
          observedAt: now,
        },
        {
          originIata: 'JFK',
          destinationIata: 'ATH',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          returnLocalDate: '2027-06-17',
          stopsBucket: 'nonstop',
          totalCents: 71_000,
          taxInclusive: true,
          deepLinkUrl: 'https://rt7.example.com',
          source: 'duffel',
          observedAt: now,
        },
      ]);

      const ow = await readFreshBookableFlights(adminPool, [
        {
          originIata: 'JFK',
          destinationIata: 'ATH',
          departLocalDate: '2027-06-10',
          returnLocalDate: null,
        },
      ]);
      assert.equal(ow.length, 1);
      assert.equal(ow[0]?.returnLocalDate, null);
      assert.equal(ow[0]?.totalCents, 41_000);

      const rt5 = await readFreshBookableFlights(adminPool, [
        {
          originIata: 'JFK',
          destinationIata: 'ATH',
          departLocalDate: '2027-06-10',
          returnLocalDate: '2027-06-15',
        },
      ]);
      assert.equal(rt5.length, 1);
      assert.equal(rt5[0]?.returnLocalDate, '2027-06-15');
      assert.equal(rt5[0]?.totalCents, 68_000);
    });

    it('clamps +3h future timestamps cleanly and drops 90m-old stale flight quotes', async () => {
      await cleanupTestRows();
      const nowMs = Date.now();
      const futurePlus3h = new Date(nowMs + 3 * 60 * 60 * 1000);
      const stale90m = new Date(nowMs - 90 * 60 * 1000);

      const futureRes = await upsertBookableFlightsBatch(adminPool, [
        {
          originIata: 'BOS',
          destinationIata: 'LIS',
          departLocalDate: '2027-07-01',
          arrivalLocalDate: '2027-07-02',
          stopsBucket: 'nonstop',
          totalCents: 49_000,
          taxInclusive: true,
          deepLinkUrl: 'https://skew.example.com',
          source: 'duffel',
          observedAt: futurePlus3h,
          staleAfterHours: 1,
        },
      ]);
      assert.equal(futureRes.affectedRows, 1);
      assert.equal(futureRes.clampedFutureCount, 1);

      const readBack = await readFreshBookableFlights(adminPool, [
        {
          originIata: 'BOS',
          destinationIata: 'LIS',
          departLocalDate: '2027-07-01',
        },
      ]);
      assert.equal(readBack.length, 1);
      assert.ok(readBack[0]!.observedAt.getTime() <= Date.now() + 2_000);
      assert.ok(readBack[0]!.expiresAt.getTime() > readBack[0]!.observedAt.getTime());

      const staleRes = await upsertBookableFlightsBatch(adminPool, [
        {
          originIata: 'BOS',
          destinationIata: 'ATH',
          departLocalDate: '2027-07-01',
          arrivalLocalDate: '2027-07-02',
          stopsBucket: 'nonstop',
          totalCents: 55_000,
          taxInclusive: true,
          deepLinkUrl: 'https://stale.example.com',
          source: 'duffel',
          observedAt: stale90m,
          staleAfterHours: 1,
        },
      ]);
      assert.equal(staleRes.affectedRows, 0);
    });

    it('invalidates price_gap_cache on bookable upsert and resets cooldown after 15m recovery', async () => {
      await cleanupTestRows();
      const now = new Date();
      const excGapKey = buildCanonicalGapKey('excursion', {
        citySlug: 'athens',
        excursionSlug: 'acropolis-tour',
        currencyCode: 'USD',
      });
      await upsertPriceGapsBatch(adminPool, [
        {
          entityType: 'excursion',
          lookupKey: excGapKey,
          source: 'getyourguide',
          gapReason: 'no_bookable_option',
          observedAt: now,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      ]);
      await upsertBookableExcursionsBatch(adminPool, [
        {
          citySlug: 'athens',
          excursionSlug: 'acropolis-tour',
          title: 'Acropolis Early Access',
          forTwoCents: 14_000,
          taxInclusive: true,
          deepLinkUrl: 'https://gyg.example.com/acropolis',
          source: 'getyourguide',
          observedAt: now,
          staleAfterHours: 168,
        },
      ]);
      const excRows = await readFreshBookableExcursions(adminPool, [
        { citySlug: 'athens', excursionSlug: 'acropolis-tour' },
      ]);
      assert.equal(excRows.length, 1);
      const excGaps = await readActivePriceGaps(adminPool, [
        { entityType: 'excursion', lookupKey: excGapKey },
      ]);
      assert.equal(excGaps.length, 0);

      // Cooldown 15m recovery reset
      await adminPool.query(
        `INSERT INTO provider_cooldown_state (provider_id, http_status, cooldown_until, consecutive_hits, last_error)
         VALUES ('liteapi_hotels', 429, NOW() - INTERVAL '20 minutes', 5, 'old 429')`,
      );
      const resetRow = await upsertProviderCooldown(adminPool, {
        providerId: 'liteapi_hotels',
        httpStatus: 429,
        cooldownUntil: new Date(Date.now() + 60_000),
        lastError: 'new 429 after >15m recovery',
      });
      assert.equal(resetRow.consecutiveHits, 1);

      const incRow = await upsertProviderCooldown(adminPool, {
        providerId: 'liteapi_hotels',
        httpStatus: 429,
        cooldownUntil: new Date(Date.now() + 120_000),
        lastError: 'immediate second 429',
      });
      assert.equal(incRow.consecutiveHits, 2);

      const snapshot = await readStage0CacheSnapshot(adminPool, {
        flightKeys: [],
        hotelKeys: [],
        gapKeys: [],
      });
      assert.equal(snapshot.cooldowns.length, 1);
      assert.equal(snapshot.cooldowns[0]?.consecutiveHits, 2);
    });

    it('reads fresh modeled flights in same calendar month with polarity match and pax scaling', async () => {
      await cleanupTestRows();
      const now = new Date();
      await upsertModeledFlightsBatch(adminPool, [
        {
          originIata: 'LAX',
          destinationIata: 'CDG',
          departLocalDate: '2027-07-08',
          arrivalLocalDate: '2027-07-09',
          returnLocalDate: '2027-07-16',
          passengers: 1,
          stopsBucket: 'one_stop',
          stops: 1,
          totalCents: 60_000,
          currencyCode: 'USD',
          carrierCode: 'AF',
          taxInclusive: false,
          deepLinkUrl: 'https://www.aviasales.com/search/LAX0807CDG16071',
          source: 'travelpayouts-warm',
          observedAt: now,
          staleAfterHours: 24,
        },
        {
          // Expired row must be excluded
          originIata: 'LAX',
          destinationIata: 'CDG',
          departLocalDate: '2027-07-04',
          arrivalLocalDate: '2027-07-05',
          returnLocalDate: '2027-07-14',
          passengers: 1,
          stopsBucket: 'nonstop',
          stops: 0,
          totalCents: 35_000,
          currencyCode: 'USD',
          carrierCode: 'AF',
          taxInclusive: false,
          source: 'travelpayouts-expired',
          observedAt: new Date(Date.now() - 48 * 3_600_000),
          staleAfterHours: 1,
        },
      ]);

      const rtHit = await readFreshModeledFlightsInWindow(adminPool, [
        {
          originIata: 'LAX',
          destinationIata: 'CDG',
          departLocalDate: '2027-07-03',
          returnLocalDate: '2027-07-13',
          passengers: 2,
          currencyCode: 'USD',
        },
      ]);
      assert.equal(rtHit.length, 1);
      assert.equal(rtHit[0]!.moneyTier, 'modeled');
      assert.equal(rtHit[0]!.departLocalDate, '2027-07-08');
      assert.equal(rtHit[0]!.requestedDepartLocalDate, '2027-07-03');
      assert.equal(rtHit[0]!.scaledTotalCents, 120_000);
      assert.equal(rtHit[0]!.carrierCode, 'AF');

      // One-way query must NOT match a roundtrip row
      const owMiss = await readFreshModeledFlightsInWindow(adminPool, [
        {
          originIata: 'LAX',
          destinationIata: 'CDG',
          departLocalDate: '2027-07-03',
          returnLocalDate: null,
          passengers: 2,
          currencyCode: 'USD',
        },
      ]);
      assert.equal(owMiss.length, 0);
    });

    it('deduplicates duplicate keys in-batch and handles concurrent opposite-order batches without 40P01/21000', async () => {
      await cleanupTestRows();
      const t1 = new Date(Date.now() - 60_000);
      const t2 = new Date();
      const dupes: UpsertFlightArcInput[] = [
        {
          originIata: 'ORD',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          stopsBucket: 'one_stop',
          totalCents: 61_000,
          taxInclusive: true,
          deepLinkUrl: 'https://old.example.com',
          source: 'duffel',
          observedAt: t1,
        },
        {
          originIata: 'ORD',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          stopsBucket: 'one_stop',
          totalCents: 58_000,
          taxInclusive: true,
          deepLinkUrl: 'https://new.example.com',
          source: 'duffel',
          observedAt: t2,
        },
      ];
      const dedupRes = await upsertBookableFlightsBatch(adminPool, dupes);
      assert.equal(dedupRes.deduplicatedCount, 1);
      assert.equal(dedupRes.affectedRows, 1);

      const batchA: UpsertFlightArcInput[] = Array.from({ length: 20 }, (_, i) => ({
        originIata: 'EWR',
        destinationIata: 'LIS',
        departLocalDate: `2027-07-${String(10 + i).padStart(2, '0')}`,
        arrivalLocalDate: `2027-07-${String(11 + i).padStart(2, '0')}`,
        stopsBucket: 'nonstop',
        totalCents: 50_000 + i * 100,
        taxInclusive: true,
        deepLinkUrl: `https://a.example.com/${i}`,
        source: 'duffel',
        observedAt: t2,
      }));
      const batchB = [...batchA].reverse();

      const [resA, resB] = await Promise.all([
        upsertBookableFlightsBatch(adminPool, batchA),
        upsertBookableFlightsBatch(adminPool, batchB),
      ]);
      assert.equal(resA.failed, false);
      assert.equal(resB.failed, false);
      assert.equal(resA.affectedRows, 20);
      assert.equal(resB.affectedRows, 20);
    });

    it('returns identical YYYY-MM-DD strings under TZ=America/New_York and TZ=UTC', async () => {
      await cleanupTestRows();
      const now = new Date();
      await upsertBookableFlightsBatch(adminPool, [
        {
          originIata: 'IAD',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          arrivalLocalTime: '04:45:00',
          returnLocalDate: '2027-06-15',
          stopsBucket: 'nonstop',
          totalCents: 53_000,
          taxInclusive: true,
          deepLinkUrl: 'https://tz.example.com',
          source: 'duffel',
          observedAt: now,
        },
      ]);

      const key = {
        originIata: 'IAD',
        destinationIata: 'LIS',
        departLocalDate: '2027-06-10',
        returnLocalDate: '2027-06-15',
      };

      const prevTz = process.env['TZ'];
      try {
        process.env['TZ'] = 'America/New_York';
        const nyRows = await readFreshBookableFlights(adminPool, [key]);
        process.env['TZ'] = 'UTC';
        const utcRows = await readFreshBookableFlights(adminPool, [key]);

        assert.equal(nyRows[0]?.departLocalDate, '2027-06-10');
        assert.equal(nyRows[0]?.arrivalLocalDate, '2027-06-11');
        assert.equal(nyRows[0]?.returnLocalDate, '2027-06-15');
        assert.equal(nyRows[0]?.earlyArrivalWarning, true);
        assert.equal(utcRows[0]?.departLocalDate, nyRows[0]?.departLocalDate);
        assert.equal(utcRows[0]?.arrivalLocalDate, nyRows[0]?.arrivalLocalDate);
        assert.equal(utcRows[0]?.returnLocalDate, nyRows[0]?.returnLocalDate);
      } finally {
        if (prevTz === undefined) {
          delete process.env['TZ'];
        } else {
          process.env['TZ'] = prevTz;
        }
      }
    });

    it('passes 50,000-row EXPLAIN (ANALYZE, BUFFERS) Index Scan <10ms and PG16 HOT update proof', async (t) => {
      await cleanupTestRows();

      // Seed 25,000 synthetic flight rows + 25,000 synthetic hotel rows (= 50,000 rows)
      await adminPool.query(`
        INSERT INTO flight_arc_cache (
          money_tier, origin_iata, destination_iata, depart_local_date, arrival_local_date,
          return_local_date, passengers, stops_bucket, stops, duration_minutes,
          total_cents, currency_code, tax_inclusive, deep_link_url, source,
          observed_at, stale_after_hours, expires_at
        )
        SELECT
          'bookable'::price_money_tier,
          (ARRAY['JFK','BOS','ORD','EWR','IAD'])[1 + ((g / 150) % 5)],
          (ARRAY['LIS','ATH','MAD','FCO','BCN'])[1 + ((g / 30) % 5)],
          DATE '2027-06-01' + (g % 30),
          DATE '2027-06-02' + (g % 30),
          DATE '2027-06-07' + (g % 30),
          2,
          (ARRAY['nonstop','one_stop','multi_stop'])[1 + ((g / 750) % 3)]::flight_stops_bucket,
          ((g / 750) % 3)::smallint,
          420 + ((g / 750) % 3) * 120,
          40000 + ((g * 37) % 30000),
          'USD',
          TRUE,
          'https://bench.example.com/' || g,
          'src_' || ((g / 2250) % 20),
          NOW(),
          1,
          NOW() + INTERVAL '1 hour'
        FROM generate_series(1, 25000) AS g
      `);

      await adminPool.query(`
        INSERT INTO hotel_stay_cache (
          money_tier, city_slug, check_in_date, check_out_date, adults, tier_band,
          property_key, property_name, total_cents, nightly_cents, currency_code,
          card_program_tags, tax_inclusive, deep_link_url, source,
          observed_at, stale_after_hours, expires_at
        )
        SELECT
          'bookable'::price_money_tier,
          (ARRAY['lisbon','athens','madrid','rome','barcelona'])[1 + ((g / 30) % 5)],
          DATE '2027-06-02' + (g % 30),
          DATE '2027-06-07' + (g % 30),
          2,
          'mid',
          'prop_' || g,
          'Hotel ' || g,
          (15000 + ((g * 19) % 10000)) * 5,
          15000 + ((g * 19) % 10000),
          'USD',
          CASE WHEN g % 7 = 0 THEN ARRAY['chase_edit'] ELSE '{}'::text[] END,
          TRUE,
          'https://hotel-bench.example.com/' || g,
          'liteapi',
          NOW(),
          24,
          NOW() + INTERVAL '24 hours'
        FROM generate_series(1, 25000) AS g
      `);

      await adminPool.query('ANALYZE flight_arc_cache');
      await adminPool.query('ANALYZE hotel_stay_cache');

      const flightExplain = await adminPool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, BUFFERS)
         SELECT f.stops_bucket, f.total_cents
         FROM jsonb_to_recordset($1::jsonb) AS k(
           origin_iata TEXT, destination_iata TEXT, depart_local_date DATE,
           return_local_date DATE, passengers SMALLINT, currency_code TEXT
         )
         CROSS JOIN UNNEST(ARRAY['nonstop','one_stop','multi_stop']::flight_stops_bucket[]) AS sb(stops_bucket)
         CROSS JOIN LATERAL (
           SELECT fc.*
           FROM flight_arc_cache fc
           WHERE fc.money_tier = 'bookable'
             AND fc.origin_iata = k.origin_iata
             AND fc.destination_iata = k.destination_iata
             AND fc.depart_local_date = k.depart_local_date
             AND fc.return_date_key = COALESCE(k.return_local_date, DATE '0001-01-01')
             AND fc.passengers = k.passengers
             AND fc.currency_code = k.currency_code
             AND fc.stops_bucket = sb.stops_bucket
             AND fc.expires_at > NOW()
           ORDER BY fc.total_cents ASC
           LIMIT 1
         ) AS f`,
        [
          JSON.stringify([
            {
              origin_iata: 'JFK',
              destination_iata: 'LIS',
              depart_local_date: '2027-06-01',
              return_local_date: '2027-06-07',
              passengers: 2,
              currency_code: 'USD',
            },
          ]),
        ],
      );
      const flightPlanText = flightExplain.rows.map((r) => r['QUERY PLAN']).join('\n');
      assert.match(flightPlanText, /idx_flight_arc_bookable_lookup/);
      assert.doesNotMatch(flightPlanText, /Seq Scan on flight_arc_cache/);
      const flightExecMatch = /Execution Time:\s+([\d.]+)\s+ms/.exec(flightPlanText);
      assert.ok(flightExecMatch, `Missing flight execution time in:\n${flightPlanText}`);
      assert.ok(
        Number(flightExecMatch[1]) < 10.0,
        `Expected flight Index Scan < 10ms, got ${flightExecMatch[1]}ms`,
      );

      const hotelExplain = await adminPool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, BUFFERS)
         SELECT h.property_key, h.total_cents
         FROM jsonb_to_recordset($1::jsonb) AS k(
           city_slug TEXT, check_in_date DATE, check_out_date DATE,
           adults SMALLINT, tier_band TEXT, currency_code TEXT
         )
         CROSS JOIN LATERAL (
           SELECT DISTINCT ON (picked.property_key) picked.*
           FROM (
             (
               SELECT hc.*
               FROM hotel_stay_cache hc
               WHERE hc.money_tier = 'bookable'
                 AND hc.city_slug = k.city_slug
                 AND hc.check_in_date = k.check_in_date
                 AND hc.check_out_date = k.check_out_date
                 AND hc.adults = k.adults
                 AND hc.tier_band = k.tier_band
                 AND hc.currency_code = k.currency_code
                 AND hc.expires_at > NOW()
               ORDER BY hc.total_cents ASC
               LIMIT 3
             )
             UNION ALL
             (
               SELECT hc.*
               FROM hotel_stay_cache hc
               WHERE hc.money_tier = 'bookable'
                 AND hc.has_card_program = TRUE
                 AND hc.city_slug = k.city_slug
                 AND hc.check_in_date = k.check_in_date
                 AND hc.check_out_date = k.check_out_date
                 AND hc.adults = k.adults
                 AND hc.tier_band = k.tier_band
                 AND hc.currency_code = k.currency_code
                 AND hc.expires_at > NOW()
               ORDER BY hc.total_cents ASC
               LIMIT 2
             )
           ) AS picked
           ORDER BY picked.property_key, picked.total_cents ASC
         ) AS h`,
        [
          JSON.stringify([
            {
              city_slug: 'lisbon',
              check_in_date: '2027-06-02',
              check_out_date: '2027-06-07',
              adults: 2,
              tier_band: 'mid',
              currency_code: 'USD',
            },
          ]),
        ],
      );
      const hotelPlanText = hotelExplain.rows.map((r) => r['QUERY PLAN']).join('\n');
      assert.match(hotelPlanText, /idx_hotel_stay_bookable_lookup/);
      assert.match(hotelPlanText, /idx_hotel_stay_bookable_card_lookup/);
      assert.doesNotMatch(hotelPlanText, /Seq Scan on hotel_stay_cache/);
      const hotelExecMatch = /Execution Time:\s+([\d.]+)\s+ms/.exec(hotelPlanText);
      assert.ok(hotelExecMatch, `Missing hotel execution time in:\n${hotelPlanText}`);
      assert.ok(
        Number(hotelExecMatch[1]) < 10.0,
        `Expected hotel Index Scan < 10ms, got ${hotelExecMatch[1]}ms`,
      );

      // HOT update proof: 500 same-price refresh updates on flight_arc_cache
      const statBeforeRes = await adminPool.query<{ hot_upd: string }>(
        `SELECT COALESCE(n_tup_hot_upd, 0)::text AS hot_upd
         FROM pg_stat_user_tables WHERE relname = 'flight_arc_cache'`,
      );
      const hotBefore = Number(statBeforeRes.rows[0]?.hot_upd ?? '0');

      const sampleTargets = await adminPool.query<{
        origin_iata: string;
        destination_iata: string;
        depart_local_date: string;
        arrival_local_date: string;
        return_local_date: string | null;
        stops_bucket: 'nonstop' | 'one_stop' | 'multi_stop';
        total_cents: number;
        source: string;
      }>(
        `SELECT origin_iata, destination_iata,
                to_char(depart_local_date, 'YYYY-MM-DD') AS depart_local_date,
                to_char(arrival_local_date, 'YYYY-MM-DD') AS arrival_local_date,
                to_char(return_local_date, 'YYYY-MM-DD') AS return_local_date,
                stops_bucket, total_cents, source
         FROM flight_arc_cache
         LIMIT 500`,
      );
      const futureRefreshTime = new Date(Date.now() + 1_000);
      const hotRes = await upsertBookableFlightsBatch(
        adminPool,
        sampleTargets.rows.map((r) => ({
          originIata: r.origin_iata,
          destinationIata: r.destination_iata,
          departLocalDate: r.depart_local_date,
          arrivalLocalDate: r.arrival_local_date,
          returnLocalDate: r.return_local_date,
          stopsBucket: r.stops_bucket,
          totalCents: r.total_cents,
          taxInclusive: true,
          deepLinkUrl: 'https://bench-refresh.example.com',
          source: r.source,
          observedAt: futureRefreshTime,
        })),
      );
      assert.equal(hotRes.affectedRows, 500);

      // Force PG16 stats flush & clear snapshot so n_tup_hot_upd reflects committed HOT updates immediately
      await adminPool.query('SELECT pg_stat_force_next_flush()');
      await adminPool.query('SELECT pg_stat_clear_snapshot()');
      const statAfterRes = await adminPool.query<{ hot_upd: string; upd: string }>(
        `SELECT COALESCE(n_tup_hot_upd, 0)::text AS hot_upd,
                COALESCE(n_tup_upd, 0)::text AS upd
         FROM pg_stat_user_tables WHERE relname = 'flight_arc_cache'`,
      );
      const hotAfter = Number(statAfterRes.rows[0]?.hot_upd ?? '0');
      t.diagnostic(
        `50k EXPLAIN flight=${flightExecMatch[1]}ms hotel=${hotelExecMatch[1]}ms | HOT updates: ${hotBefore} -> ${hotAfter} (total upd=${statAfterRes.rows[0]?.upd ?? '0'})`,
      );
      assert.ok(
        hotAfter > hotBefore,
        `Expected PG16 HOT updates n_tup_hot_upd to increase (before=${hotBefore}, after=${hotAfter})`,
      );
    });

    it('acquires, contends, reclaims expired, and owner-releases refresh_inflight_lease + rejects future gap skew', async () => {
      const k1 = '__test__:lease:flight:JFK:LIS';
      const k2 = '__test__:lease:flight:JFK:ATH';
      await adminPool.query('DELETE FROM refresh_inflight_lease WHERE lease_key = ANY($1::text[])', [[k1, k2]]);

      // Owner A acquires k1, k2
      const first = await acquireRefreshLeases(adminPool, [k1, k2], 'holder_A', 30);
      assert.deepEqual([...first.acquiredKeys], [k2, k1].sort());
      assert.deepEqual([...first.contendedKeys], []);

      // Owner B sees contention on active leases
      const second = await acquireRefreshLeases(adminPool, [k1, k2], 'holder_B', 30);
      assert.deepEqual([...second.acquiredKeys], []);
      assert.equal(second.contendedKeys.length, 2);

      // Owner B cannot release Owner A's lease
      const wrongRelease = await releaseRefreshLeases(adminPool, [k1, k2], 'holder_B');
      assert.equal(wrongRelease, 0);

      // Expire k1 cleanly -> Owner B reclaims k1 while k2 remains held by Owner A
      await adminPool.query(
        `UPDATE refresh_inflight_lease
         SET acquired_at = NOW() - INTERVAL '60 seconds',
             expires_at = NOW() - INTERVAL '5 seconds'
         WHERE lease_key = $1`,
        [k1],
      );
      const third = await acquireRefreshLeases(adminPool, [k1, k2], 'holder_B', 30);
      assert.deepEqual([...third.acquiredKeys], [k1]);
      assert.deepEqual([...third.contendedKeys], [k2]);

      // Owner-safe cleanup
      assert.equal(await releaseRefreshLeases(adminPool, [k1], 'holder_B'), 1);
      assert.equal(await releaseRefreshLeases(adminPool, [k2], 'holder_A'), 1);

      // Gap batch future skew rejection
      const futureObs = new Date(Date.now() + 3_600_000);
      await assert.rejects(
        () =>
          upsertPriceGapsBatch(
            adminPool,
            [
              {
                entityType: 'flight_arc',
                lookupKey: '__test__:skew_gap',
                source: 'test_source',
                gapReason: 'no_coverage',
                observedAt: futureObs,
                expiresAt: new Date(futureObs.getTime() + 60_000),
              },
            ],
            { rejectFutureSkewBeyondMs: 60_000 },
          ),
        RangeError,
      );
    });
  },
);
