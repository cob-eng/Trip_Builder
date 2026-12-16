import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCanonicalGapKey,
  closePool,
  createPgPool,
  type CachedFlightArcRow,
  type CachedHotelStayRow,
  type CachedPriceGapRow,
  type ManagedPool,
  type ProviderCooldownRow,
  type QueryExecutor,
  type QueryResult,
  type QueryResultRow,
} from '@tripbuilder/db';
import {
  createDbCooldownStore,
  deriveHotelAlignmentFromFlight,
  executeStage0TieredCacheRead,
  fetchPersistedProviderCooldowns,
  ProviderCooldownTracker,
  resolveStage0SlotPrecedence,
  runStage2aTo2bHandoff,
  type CooldownPersistenceStore,
} from '../index.js';

describe('Tiered cache worker wiring (003)', () => {
  it('ProviderCooldownTracker uses 10s L1 cache and falls back safely on DB error', async () => {
    let nowMs = 1_700_000_000_000;
    let readCalls = 0;
    let shouldFail = false;

    const rows: ProviderCooldownRow[] = [
      {
        providerId: 'liteapi_hotels',
        httpStatus: 429,
        cooldownUntil: new Date(nowMs + 60_000),
        consecutiveHits: 3,
        lastError: 'rate limited',
        updatedAt: new Date(nowMs - 5_000),
      },
    ];

    const persistence: CooldownPersistenceStore = {
      async readCooldowns() {
        readCalls += 1;
        if (shouldFail) {
          throw new Error('Neon connection timeout');
        }
        return rows;
      },
      async upsertCooldown(input) {
        if (shouldFail) {
          throw new Error('Neon write timeout');
        }
        return {
          providerId: input.providerId,
          httpStatus: input.httpStatus ?? 429,
          cooldownUntil: new Date(input.cooldownUntil),
          consecutiveHits: 4,
          lastError: input.lastError ?? null,
          updatedAt: new Date(nowMs),
        };
      },
      async clearCooldown() {
        if (shouldFail) {
          throw new Error('Neon clear timeout');
        }
      },
    };

    const tracker = new ProviderCooldownTracker({
      nowFn: () => nowMs,
      randomFn: () => 0,
      persistence,
      l1CacheTtlMs: 10_000,
    });

    // First sync hits DB
    const first = await tracker.syncFromDb();
    assert.deepEqual(first, { synced: true, degraded: false });
    assert.equal(readCalls, 1);
    assert.equal(await tracker.canAttemptWithDb('liteapi_hotels'), false);
    // Still within 10s L1 window -> no extra DB query
    assert.equal(readCalls, 1);

    // Advance 11s -> L1 cache expires and refreshes from DB
    nowMs += 11_000;
    await tracker.syncFromDb();
    assert.equal(readCalls, 2);

    // DB outage -> degrades cleanly to local in-memory state without throwing
    shouldFail = true;
    nowMs += 11_000;
    const degradedSync = await tracker.syncFromDb();
    assert.deepEqual(degradedSync, { synced: false, degraded: true });
    const snap = await tracker.recordRateLimitWithDb('duffel_flights', 45, '429');
    assert.equal(snap.state, 'open');
    assert.equal(snap.consecutive429s, 1);
  });

  it('resolveStage0SlotPrecedence enforces BookableMoney > price_gap_cache > ModeledMoney > miss', () => {
    const sampleFlight: CachedFlightArcRow = {
      moneyTier: 'bookable',
      originIata: 'JFK',
      destinationIata: 'LIS',
      departLocalDate: '2027-06-10',
      arrivalLocalDate: '2027-06-11',
      arrivalLocalTime: '05:30:00',
      earlyArrivalWarning: true,
      returnLocalDate: '2027-06-15',
      passengers: 2,
      stopsBucket: 'nonstop',
      stops: 0,
      durationMinutes: 420,
      totalCents: 52_000,
      currencyCode: 'USD',
      carrierCode: 'TP',
      taxInclusive: true,
      deepLinkUrl: 'https://book.example.com',
      source: 'duffel',
      observedAt: new Date('2026-12-16T12:00:00Z'),
      staleAfterHours: 1,
      expiresAt: new Date('2026-12-16T13:00:00Z'),
    };
    const sampleModeled: CachedFlightArcRow = {
      ...sampleFlight,
      moneyTier: 'modeled',
      taxInclusive: false,
      deepLinkUrl: null,
      totalCents: 44_000,
    };
    const sampleGap: CachedPriceGapRow = {
      entityType: 'flight_arc',
      lookupKey: buildCanonicalGapKey('flight_arc', {
        originIata: 'JFK',
        destinationIata: 'LIS',
        departLocalDate: '2027-06-10',
        returnLocalDate: '2027-06-15',
      }),
      source: 'duffel',
      gapReason: 'provider_cooldown',
      detail: '429 active',
      observedAt: new Date('2026-12-16T12:05:00Z'),
      expiresAt: new Date('2026-12-16T12:35:00Z'),
    };

    const r1 = resolveStage0SlotPrecedence({
      bookableRows: [sampleFlight],
      activeGaps: [sampleGap],
      modeledRows: [sampleModeled],
    });
    assert.equal(r1.kind, 'bookable');
    assert.equal(r1.truthStatus, 'cached');

    const r2 = resolveStage0SlotPrecedence({
      bookableRows: [],
      activeGaps: [sampleGap],
      modeledRows: [sampleModeled],
    });
    assert.equal(r2.kind, 'gap');
    assert.equal(r2.truthStatus, 'gap');

    const r3 = resolveStage0SlotPrecedence({
      bookableRows: [],
      activeGaps: [],
      modeledRows: [sampleModeled],
    });
    assert.equal(r3.kind, 'modeled');
    assert.equal(r3.truthStatus, 'estimate');

    const r4 = resolveStage0SlotPrecedence({
      bookableRows: [],
      activeGaps: [],
      modeledRows: [],
    });
    assert.equal(r4.kind, 'miss');
    assert.equal(r4.gapReason, 'not_researched');
  });

  it('executeStage0TieredCacheRead uses single pool.withClient checkout and respects REFRESH_PAUSED', async () => {
    let withClientCalls = 0;
    const queries: string[] = [];
    const mockPool: ManagedPool = {
      async query<R extends QueryResultRow = QueryResultRow>(): Promise<QueryResult<R>> {
        throw new Error('Expected sequential reads through pool.withClient, not pool.query');
      },
      async withClient<T>(fn: (client: QueryExecutor) => Promise<T>): Promise<T> {
        withClientCalls += 1;
        const client: QueryExecutor = {
          async query<R extends QueryResultRow = QueryResultRow>(
            text: string,
          ): Promise<QueryResult<R>> {
            queries.push(text);
            return { rows: [], rowCount: 0 };
          },
        };
        return await fn(client);
      },
      async close() {},
    };

    const result = await executeStage0TieredCacheRead(
      mockPool,
      {
        flightKeys: [
          {
            originIata: 'JFK',
            destinationIata: 'LIS',
            departLocalDate: '2027-06-10',
          },
        ],
        hotelKeys: [
          {
            citySlug: 'lisbon',
            checkInDate: '2027-06-11',
            checkOutDate: '2027-06-15',
          },
        ],
        gapKeys: [{ entityType: 'flight_arc', lookupKey: 'flight_arc:JFK:LIS:2027-06-10:0001-01-01:2:USD' }],
        includeModeled: true,
      },
      { isRefreshPaused: () => true },
    );

    assert.equal(result.paused, true);
    assert.equal(withClientCalls, 1);
    assert.equal(queries.length, 6);
  });

  it('deriveHotelAlignmentFromFlight locks checkInDate to arrivalLocalDate and flags <06:00 arrivals', () => {
    const preDawn = deriveHotelAlignmentFromFlight({
      arrivalLocalDate: '2027-06-11',
      arrivalLocalTime: '05:25:00',
    });
    assert.equal(preDawn.checkInDate, '2027-06-11');
    assert.equal(preDawn.earlyArrivalWarning, true);
    assert.ok(preDawn.earlyArrivalNote && preDawn.earlyArrivalNote.includes('05:25:00'));

    const afternoon = deriveHotelAlignmentFromFlight({
      arrivalLocalDate: '2027-06-11',
      arrivalLocalTime: '14:30:00',
    });
    assert.equal(afternoon.checkInDate, '2027-06-11');
    assert.equal(afternoon.earlyArrivalWarning, false);
    assert.equal(afternoon.earlyArrivalNote, null);
  });

  it('runStage2aTo2bHandoff respects REFRESH_PAUSED and verifies only hotel misses when unpaused', async () => {
    const executedSql: string[] = [];
    const mockDb: QueryExecutor = {
      async query<R extends QueryResultRow = QueryResultRow>(
        text: string,
      ): Promise<QueryResult<R>> {
        executedSql.push(text);
        if (text.includes('SELECT COUNT(*)::int AS affected_rows')) {
          return { rows: [{ affected_rows: 1 } as unknown as R], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      },
    };

    let verifyCalls = 0;
    const pausedRes = await runStage2aTo2bHandoff(mockDb, {
      verifiedFlights: [
        {
          originIata: 'JFK',
          destinationIata: 'LIS',
          departLocalDate: '2027-06-10',
          arrivalLocalDate: '2027-06-11',
          arrivalLocalTime: '05:10:00',
          stopsBucket: 'nonstop',
          totalCents: 52_000,
          taxInclusive: true,
          deepLinkUrl: 'https://flight.example.com',
          source: 'duffel',
          observedAt: new Date(),
        },
      ],
      hotelSlots: [
        {
          flight: { arrivalLocalDate: '2027-06-11', arrivalLocalTime: '05:10:00' },
          citySlug: 'lisbon',
          checkOutDate: '2027-06-15',
        },
      ],
      isRefreshPaused: () => true,
      verifyMissingHotels: async () => {
        verifyCalls += 1;
        return [];
      },
    });

    assert.equal(pausedRes.paused, true);
    assert.equal(verifyCalls, 0);
    assert.equal(pausedRes.alignments[0]?.checkInDate, '2027-06-11');
    assert.equal(pausedRes.alignments[0]?.earlyArrivalWarning, true);
    assert.equal(pausedRes.missingHotelKeys.length, 1);

    const activeRes = await runStage2aTo2bHandoff(mockDb, {
      verifiedFlights: [],
      hotelSlots: [
        {
          flight: { arrivalLocalDate: '2027-06-11', arrivalLocalTime: '05:10:00' },
          citySlug: 'lisbon',
          checkOutDate: '2027-06-15',
        },
      ],
      isRefreshPaused: () => false,
      verifyMissingHotels: async (missing) => {
        verifyCalls += 1;
        assert.equal(missing[0]?.checkInDate, '2027-06-11');
        return [
          {
            citySlug: 'lisbon',
            checkInDate: '2027-06-11',
            checkOutDate: '2027-06-15',
            propertyKey: 'almalusa',
            totalCents: 96_000,
            nightlyCents: 24_000,
            taxInclusive: true,
            deepLinkUrl: 'https://hotel.example.com/almalusa',
            source: 'liteapi',
            observedAt: new Date(),
          },
        ];
      },
    });

    assert.equal(activeRes.paused, false);
    assert.equal(verifyCalls, 1);
    assert.equal(activeRes.hotelUpsert?.affectedRows, 1);
    assert.ok(executedSql.some((s) => s.includes('hotel_stay_cache')));
  });

  it('fetchPersistedProviderCooldowns aborts immediately on pre-aborted AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort(new Error('5s route deadline exceeded'));
    await assert.rejects(
      () => fetchPersistedProviderCooldowns({ signal: controller.signal }),
      /5s route deadline exceeded/,
    );
  });

  it('createDbCooldownStore integrates cleanly with live PG16 when reachable', async (t) => {
    const dbUrl =
      process.env['DATABASE_URL'] ?? 'postgresql://tripbuilder:tripbuilder@127.0.0.1:5432/tripbuilder';
    let pool: ManagedPool | null = null;
    try {
      pool = createPgPool({
        connectionString: dbUrl,
        max: 1,
        connectionTimeoutMillis: 1_500,
        queryTimeoutMs: 2_000,
      });
      await pool.query('SELECT 1');
    } catch {
      if (pool) await pool.close().catch(() => undefined);
      t.skip('PostgreSQL 16 not reachable');
      return;
    }

    try {
      await pool.query("DELETE FROM provider_cooldown_state WHERE provider_id = 'test_worker_provider'");
      const store = createDbCooldownStore(pool);
      const tracker = new ProviderCooldownTracker({ persistence: store, l1CacheTtlMs: 10_000 });
      const snap = await tracker.recordRateLimitWithDb('test_worker_provider', 30, 'test 429');
      assert.equal(snap.state, 'open');

      const rows = await store.readCooldowns();
      assert.ok(rows.some((r) => r.providerId === 'test_worker_provider'));

      await tracker.recordSuccessWithDb('test_worker_provider');
      await pool.query("DELETE FROM provider_cooldown_state WHERE provider_id = 'test_worker_provider'");
    } finally {
      await pool.close();
      await closePool();
    }
  });
});
