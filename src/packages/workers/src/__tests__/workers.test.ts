import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  attachFreshness,
  assertObservationTruthInvariant,
  type CacheLookupQuery,
  type FreshnessOptions,
  type InsertObservationInput,
  type ObservationWithFreshness,
  type PriceObservationRow,
  type ProviderRefreshRunRow,
  type StartRefreshRunInput,
  type FinishRefreshRunInput,
} from '@tripbuilder/db';
import type { FetchRequest, ProviderAdapter, ProviderFetchResult } from '../adapter.js';
import {
  DuffelFlightsAdapter,
  extractLocalIsoDate,
  parseAmountToCents,
} from '../adapters/duffel-flights.js';
import { ExcursionCatalogAdapter } from '../adapters/excursion-catalog.js';
import { RotatingHotelAdapter, type HotelProviderId } from '../adapters/hotel-rotating.js';
import {
  CacheFirstExecutor,
  isRefreshPausedFromEnv,
  type ObservationStore,
} from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import {
  BoundedLaneScheduler,
  FLIGHT_TOPUP_LANE_ID,
  type RefreshRunLogger,
  type ScheduledTask,
} from '../lane-scheduler.js';

/**
 * In-memory ObservationStore enforcing the same truth invariants as PostgreSQL.
 */
class InMemoryObservationStore implements ObservationStore {
  readonly rows: PriceObservationRow[] = [];
  #seq = 0;

  async findCacheFirst(
    query: CacheLookupQuery,
    options: FreshnessOptions = {},
  ): Promise<ObservationWithFreshness | null> {
    const matching = this.rows.filter((row) => {
      if (row.cityId !== query.cityId) return false;
      if (row.component !== query.component) return false;
      if (row.departDate !== query.departDate) return false;
      if (
        query.destinationCityId !== undefined &&
        row.destinationCityId !== query.destinationCityId
      ) {
        return false;
      }
      if (query.returnDate !== undefined && row.returnDate !== query.returnDate) {
        return false;
      }
      if (query.travelers !== undefined && row.travelers !== query.travelers) {
        return false;
      }
      if (query.provider !== undefined && row.provider !== query.provider) {
        return false;
      }
      if (query.excludeGaps && row.status === 'gap') return false;
      if (query.excludeEstimates && row.status === 'estimate') return false;
      return true;
    });

    matching.sort((a, b) => {
      const aReal = a.status === 'live' || a.status === 'cached' || a.status === 'stale' ? 0 : 1;
      const bReal = b.status === 'live' || b.status === 'cached' || b.status === 'stale' ? 0 : 1;
      if (aReal !== bReal) return aReal - bReal;
      return b.fetchedAt.getTime() - a.fetchedAt.getTime();
    });

    const latest = matching[0];
    return latest ? attachFreshness(latest, options) : null;
  }

  async insertObservation(input: InsertObservationInput): Promise<PriceObservationRow> {
    assertObservationTruthInvariant(input);
    this.#seq += 1;
    const row: PriceObservationRow = {
      id: `obs-${this.#seq}`,
      cityId: input.cityId,
      destinationCityId: input.destinationCityId ?? null,
      component: input.component,
      provider: input.provider,
      sourceLabel: input.sourceLabel,
      fetchedAt: input.fetchedAt,
      expiresAt: input.expiresAt ?? null,
      departDate: input.departDate,
      returnDate: input.returnDate ?? null,
      arrivalLocalDate: input.arrivalLocalDate ?? null,
      nights: input.nights ?? null,
      travelers: input.travelers ?? 2,
      valueCents: input.valueCents,
      taxesFeesCents: input.taxesFeesCents ?? null,
      atPropertyCents: input.atPropertyCents ?? null,
      currency: (input.currency ?? 'USD').toUpperCase(),
      status: input.status,
      gapReason: input.status === 'gap' ? input.gapReason : null,
      gapDetail: input.gapDetail ?? null,
      isMemberPrice: input.isMemberPrice ?? false,
      isRefundable: input.isRefundable ?? null,
      optionName: input.optionName ?? null,
      fareOrRoomSpec: input.fareOrRoomSpec ?? {},
      deepLink: input.deepLink ?? null,
      refreshRunId: input.refreshRunId ?? null,
    };
    this.rows.push(row);
    return row;
  }
}

