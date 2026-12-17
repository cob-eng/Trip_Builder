/**
 * Two-Stage Solve Orchestrator (Stage 0 Cache -> Stage 1 Modeled Screen ->
 * Stage 2a Live Flight Verify -> Stage 2b Arrival-Aligned Hotel Verify -> Stage 2c Bookable Set).
 *
 * Enforces:
 *   - PgBouncer-safe cross-instance lease coalescing (acquireRefreshLeases / releaseRefreshLeases)
 *   - Fail-closed REFRESH_PAUSED & provider cooldown protection
 *   - Strict arrival-date alignment: hotel check_in_date = flight.arrival_local_date
 *   - Strict BookableMoney isolation: modeled leads NEVER mix into returned bookable quotes
 */
import {
  acquireRefreshLeases,
  isEarlyArrivalTime,
  releaseRefreshLeases,
  upsertBookableFlightsBatch,
  upsertBookableHotelsBatch,
  type CachedFlightArcRow,
  type CachedHotelStayRow,
  type ManagedPool,
  type Stage0CacheQuery,
  type Stage0CacheSnapshot,
  type UpsertFlightArcInput,
  type UpsertHotelStayInput,
} from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from './cache-first.js';

export interface TwoStageFlightWindow {
  readonly windowId: string;
  readonly originIata: string;
  readonly destinationIata: string;
  readonly departLocalDate: string;
  readonly returnLocalDate: string;
  readonly citySlug: string;
  readonly passengers: number;
  readonly currencyCode?: string | undefined;
}

export interface TwoStageOrchestrationRequest {
  readonly windows: readonly TwoStageFlightWindow[];
  readonly maxVerifyWindows?: number | undefined;
  readonly adults?: number | undefined;
  readonly currencyCode?: string | undefined;
  readonly requestedCardPrograms?: readonly string[] | undefined;
  readonly refreshPaused?: boolean | undefined;
  readonly leaseTtlSeconds?: number | undefined;
  readonly holderToken?: string | undefined;
}

export interface TwoStageOrchestrationDeps {
  readonly pool: ManagedPool;
  readonly readStage0Snapshot: (
    pool: ManagedPool,
    query: Stage0CacheQuery,
  ) => Promise<Stage0CacheSnapshot>;
  readonly fetchBookableFlights?: (
    window: TwoStageFlightWindow,
  ) => Promise<readonly UpsertFlightArcInput[]>;
  readonly fetchBookableHotels?: (args: {
    readonly citySlug: string;
    readonly checkInDate: string;
    readonly checkOutDate: string;
    readonly adults: number;
    readonly currencyCode: string;
  }) => Promise<readonly UpsertHotelStayInput[]>;
  readonly acquireLeases?: typeof acquireRefreshLeases | undefined;
  readonly releaseLeases?: typeof releaseRefreshLeases | undefined;
  readonly upsertFlights?: typeof upsertBookableFlightsBatch | undefined;
  readonly upsertHotels?: typeof upsertBookableHotelsBatch | undefined;
}

export interface OrchestratedGapRecord {
  readonly entityType: 'flight_arc' | 'hotel_stay';
  readonly key: string;
  readonly gapReason: string;
  readonly detail: string;
}

