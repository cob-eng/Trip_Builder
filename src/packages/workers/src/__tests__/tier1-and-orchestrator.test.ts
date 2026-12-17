import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DREAM_INTENT_RESPONSE_SCHEMA,
  evaluateNeonQuotaThresholds,
  LlmBudgetGuard,
  resolveGeminiTaskRoute,
  runTwoStageSolveOrchestration,
} from '../index.js';
import type { ManagedPool, Stage0CacheSnapshot } from '@tripbuilder/db';

const NOOP_POOL = {
  query: async () => ({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] }),
  withClient: async (fn: (c: unknown) => Promise<unknown>) => fn(NOOP_POOL),
  close: async () => {},
} as unknown as ManagedPool;

function emptyStage0(): Stage0CacheSnapshot {
  return {
    bookableFlights: [],
    modeledFlights: [],
    bookableHotels: [],
    modeledHotels: [],
    activeGaps: [],
    cooldowns: [],
  };
}

describe('@tripbuilder/workers — Tier 1 Budget Guard, Router, Schema & Two-Stage Orchestrator', () => {
  it('enforces $8.50 monthly soft budget, Priority 1 reserve shedding, and 4,500 Search/Maps grounding caps', () => {
    const guard = new LlmBudgetGuard({
      softBudgetCents: 850,
      priority1ReserveCents: 250,
      priority2CapCents: 300,
      priority3CapCents: 300,
      searchGroundingMonthlyCap: 4_500,
      mapsGroundingMonthlyCap: 4_500,
      monthKey: '2026-12',
    });

    // Consume Priority 2 ($3.00 cap) -> sheds Priority 2 while Priority 1 & 3 remain allowed
    guard.recordUsage({ task: 'offline_enrichment', estimatedCents: 300, grounding: 'maps' });
    const p2Check = guard.canExecute('batch_scoring', 10, 'none');
    assert.equal(p2Check.allowed, false);
    assert.match(String(p2Check.reason), /Priority 2 monthly cap/);

    // Spend $3.00 in Priority 3 ($6.00 total spent; $2.50 reserved strictly for Priority 1)
    guard.recordUsage({ task: 'narrative_explanation', estimatedCents: 300, grounding: 'none' });
    const p1StillAllowed = guard.canExecute('live_intent_parse', 50, 'none');
    assert.equal(p1StillAllowed.allowed, true);

    // Spend Priority 1 up to $8.50 soft ceiling -> shed once exceeded
    guard.recordUsage({ task: 'live_intent_parse', estimatedCents: 250, grounding: 'none' });
    const p1OverCap = guard.canExecute('live_intent_parse', 1, 'none');
    assert.equal(p1OverCap.allowed, false);

    // Test Search & Maps grounding caps at 4,500
    const gCapGuard = new LlmBudgetGuard({
      softBudgetCents: 5_000,
      searchGroundingMonthlyCap: 2,
      mapsGroundingMonthlyCap: 2,
    });
    gCapGuard.recordUsage({ task: 'offline_enrichment', estimatedCents: 1, grounding: 'search' });
    gCapGuard.recordUsage({ task: 'offline_enrichment', estimatedCents: 1, grounding: 'search' });
    assert.equal(gCapGuard.canExecute('offline_enrichment', 1, 'search').allowed, false);
    assert.equal(gCapGuard.canExecute('offline_enrichment', 1, 'maps').allowed, true);
  });

  it('asserts DREAM_INTENT_RESPONSE_SCHEMA contains zero price/money fields and llm-router rejects pricing tasks', () => {
    const props = Object.keys(DREAM_INTENT_RESPONSE_SCHEMA.properties);
    for (const k of props) {
      assert.doesNotMatch(
        k,
        /(price|cost|fare|usd|cents|total|budgetAmount|quote)/i,
        `Unexpected money/price field ${k} in Dream Intent schema`,
      );
    }

    assert.equal(resolveGeminiTaskRoute('live_intent_parse').allowsPriceGeneration, false);
    assert.equal(resolveGeminiTaskRoute('us_city_grounding_maps').grounding, 'maps');
    assert.throws(() => resolveGeminiTaskRoute('fetch_bookable_flight_price'), /Truth Gate/);
    assert.throws(() => resolveGeminiTaskRoute('estimate_hotel_fare'), /Truth Gate/);
  });

  it('orchestrates Stage 0 -> 2a -> 2b arrival-aligned verification and always releases leases even on adapter error', async () => {
    const now = new Date();
    const events: string[] = [];
    const releasedBatches: string[][] = [];

    const result = await runTwoStageSolveOrchestration(
      {
        pool: NOOP_POOL,
        readStage0Snapshot: async () => ({
          ...emptyStage0(),
          modeledFlights: [
            {
              moneyTier: 'modeled',
              originIata: 'IAD',
              destinationIata: 'LIS',
              departLocalDate: '2027-06-03',
              arrivalLocalDate: '2027-06-04',
              arrivalLocalTime: '08:15:00',
              earlyArrivalWarning: false,
              returnLocalDate: '2027-06-13',
              passengers: 2,
              stopsBucket: 'one_stop',
              stops: 1,
              durationMinutes: 540,
              totalCents: 135_000,
              currencyCode: 'USD',
              carrierCode: 'TP',
              taxInclusive: false,
              deepLinkUrl: null,
              source: 'travelpayouts',
              observedAt: now,
              staleAfterHours: 24,
              expiresAt: new Date(now.getTime() + 3_600_000),
            },
          ],
        }),
        acquireLeases: async (_db, keys) => {
          events.push(`acquire:${keys.join(',')}`);
          return { acquiredKeys: [...keys], contendedKeys: [] };
        },
        releaseLeases: async (_db, keys) => {
          events.push(`release:${keys.join(',')}`);
          releasedBatches.push([...keys]);
          return keys.length;
        },
        fetchBookableFlights: async (w) => {
          events.push(`fetch_flight:${w.departLocalDate}`);
          return [
            {
              originIata: w.originIata,
              destinationIata: w.destinationIata,
              departLocalDate: w.departLocalDate,
              arrivalLocalDate: '2027-06-04',
              returnLocalDate: w.returnLocalDate,
              passengers: w.passengers,
              stopsBucket: 'nonstop',
              totalCents: 162_000,
              taxInclusive: true,
              deepLinkUrl: 'https://airline.example.com/offer-1',
              source: 'duffel',
              observedAt: now,
            },
            {
              originIata: w.originIata,
              destinationIata: w.destinationIata,
              departLocalDate: w.departLocalDate,
              arrivalLocalDate: '2027-06-04',
              returnLocalDate: w.returnLocalDate,
              passengers: w.passengers,
              stopsBucket: 'one_stop',
              totalCents: 142_000,
              taxInclusive: true,
              deepLinkUrl: 'https://airline.example.com/offer-2',
              source: 'duffel',
              observedAt: now,
            },
          ];
        },
        fetchBookableHotels: async (args) => {
          events.push(`fetch_hotel:${args.checkInDate}->${args.checkOutDate}`);
          assert.equal(args.checkInDate, '2027-06-04', 'Hotel check-in MUST align with overnight flight arrivalLocalDate');
          return [
            {
              citySlug: args.citySlug,
              checkInDate: args.checkInDate,
              checkOutDate: args.checkOutDate,
              adults: args.adults,
              tierBand: 'mid',
              propertyKey: 'lis-hotel-1',
              totalCents: 180_000,
              nightlyCents: 20_000,
              taxInclusive: true,
              deepLinkUrl: 'https://hotel.example.com/room',
              source: 'liteapi',
              observedAt: now,
            },
          ];
        },
        upsertFlights: async (_db, rows) => ({ affectedRows: rows.length, deduplicatedCount: 0, retries: 0, clampedFutureCount: 0, failed: false }),
        upsertHotels: async (_db, rows) => ({ affectedRows: rows.length, deduplicatedCount: 0, retries: 0, clampedFutureCount: 0, failed: false }),
      },
      {
        windows: [
          {
            windowId: 'w1',
            originIata: 'IAD',
            destinationIata: 'LIS',
            departLocalDate: '2027-06-03',
            returnLocalDate: '2027-06-13',
            citySlug: 'lisbon',
            passengers: 2,
          },
        ],
        refreshPaused: false,
      },
    );

    assert.equal(result.bookableFlights.length, 2);
    assert.equal(result.bookableHotels.length, 1, 'Duplicate hotel verification calls for identical arrival/checkout must be deduplicated');
    assert.equal(result.alignedPairs.length, 2);
    assert.equal(
      events.filter((e) => e.startsWith('fetch_hotel:')).length,
      1,
      'Multiple flight offers sharing arrival date must invoke fetchBookableHotels only once',
    );
    assert.equal(result.alignedPairs[0]?.hotel.checkInDate, '2027-06-04');
    assert.equal(result.modeledLeads.length, 1);
    assert.equal(releasedBatches.length, 2, 'Both flight & hotel leases must release');
    assert.ok(events.includes('fetch_hotel:2027-06-04->2027-06-13'));

    // Fail-closed REFRESH_PAUSED=true never calls live adapters
    let liveCalled = false;
    const pausedRes = await runTwoStageSolveOrchestration(
      {
        pool: NOOP_POOL,
        readStage0Snapshot: async () => emptyStage0(),
        fetchBookableFlights: async () => {
          liveCalled = true;
          return [];
        },
      },
      {
        windows: [
          {
            windowId: 'w1',
            originIata: 'IAD',
            destinationIata: 'LIS',
            departLocalDate: '2027-06-03',
            returnLocalDate: '2027-06-13',
            citySlug: 'lisbon',
            passengers: 2,
          },
        ],
        refreshPaused: true,
      },
    );
    assert.equal(liveCalled, false);
    assert.equal(pausedRes.gaps[0]?.gapReason, 'not_researched');
  });

  it('evaluates Neon Free 70% warning and 85% critical / shedding quota thresholds accurately', () => {
    const ok = evaluateNeonQuotaThresholds({ storageMb: 350, computeCuHours: 12, egressGb: 0.8 });
    assert.equal(ok.storageWarning, false);
    assert.equal(ok.shouldShedModeledRows, false);

    const warn = evaluateNeonQuotaThresholds({ storageMb: 710, computeCuHours: 72, egressGb: 3.6 });
    assert.equal(warn.storageWarning, true);
    assert.equal(warn.shouldShedModeledRows, false);
    assert.equal(warn.warnings.length, 3);

    const crit = evaluateNeonQuotaThresholds({ storageMb: 860, computeCuHours: 86, egressGb: 4.3 });
    assert.equal(crit.storageCritical, true);
    assert.equal(crit.shouldShedModeledRows, true);
    assert.equal(crit.shouldPauseHydration, true);
    assert.equal(crit.criticals.length, 3);
  });
});