class InMemoryRunLogger implements RefreshRunLogger {
  readonly runs: ProviderRefreshRunRow[] = [];
  #seq = 0;

  async startRun(input: StartRefreshRunInput): Promise<ProviderRefreshRunRow> {
    this.#seq += 1;
    const row: ProviderRefreshRunRow = {
      id: `run-${this.#seq}`,
      epochId: input.epochId,
      laneId: input.laneId,
      provider: input.provider,
      batchIndex: input.batchIndex,
      status: input.status ?? 'running',
      rowsWritten: 0,
      gapsRecorded: 0,
      http429Count: 0,
      cooldownUntil: null,
      startedAt: new Date('2027-06-01T12:00:00Z'),
      finishedAt: null,
      notes: input.notes ?? null,
    };
    this.runs.push(row);
    return row;
  }

  async finishRun(input: FinishRefreshRunInput): Promise<ProviderRefreshRunRow> {
    const idx = this.runs.findIndex((r) => r.id === input.id);
    if (idx === -1) {
      throw new Error(`Run not found: ${input.id}`);
    }
    const existing = this.runs[idx]!;
    const updated: ProviderRefreshRunRow = {
      ...existing,
      status: input.status,
      rowsWritten: input.rowsWritten,
      gapsRecorded: input.gapsRecorded,
      http429Count: input.http429Count,
      cooldownUntil: input.cooldownUntil ?? null,
      finishedAt: input.finishedAt ?? new Date('2027-06-01T12:00:10Z'),
      notes: input.notes ?? existing.notes,
    };
    this.runs[idx] = updated;
    return updated;
  }
}

describe('ProviderCooldownTracker (HTTP 429 exponential backoff + circuit breaker)', () => {
  it('doubles backoff per 429 with bounded jitter cap and respects Retry-After', () => {
    let nowMs = 1_000_000;
    const tracker = new ProviderCooldownTracker({
      baseDelayMs: 10_000,
      maxDelayMs: 50_000,
      jitterRatio: 0.2,
      nowFn: () => nowMs,
      randomFn: () => 0.5, // +10% jitter
    });

    assert.equal(tracker.getState('duffel'), 'closed');
    assert.equal(tracker.canAttempt('duffel'), true);

    // 1st 429: 10_000 + 10% = 11_000 ms
    const snap1 = tracker.recordRateLimit('duffel');
    assert.equal(snap1.state, 'open');
    assert.equal(snap1.consecutive429s, 1);
    assert.equal(snap1.cooldownUntilMs, nowMs + 11_000);
    assert.equal(tracker.canAttempt('duffel'), false);

    // 2nd 429: 20_000 + 10% = 22_000 ms
    const snap2 = tracker.recordRateLimit('duffel');
    assert.equal(snap2.consecutive429s, 2);
    assert.equal(snap2.cooldownUntilMs, nowMs + 22_000);

    // 3rd 429: 40_000 + 10% = 44_000 ms
    const snap3 = tracker.recordRateLimit('duffel');
    assert.equal(snap3.cooldownUntilMs, nowMs + 44_000);

    // 4th 429: capped strictly at maxDelayMs = 50_000 ms even with jitter
    const snap4 = tracker.recordRateLimit('duffel');
    assert.equal(snap4.cooldownUntilMs, nowMs + 50_000);

    // Retry-After larger than initial backoff is honored (still capped at maxDelayMs)
    const snapRetryAfter = tracker.recordRateLimit('expedia', 45);
    assert.equal(snapRetryAfter.cooldownUntilMs, nowMs + 45_000);

    // Advance clock past cooldown -> half_open allows exactly one concurrent probe
    nowMs += 50_000;
    assert.equal(tracker.getState('duffel'), 'half_open');
    assert.equal(tracker.tryAcquireAttempt('duffel'), true);
    assert.equal(tracker.tryAcquireAttempt('duffel'), false); // stampede blocked

    // Probe succeeds -> circuit closes and resets consecutive 429 count
    const closed = tracker.recordSuccess('duffel');
    assert.equal(closed.state, 'closed');
    assert.equal(closed.consecutive429s, 0);
    assert.equal(closed.cooldownUntilMs, null);
    assert.equal(tracker.canAttempt('duffel'), true);
  });
});