export interface TwoStageOrchestrationResult {
  readonly stageCounts: {
    readonly requestedWindows: number;
    readonly screenedWindows: number;
    readonly bookableFlightsCount: number;
    readonly modeledFlightsCount: number;
    readonly bookableHotelsCount: number;
    readonly leasesAcquired: number;
  };
  readonly bookableFlights: readonly CachedFlightArcRow[];
  readonly modeledLeads: readonly CachedFlightArcRow[];
  readonly bookableHotels: readonly CachedHotelStayRow[];
  readonly alignedPairs: ReadonlyArray<{
    readonly citySlug: string;
    readonly flight: CachedFlightArcRow;
    readonly hotel: CachedHotelStayRow;
  }>;
  readonly gaps: readonly OrchestratedGapRecord[];
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2027, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

function flightRowToCached(row: UpsertFlightArcInput): CachedFlightArcRow {
  const now = new Date();
  const arrivalLocalTime = row.arrivalLocalTime ?? null;
  return {
    moneyTier: 'bookable',
    originIata: row.originIata,
    destinationIata: row.destinationIata,
    departLocalDate: row.departLocalDate,
    arrivalLocalDate: row.arrivalLocalDate,
    arrivalLocalTime,
    earlyArrivalWarning: isEarlyArrivalTime(arrivalLocalTime),
    returnLocalDate: row.returnLocalDate ?? null,
    passengers: row.passengers ?? 2,
    stopsBucket: row.stopsBucket ?? 'one_stop',
    stops: row.stops ?? null,
    durationMinutes: row.durationMinutes ?? null,
    totalCents: row.totalCents,
    currencyCode: row.currencyCode ?? 'USD',
    carrierCode: row.carrierCode ?? null,
    taxInclusive: true,
    deepLinkUrl: row.deepLinkUrl ?? null,
    source: row.source,
    observedAt: row.observedAt instanceof Date ? row.observedAt : now,
    staleAfterHours: row.staleAfterHours ?? 1,
    expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
  };
}

function hotelRowToCached(row: UpsertHotelStayInput): CachedHotelStayRow {
  const now = new Date();
  const [y1, m1, d1] = row.checkInDate.split('-').map(Number);
  const [y2, m2, d2] = row.checkOutDate.split('-').map(Number);
  const n = Math.max(
    1,
    Math.round(
      (Date.UTC(y2 ?? 2027, (m2 ?? 1) - 1, d2 ?? 1) -
        Date.UTC(y1 ?? 2027, (m1 ?? 1) - 1, d1 ?? 1)) /
        86_400_000,
    ),
  );
  return {
    moneyTier: 'bookable',
    citySlug: row.citySlug,
    checkInDate: row.checkInDate,
    checkOutDate: row.checkOutDate,
    nights: n,
    adults: row.adults ?? 2,
    tierBand: row.tierBand ?? 'mid',
    propertyKey: row.propertyKey,
    propertyName: row.propertyName ?? null,
    totalCents: row.totalCents,
    nightlyCents: row.nightlyCents ?? Math.round(row.totalCents / n),
    currencyCode: row.currencyCode ?? 'USD',
    isPrepaid: Boolean(row.isPrepaid),
    isRefundable: Boolean(row.isRefundable),
    cardProgramTags: [...(row.cardProgramTags ?? [])],
    hasCardProgram: (row.cardProgramTags?.length ?? 0) > 0,
    taxInclusive: true,
    deepLinkUrl: row.deepLinkUrl ?? null,
    source: row.source,
    observedAt: row.observedAt instanceof Date ? row.observedAt : now,
    staleAfterHours: row.staleAfterHours ?? 24,
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  };
}

export async function runTwoStageSolveOrchestration(
  deps: TwoStageOrchestrationDeps,
  request: TwoStageOrchestrationRequest,
): Promise<TwoStageOrchestrationResult> {
  const adults = request.adults ?? 2;
  const currencyCode = request.currencyCode ?? 'USD';
  const refreshPaused = request.refreshPaused ?? isRefreshPausedFromEnv();
  const maxVerifyWindows = Math.min(2, Math.max(1, request.maxVerifyWindows ?? 2));
  const leaseTtlSeconds = request.leaseTtlSeconds ?? 25;
  const holderToken =
    request.holderToken ??
    `orch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const acquireFn = deps.acquireLeases ?? acquireRefreshLeases;
  const releaseFn = deps.releaseLeases ?? releaseRefreshLeases;
  const upsertFlightsFn = deps.upsertFlights ?? upsertBookableFlightsBatch;
  const upsertHotelsFn = deps.upsertHotels ?? upsertBookableHotelsBatch;

  // Stage 0: Single-client batched cache read (Bookable + Modeled + Gaps + Cooldowns)
  const stage0 = await deps.readStage0Snapshot(deps.pool, {
    flightKeys: request.windows.map((w) => ({
      originIata: w.originIata,
      destinationIata: w.destinationIata,
      departLocalDate: w.departLocalDate,
      returnLocalDate: w.returnLocalDate,
      passengers: w.passengers,
      currencyCode: w.currencyCode ?? currencyCode,
    })),
    hotelKeys: request.windows.flatMap((w) => [
      {
        citySlug: w.citySlug,
        checkInDate: w.departLocalDate,
        checkOutDate: w.returnLocalDate,
        adults,
        currencyCode,
        requestedCardPrograms: request.requestedCardPrograms,
      },
      {
        citySlug: w.citySlug,
        checkInDate: addDaysIso(w.departLocalDate, 1),
        checkOutDate: w.returnLocalDate,
        adults,
        currencyCode,
        requestedCardPrograms: request.requestedCardPrograms,
      },
    ]),
    gapKeys: [],
    includeModeled: true,
  });

  // Stage 1: Rank candidate windows using modeled leads (or depart order fallback), prune to K=1..2
  const modeledMinByRoute = new Map<string, number>();
  for (const mf of stage0.modeledFlights) {
    const rk = `${mf.originIata}:${mf.destinationIata}:${mf.departLocalDate}`;
    const prev = modeledMinByRoute.get(rk);
    if (prev === undefined || mf.totalCents < prev) {
      modeledMinByRoute.set(rk, mf.totalCents);
    }
  }
  const screenedWindows = [...request.windows]
    .sort((a, b) => {
      const ca =
        modeledMinByRoute.get(`${a.originIata}:${a.destinationIata}:${a.departLocalDate}`) ??
        Number.MAX_SAFE_INTEGER;
      const cb =
        modeledMinByRoute.get(`${b.originIata}:${b.destinationIata}:${b.departLocalDate}`) ??
        Number.MAX_SAFE_INTEGER;
      return ca - cb;
    })
    .slice(0, maxVerifyWindows);

  const bookableFlights: CachedFlightArcRow[] = [...stage0.bookableFlights];
  const bookableHotels: CachedHotelStayRow[] = [...stage0.bookableHotels];
  const gaps: OrchestratedGapRecord[] = [];
  let totalLeasesAcquired = 0;

  // Stage 2a: Acquire flight leases -> fetch uncached live flights -> upsert -> lock arrivalLocalDate
  const uncachedFlightWindows = screenedWindows.filter(
    (w) =>
      !bookableFlights.some(
        (f) =>
          f.originIata === w.originIata &&
          f.destinationIata === w.destinationIata &&
          f.departLocalDate === w.departLocalDate &&
          (f.returnLocalDate ?? null) === (w.returnLocalDate ?? null),
      ),
  );

  if (uncachedFlightWindows.length > 0) {
    if (refreshPaused || !deps.fetchBookableFlights) {
      for (const w of uncachedFlightWindows) {
        gaps.push({
          entityType: 'flight_arc',
          key: `${w.originIata}:${w.destinationIata}:${w.departLocalDate}`,
          gapReason: refreshPaused ? 'not_researched' : 'portal_gated',
          detail: refreshPaused
            ? 'REFRESH_PAUSED=true — live flight verification deferred.'
            : 'No bookable flight adapter configured.',
        });
      }
    } else {
      const flightLeaseKeys = uncachedFlightWindows.map(
        (w) => `flight:${w.originIata}:${w.destinationIata}:${w.departLocalDate}:${w.returnLocalDate}`,
      );
      const leaseRes = await acquireFn(
        deps.pool,
        flightLeaseKeys,
        holderToken,
        leaseTtlSeconds,
      );
      totalLeasesAcquired += leaseRes.acquiredKeys.length;
      try {
        const acquiredSet = new Set(leaseRes.acquiredKeys);
        const batchWrites: UpsertFlightArcInput[] = [];
        for (const w of uncachedFlightWindows) {
          const lk = `flight:${w.originIata}:${w.destinationIata}:${w.departLocalDate}:${w.returnLocalDate}`;
          if (!acquiredSet.has(lk)) continue;
          const fetched = await deps.fetchBookableFlights(w);
          for (const row of fetched) {
            batchWrites.push(row);
            bookableFlights.push(flightRowToCached(row));
          }
          if (fetched.length === 0) {
            gaps.push({
              entityType: 'flight_arc',
              key: lk,
              gapReason: 'no_bookable_option',
              detail: 'Bookable flight adapter returned 0 offers.',
            });
          }
        }
        if (batchWrites.length > 0) {
          await upsertFlightsFn(deps.pool, batchWrites, { bestEffort: true });
        }
      } finally {
        await releaseFn(deps.pool, leaseRes.acquiredKeys, holderToken).catch(() => 0);
      }
    }
  }

  // Stage 2b: Derive exact hotel check_in_date = flight.arrivalLocalDate -> deduplicate -> verify hotels
  const desiredHotelSlotsMap = new Map<
    string,
    {
      readonly citySlug: string;
      readonly checkInDate: string;
      readonly checkOutDate: string;
    }
  >();

  for (const fl of bookableFlights) {
    if (!fl.returnLocalDate) continue;
    const win = screenedWindows.find(
      (w) =>
        w.originIata === fl.originIata &&
        w.destinationIata === fl.destinationIata &&
        w.departLocalDate === fl.departLocalDate &&
        w.returnLocalDate === fl.returnLocalDate,
    );
    if (!win) continue;
    const slotKey = `${win.citySlug}:${fl.arrivalLocalDate}:${fl.returnLocalDate}`;
    if (!desiredHotelSlotsMap.has(slotKey)) {
      desiredHotelSlotsMap.set(slotKey, {
        citySlug: win.citySlug,
        checkInDate: fl.arrivalLocalDate,
        checkOutDate: fl.returnLocalDate,
      });
    }
  }
  const desiredHotelSlots = Array.from(desiredHotelSlotsMap.values());

  const missingHotelSlots = desiredHotelSlots.filter(
    (slot) =>
      !bookableHotels.some(
        (h) =>
          h.citySlug === slot.citySlug &&
          h.checkInDate === slot.checkInDate &&
          h.checkOutDate === slot.checkOutDate,
      ),
  );

  if (missingHotelSlots.length > 0) {
    if (refreshPaused || !deps.fetchBookableHotels) {
      for (const slot of missingHotelSlots) {
        gaps.push({
          entityType: 'hotel_stay',
          key: `${slot.citySlug}:${slot.checkInDate}:${slot.checkOutDate}`,
          gapReason: refreshPaused ? 'not_researched' : 'portal_gated',
          detail: refreshPaused
            ? 'REFRESH_PAUSED=true — live hotel verification deferred.'
            : 'No bookable hotel adapter configured.',
        });
      }
    } else {
      const hotelLeaseKeys = missingHotelSlots.map(
        (s) => `hotel:${s.citySlug}:${s.checkInDate}:${s.checkOutDate}:${adults}`,
      );
      const leaseRes = await acquireFn(
        deps.pool,
        hotelLeaseKeys,
        holderToken,
        leaseTtlSeconds,
      );
      totalLeasesAcquired += leaseRes.acquiredKeys.length;
      try {
        const acquiredSet = new Set(leaseRes.acquiredKeys);
        const batchWrites: UpsertHotelStayInput[] = [];
        for (const slot of missingHotelSlots) {
          const lk = `hotel:${slot.citySlug}:${slot.checkInDate}:${slot.checkOutDate}:${adults}`;
          if (!acquiredSet.has(lk)) continue;
          const fetched = await deps.fetchBookableHotels({
            citySlug: slot.citySlug,
            checkInDate: slot.checkInDate,
            checkOutDate: slot.checkOutDate,
            adults,
            currencyCode,
          });
          for (const row of fetched) {
            batchWrites.push(row);
            bookableHotels.push(hotelRowToCached(row));
          }
        }
        if (batchWrites.length > 0) {
          await upsertHotelsFn(deps.pool, batchWrites, { bestEffort: true });
        }
      } finally {
        await releaseFn(deps.pool, leaseRes.acquiredKeys, holderToken).catch(() => 0);
      }
    }
  }

  // Stage 2c: Strictly match same-date arrival-coherent (BookableFlight, BookableHotel) pairs only
  const alignedPairs: Array<{
    readonly citySlug: string;
    readonly flight: CachedFlightArcRow;
    readonly hotel: CachedHotelStayRow;
  }> = [];

  for (const fl of bookableFlights) {
    if (!fl.returnLocalDate) continue;
    const win = screenedWindows.find(
      (w) =>
        w.originIata === fl.originIata &&
        w.destinationIata === fl.destinationIata &&
        w.departLocalDate === fl.departLocalDate &&
        w.returnLocalDate === fl.returnLocalDate,
    );
    if (!win) continue;
    const matchingHotel = bookableHotels.find(
      (h) =>
        h.citySlug === win.citySlug &&
        h.checkInDate === fl.arrivalLocalDate &&
        h.checkOutDate === fl.returnLocalDate,
    );
    if (matchingHotel) {
      alignedPairs.push({ citySlug: win.citySlug, flight: fl, hotel: matchingHotel });
    }
  }

  return {
    stageCounts: {
      requestedWindows: request.windows.length,
      screenedWindows: screenedWindows.length,
      bookableFlightsCount: bookableFlights.length,
      modeledFlightsCount: stage0.modeledFlights.length,
      bookableHotelsCount: bookableHotels.length,
      leasesAcquired: totalLeasesAcquired,
    },
    bookableFlights,
    modeledLeads: stage0.modeledFlights,
    bookableHotels,
    alignedPairs,
    gaps,
  };
}