describe('RotatingHotelAdapter (provider failover, member flag, no login-wall scraping)', () => {
  it('rotates away from cooled-down provider, flags member prices, and rejects login walls', async () => {
    const now = new Date('2027-06-01T12:00:00Z');
    const cooldowns = new ProviderCooldownTracker({
      baseDelayMs: 60_000,
      maxDelayMs: 300_000,
      jitterRatio: 0,
      nowFn: () => now.getTime(),
    });

    const attemptedProviders: HotelProviderId[] = [];

    const adapter = new RotatingHotelAdapter({
      cooldowns,
      rotationOrder: ['expedia', 'agoda', 'radisson'],
      apiKeys: {
        expedia: 'test-expedia-key',
        agoda: 'test-agoda-key',
        radisson: 'test-radisson-key',
      },
      nowFn: () => now,
      transport: async (provider) => {
        attemptedProviders.push(provider);
        if (provider === 'expedia') {
          return {
            kind: 'rate_limited',
            httpStatus: 429,
            retryAfterSeconds: 120,
            detail: 'Expedia 429',
          };
        }
        if (provider === 'agoda') {
          return {
            kind: 'quotes',
            httpStatus: 200,
            quotes: [
              {
                propertyId: 'ag-1',
                propertyName: 'Hotel Chiado Central',
                neighborhood: 'Baixa-Chiado',
                roomName: 'Twin Superior',
                totalCents: 118_871,
                taxesFeesCents: 14_200,
                atPropertyCents: 2_800,
                currency: 'USD',
                isMemberPrice: true,
                requiresLoginWall: false,
                isRefundable: true,
                deepLink: 'https://www.agoda.com/hotel-chiado/exact',
              },
            ],
          };
        }
        return {
          kind: 'quotes',
          httpStatus: 200,
          quotes: [
            {
              propertyId: 'rad-1',
              propertyName: 'Radisson Blu Lisbon',
              neighborhood: 'Campo Grande',
              roomName: 'Standard Double',
              totalCents: 125_000,
              taxesFeesCents: 15_000,
              atPropertyCents: 2_800,
              currency: 'USD',
              isMemberPrice: false,
              requiresLoginWall: false,
              isRefundable: true,
              deepLink: 'https://www.radissonhotels.com/lisbon/exact',
            },
          ],
        };
      },
    });

    const req: FetchRequest = {
      cityId: 'lisbon',
      component: 'hotel',
      departDate: '2027-06-15',
      returnDate: '2027-06-22',
      nights: 7,
      travelers: 2,
      hotelTier: 'mid_range',
    };

    // First call: expedia hits 429 -> immediately fails over to agoda
    const first = await adapter.fetch(req);
    assert.equal(first.kind, 'observation');
    assert.equal(first.provider, 'agoda');
    assert.equal(first.observation.isMemberPrice, true);
    assert.equal(first.observation.atPropertyCents, 2_800);
    assert.match(first.observation.sourceLabel, /MEMBER RATE/);
    assert.equal(cooldowns.getState('expedia'), 'open');
    assert.deepEqual(attemptedProviders, ['expedia', 'agoda']);

    // Second call: expedia is skipped while circuit is open
    attemptedProviders.length = 0;
    const second = await adapter.fetch(req);
    assert.equal(second.kind, 'observation');
    assert.equal(attemptedProviders.includes('expedia'), false);

    // Login-wall-only rates must return gapReason='login_wall' with valueCents=null
    const loginWallAdapter = new RotatingHotelAdapter({
      cooldowns: new ProviderCooldownTracker({ nowFn: () => now.getTime() }),
      rotationOrder: ['expedia'],
      apiKeys: { expedia: 'test-key' },
      nowFn: () => now,
      transport: async () => ({
        kind: 'quotes',
        httpStatus: 200,
        quotes: [
          {
            propertyId: 'secret-1',
            propertyName: 'Member Only Palace',
            neighborhood: 'Center',
            roomName: 'King',
            totalCents: 99_900,
            taxesFeesCents: null,
            atPropertyCents: null,
            currency: 'USD',
            isMemberPrice: true,
            requiresLoginWall: true,
            isRefundable: false,
            deepLink: null,
          },
        ],
      }),
    });

    const loginWallResult = await loginWallAdapter.fetch(req);
    assert.equal(loginWallResult.kind, 'gap');
    assert.equal(loginWallResult.observation.status, 'gap');
    assert.equal(loginWallResult.observation.valueCents, null);
    assert.equal(loginWallResult.observation.gapReason, 'login_wall');
  });
});

describe('CacheFirstExecutor (REFRESH_PAUSED gate & preserving prior truth labels)', () => {
  it('fails closed on REFRESH_PAUSED and never overwrites stale real data', async () => {
    assert.equal(isRefreshPausedFromEnv({}), true);
    assert.equal(isRefreshPausedFromEnv({ REFRESH_PAUSED: 'true' }), true);
    assert.equal(isRefreshPausedFromEnv({ REFRESH_PAUSED: 'false' }), false);

    const oldFetchedAt = new Date('2027-06-01T00:00:00Z');
    const now = new Date('2027-06-02T12:00:00Z'); // 36h later -> stale
    const store = new InMemoryObservationStore();

    await store.insertObservation({
      cityId: 'athens',
      component: 'hotel',
      provider: 'expedia',
      sourceLabel: 'Expedia Rapid Official API (Dec 15 capture)',
      fetchedAt: oldFetchedAt,
      departDate: '2027-08-09',
      returnDate: '2027-08-12',
      nights: 3,
      travelers: 2,
      valueCents: 54_200,
      currency: 'USD',
      status: 'live',
      optionName: 'Electra Metropolis',
    });

    let liveFetchCalled = false;
    const mockAdapter: ProviderAdapter = {
      providerId: 'expedia',
      supportedComponents: ['hotel'],
      isReadOnlySearch: true,
      isConfigured: () => true,
      async fetch(): Promise<ProviderFetchResult> {
        liveFetchCalled = true;
        throw new Error('Must never be called when REFRESH_PAUSED=true');
      },
    };

    const pausedExecutor = new CacheFirstExecutor({
      store,
      cooldowns: new ProviderCooldownTracker({ nowFn: () => now.getTime() }),
      isRefreshPaused: () => true,
      nowFn: () => now,
    });

    const outcome = await pausedExecutor.execute(
      {
        cityId: 'athens',
        component: 'hotel',
        departDate: '2027-08-09',
        returnDate: '2027-08-12',
        nights: 3,
        travelers: 2,
      },
      [mockAdapter],
    );

    assert.equal(liveFetchCalled, false);
    assert.equal(outcome.action, 'preserved_paused');
    assert.equal(outcome.preservedPrior, true);
    assert.equal(outcome.observation.effectiveStatus, 'stale');
    assert.equal(outcome.observation.valueCents, 54_200);
    assert.equal(
      outcome.observation.sourceLabel,
      'Expedia Rapid Official API (Dec 15 capture)',
    );
    assert.equal(outcome.observation.fetchedAt.toISOString(), oldFetchedAt.toISOString());

    // When cache is empty and REFRESH_PAUSED=true, records explicit named gap
    const emptyOutcome = await pausedExecutor.execute(
      {
        cityId: 'crete',
        component: 'hotel',
        departDate: '2027-08-12',
        returnDate: '2027-08-16',
        nights: 4,
        travelers: 2,
      },
      [mockAdapter],
    );

    assert.equal(emptyOutcome.action, 'gap_recorded');
    assert.equal(emptyOutcome.observation.status, 'gap');
    assert.equal(emptyOutcome.observation.valueCents, null);
    assert.equal(emptyOutcome.observation.gapReason, 'not_researched');
  });

  it('preserves prior truth labels on partial refresh 429 cooldown and blocks estimate overwrite', async () => {
    const oldFetchedAt = new Date('2027-06-01T00:00:00Z');
    const now = new Date('2027-06-02T00:00:00Z'); // stale (>6h)
    const store = new InMemoryObservationStore();

    await store.insertObservation({
      cityId: 'lisbon',
      component: 'flight',
      provider: 'duffel',
      sourceLabel: 'Duffel Offer Requests API (read-only live search)',
      fetchedAt: oldFetchedAt,
      departDate: '2027-06-15',
      returnDate: '2027-06-22',
      arrivalLocalDate: '2027-06-16',
      travelers: 2,
      valueCents: 162_400,
      currency: 'USD',
      status: 'live',
      optionName: 'TAP Air Portugal IAD-LIS',
    });

    const cooldowns = new ProviderCooldownTracker({
      baseDelayMs: 60_000,
      jitterRatio: 0,
      nowFn: () => now.getTime(),
    });

    const rateLimitedAdapter: ProviderAdapter = {
      providerId: 'duffel',
      supportedComponents: ['flight'],
      isReadOnlySearch: true,
      isConfigured: () => true,
      async fetch(): Promise<ProviderFetchResult> {
        return {
          kind: 'rate_limited',
          provider: 'duffel',
          httpStatus: 429,
          retryAfterSeconds: 90,
          detail: '429 rate limited',
        };
      },
    };

    const bogusEstimateAdapter: ProviderAdapter = {
      providerId: 'modeled_fallback',
      supportedComponents: ['flight'],
      isReadOnlySearch: true,
      isConfigured: () => true,
      async fetch(request): Promise<ProviderFetchResult> {
        return {
          kind: 'observation',
          provider: 'modeled_fallback',
          httpStatus: 200,
          observation: {
            cityId: request.cityId,
            component: 'flight',
            provider: 'modeled_fallback',
            sourceLabel: 'Modeled prior',
            fetchedAt: now,
            departDate: request.departDate,
            returnDate: request.returnDate ?? null,
            travelers: request.travelers,
            valueCents: 100_000,
            status: 'estimate',
          },
        };
      },
    };

    const executor = new CacheFirstExecutor({
      store,
      cooldowns,
      isRefreshPaused: () => false,
      nowFn: () => now,
    });

    const outcome = await executor.execute(
      {
        cityId: 'lisbon',
        component: 'flight',
        departDate: '2027-06-15',
        returnDate: '2027-06-22',
        travelers: 2,
      },
      [rateLimitedAdapter, bogusEstimateAdapter],
    );

    assert.equal(outcome.action, 'preserved_stale');
    assert.equal(outcome.preservedPrior, true);
    assert.equal(outcome.http429Count, 1);
    assert.equal(outcome.observation.valueCents, 162_400);
    assert.equal(outcome.observation.effectiveStatus, 'stale');
    assert.equal(
      outcome.observation.sourceLabel,
      'Duffel Offer Requests API (read-only live search)',
    );
    assert.equal(outcome.observation.fetchedAt.toISOString(), oldFetchedAt.toISOString());
    // Confirm the store was NOT polluted with an estimate or gap row over the real observation
    assert.equal(store.rows.length, 1);
  });
});

describe('DuffelFlightsAdapter & ExcursionCatalogAdapter', () => {
  it('parses Duffel read-only Offer Requests accurately and returns portal_gated when unconfigured', async () => {
    assert.equal(parseAmountToCents('1428.50'), 142_850);
    assert.equal(parseAmountToCents('95'), 9_500);
    assert.equal(extractLocalIsoDate('2027-06-16T07:15:00+01:00'), '2027-06-16');

    const unconfigured = new DuffelFlightsAdapter({ apiKey: '' });
    assert.equal(unconfigured.isConfigured(), false);
    const gapRes = await unconfigured.fetch({
      cityId: 'lisbon',
      component: 'flight',
      originIata: 'IAD',
      destinationIata: 'LIS',
      departDate: '2027-06-15',
      returnDate: '2027-06-22',
      travelers: 2,
    });
    assert.equal(gapRes.kind, 'gap');
    assert.equal(gapRes.observation.gapReason, 'portal_gated');
    assert.equal(gapRes.observation.valueCents, null);

    let requestedUrl = '';
    const duffel = new DuffelFlightsAdapter({
      apiKey: 'duffel_test_readonly_token',
      nowFn: () => new Date('2027-06-01T12:00:00Z'),
      fetchFn: async (input) => {
        requestedUrl = String(input);
        const body = {
          data: {
            id: 'orq_123',
            offers: [
              {
                id: 'off_cheap',
                total_amount: '1511.58',
                total_currency: 'USD',
                tax_amount: '248.10',
                expires_at: '2027-06-01T12:45:00Z',
                owner: { name: 'TAP Air Portugal', iata_code: 'TP' },
                conditions: {
                  refund_before_departure: { allowed: false },
                  change_before_departure: { allowed: true },
                },
                slices: [
                  {
                    duration: 'PT7H15M',
                    segments: [
                      {
                        departing_at: '2027-06-15T22:10:00-04:00',
                        arriving_at: '2027-06-16T10:25:00+01:00',
                        origin: { iata_code: 'IAD' },
                        destination: { iata_code: 'LIS' },
                        marketing_carrier: { name: 'TAP Air Portugal', iata_code: 'TP' },
                        marketing_carrier_flight_number: '234',
                        passengers: [
                          {
                            cabin_class: 'economy',
                            cabin_class_marketing_name: 'Discount Economy',
                            baggages: [
                              { type: 'carry_on', quantity: 1 },
                              { type: 'checked', quantity: 0 },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        };
        return new Response(JSON.stringify(body), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    const liveRes = await duffel.fetch({
      cityId: 'lisbon',
      component: 'flight',
      originIata: 'IAD',
      destinationIata: 'LIS',
      departDate: '2027-06-15',
      returnDate: '2027-06-22',
      travelers: 2,
    });

    assert.equal(requestedUrl, 'https://api.duffel.com/air/offer_requests?return_offers=true');
    assert.equal(liveRes.kind, 'observation');
    assert.equal(liveRes.observation.valueCents, 151_158);
    assert.equal(liveRes.observation.taxesFeesCents, 24_810);
    assert.equal(liveRes.observation.arrivalLocalDate, '2027-06-16');
    assert.equal(liveRes.observation.isRefundable, false);
    assert.equal(liveRes.observation.status, 'live');
  });

  it('marks unconfirmed excursion date slots as unverified_date_slot gaps with null valueCents', async () => {
    const adapter = new ExcursionCatalogAdapter({
      nowFn: () => new Date('2027-06-01T12:00:00Z'),
      lookupFn: async (request) => ({
        kind: 'listing',
        httpStatus: 200,
        listing: {
          listingId: 'gyg-sintra-1',
          title: 'Sintra & Pena Palace Timed Entry',
          providerName: 'GetYourGuide Partner',
          exactListingUrl: 'https://www.getyourguide.com/sintra-t12345/',
          isExactListingUrl: true,
          onSale: true,
          soldOut: false,
          dateSlotVerified: request.excursionSlug === 'verified-slot',
          totalCents: 7_887,
          currency: 'USD',
          isRefundable: true,
        },
      }),
    });

    const unverified = await adapter.fetch({
      cityId: 'lisbon',
      component: 'excursion',
      departDate: '2027-05-12',
      travelers: 2,
      excursionSlug: 'unverified-slot',
    });
    assert.equal(unverified.kind, 'gap');
    assert.equal(unverified.observation.gapReason, 'unverified_date_slot');
    assert.equal(unverified.observation.valueCents, null);

    const verified = await adapter.fetch({
      cityId: 'lisbon',
      component: 'excursion',
      departDate: '2027-05-12',
      travelers: 2,
      excursionSlug: 'verified-slot',
    });
    assert.equal(verified.kind, 'observation');
    assert.equal(verified.observation.status, 'live');
    assert.equal(verified.observation.valueCents, 7_887);
  });
});

describe('BoundedLaneScheduler (3 general + 1 flight-only top-up)', () => {
  it('routes flight top-ups exclusively to lane 4 and produces a structured CoverageReport', async () => {
    const now = new Date('2027-06-01T12:00:00Z');
    const store = new InMemoryObservationStore();
    const cooldowns = new ProviderCooldownTracker({ nowFn: () => now.getTime() });
    const runLogger = new InMemoryRunLogger();

    const hotelAdapter: ProviderAdapter = {
      providerId: 'expedia',
      supportedComponents: ['hotel'],
      isReadOnlySearch: true,
      isConfigured: () => true,
      async fetch(req): Promise<ProviderFetchResult> {
        return {
          kind: 'observation',
          provider: 'expedia',
          httpStatus: 200,
          observation: {
            cityId: req.cityId,
            component: 'hotel',
            provider: 'expedia',
            sourceLabel: 'Expedia Rapid Official API',
            fetchedAt: now,
            departDate: req.departDate,
            returnDate: req.returnDate ?? null,
            travelers: req.travelers,
            valueCents: 90_000,
            status: 'live',
          },
        };
      },
    };

    const flightAdapter: ProviderAdapter = {
      providerId: 'duffel',
      supportedComponents: ['flight'],
      isReadOnlySearch: true,
      isConfigured: () => true,
      async fetch(req): Promise<ProviderFetchResult> {
        return {
          kind: 'observation',
          provider: 'duffel',
          httpStatus: 200,
          observation: {
            cityId: req.cityId,
            component: 'flight',
            provider: 'duffel',
            sourceLabel: 'Duffel Offer Requests API',
            fetchedAt: now,
            departDate: req.departDate,
            returnDate: req.returnDate ?? null,
            arrivalLocalDate: req.departDate,
            travelers: req.travelers,
            valueCents: 140_000,
            status: 'live',
          },
        };
      },
    };

    const executor = new CacheFirstExecutor({
      store,
      cooldowns,
      isRefreshPaused: () => false,
      nowFn: () => now,
    });

    const scheduler = new BoundedLaneScheduler({
      executor,
      cooldowns,
      adapters: [hotelAdapter, flightAdapter],
      batchSize: 2,
      maxConcurrentLanes: 8, // must clamp strictly to 4
      isRefreshPaused: () => false,
      runLogger,
      nowFn: () => now,
    });

    const tasks: ScheduledTask[] = [
      {
        request: {
          cityId: 'lisbon',
          component: 'hotel',
          departDate: '2027-06-15',
          returnDate: '2027-06-20',
          travelers: 2,
        },
      },
      {
        request: {
          cityId: 'athens',
          component: 'hotel',
          departDate: '2027-06-15',
          returnDate: '2027-06-20',
          travelers: 2,
        },
      },
      {
        // Non-flight task requesting flight_topup must still be routed to general lanes
        priorityLane: 'flight_topup',
        request: {
          cityId: 'rome',
          component: 'hotel',
          departDate: '2027-06-15',
          returnDate: '2027-06-20',
          travelers: 2,
        },
      },
      {
        priorityLane: 'flight_topup',
        request: {
          cityId: 'lisbon',
          component: 'flight',
          departDate: '2027-06-15',
          returnDate: '2027-06-20',
          travelers: 2,
        },
      },
      {
        priorityLane: 'flight_topup',
        request: {
          cityId: 'athens',
          component: 'flight',
          departDate: '2027-06-15',
          returnDate: '2027-06-20',
          travelers: 2,
        },
      },
    ];

    const report = await scheduler.runEpoch(tasks, { epochId: 'epoch-2027-summer-01' });

    assert.equal(report.pausedByEnv, false);
    assert.equal(report.totalTasks, 5);
    assert.equal(report.liveRefreshed, 5);
    assert.equal(report.laneReports.length, 4);

    const lane4 = report.laneReports.find((l) => l.laneId === FLIGHT_TOPUP_LANE_ID);
    assert.ok(lane4);
    assert.equal(lane4.laneType, 'flight_topup');
    assert.equal(lane4.tasksProcessed, 2);

    const generalTasks = report.laneReports
      .filter((l) => l.laneType === 'general')
      .reduce((acc, l) => acc + l.tasksProcessed, 0);
    assert.equal(generalTasks, 3);
    assert.ok(runLogger.runs.length > 0);
    assert.equal(
      runLogger.runs.every((r) => r.status === 'completed'),
      true,
    );
  });
});
