import type {
  FinishRefreshRunInput,
  GapReason,
  ProviderRefreshRunRow,
  StartRefreshRunInput,
} from '@tripbuilder/db';
import type {
  CoverageReport,
  FetchRequest,
  LaneExecutionReport,
  ProviderAdapter,
} from './adapter.js';
import {
  CacheFirstExecutor,
  isRefreshPausedFromEnv,
  type CacheFirstOutcome,
} from './cache-first.js';
import type { ProviderCooldownTracker } from './cooldown.js';

export const MAX_SCHEDULER_LANES = 4;
export const GENERAL_LANE_COUNT = 3;
export const FLIGHT_TOPUP_LANE_ID = 4;

/**
 * Optional run logger compatible with RefreshRepository from @tripbuilder/db.
 */
export interface RefreshRunLogger {
  startRun(input: StartRefreshRunInput): Promise<ProviderRefreshRunRow>;
  finishRun(input: FinishRefreshRunInput): Promise<ProviderRefreshRunRow>;
}

export interface ScheduledTask {
  readonly request: FetchRequest;
  /** Route task explicitly to Lane 4 (flight-only top-up). Ignored for non-flight components. */
  readonly priorityLane?: 'general' | 'flight_topup' | undefined;
}

export interface LaneSchedulerOptions {
  readonly executor: CacheFirstExecutor;
  readonly cooldowns: ProviderCooldownTracker;
  readonly adapters: readonly ProviderAdapter[];
  readonly batchSize?: number | undefined;
  /** Clamped strictly to [1, 4] (3 general + 1 flight-only top-up). */
  readonly maxConcurrentLanes?: number | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly runLogger?: RefreshRunLogger | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

export interface RunEpochOptions {
  readonly epochId: string;
  readonly signal?: AbortSignal | undefined;
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function resolveLaneLimit(explicit?: number): number {
  if (explicit !== undefined && Number.isFinite(explicit)) {
    return Math.max(1, Math.min(MAX_SCHEDULER_LANES, Math.trunc(explicit)));
  }
  const envVal = process.env['MAX_CONCURRENT_LANES'];
  if (envVal !== undefined) {
    const parsed = Number.parseInt(envVal, 10);
    if (Number.isFinite(parsed)) {
      return Math.max(1, Math.min(MAX_SCHEDULER_LANES, parsed));
    }
  }
  return MAX_SCHEDULER_LANES;
}

/**
 * Bounded 4-lane extraction scheduler:
 *   - Lanes 1..3: General multi-component lanes (hotels, flights, hops, excursions, ground)
 *   - Lane 4:     Dedicated flight-only top-up lane
 *
 * Enforces bounded batch sizing, respects REFRESH_PAUSED by default (fail-closed),
 * delegates every task through CacheFirstExecutor, and emits a structured CoverageReport.
 */
export class BoundedLaneScheduler {
  readonly #executor: CacheFirstExecutor;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #adapters: readonly ProviderAdapter[];
  readonly #batchSize: number;
  readonly #maxLanes: number;
  readonly #isRefreshPaused: () => boolean;
  readonly #runLogger: RefreshRunLogger | undefined;
  readonly #nowFn: () => Date;

  constructor(options: LaneSchedulerOptions) {
    this.#executor = options.executor;
    this.#cooldowns = options.cooldowns;
    this.#adapters = [...options.adapters];
    this.#batchSize = Math.max(1, Math.min(100, Math.trunc(options.batchSize ?? 10)));
    this.#maxLanes = resolveLaneLimit(options.maxConcurrentLanes);
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#runLogger = options.runLogger;
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  async runEpoch(
    tasks: readonly ScheduledTask[],
    options: RunEpochOptions,
  ): Promise<CoverageReport> {
    const startedAt = this.#nowFn();
    const pausedByEnv = this.#isRefreshPaused();

    // Partition tasks: Lane 4 accepts strictly flight-only top-up work.
    const generalQueue: FetchRequest[] = [];
    const flightTopupQueue: FetchRequest[] = [];

    for (const task of tasks) {
      if (task.priorityLane === 'flight_topup' && task.request.component === 'flight') {
        flightTopupQueue.push(task.request);
      } else {
        generalQueue.push(task.request);
      }
    }

    // Determine active general lanes (up to 3) and flight-only top-up lane (lane 4 when maxLanes >= 4,
    // or fallback into general queue if caller constrained maxLanes < 4).
    const enableFlightTopupLane = this.#maxLanes >= MAX_SCHEDULER_LANES;
    const activeGeneralLaneCount = enableFlightTopupLane
      ? GENERAL_LANE_COUNT
      : Math.min(GENERAL_LANE_COUNT, this.#maxLanes);

    if (!enableFlightTopupLane && flightTopupQueue.length > 0) {
      generalQueue.push(...flightTopupQueue);
      flightTopupQueue.length = 0;
    }

    // Distribute generalQueue round-robin across active general lanes (1..activeGeneralLaneCount).
    const generalLaneBuckets: FetchRequest[][] = Array.from(
      { length: activeGeneralLaneCount },
      () => [],
    );
    for (let i = 0; i < generalQueue.length; i += 1) {
      const req = generalQueue[i];
      const bucket = generalLaneBuckets[i % activeGeneralLaneCount];
      if (req && bucket) {
        bucket.push(req);
      }
    }

    const gapBreakdown: Partial<Record<GapReason, number>> = {};

    const lanePromises: Promise<LaneExecutionReport>[] = generalLaneBuckets.map((bucket, idx) =>
      this.#runLane({
        epochId: options.epochId,
        laneId: idx + 1,
        laneType: 'general',
        requests: bucket,
        pausedByEnv,
        gapBreakdown,
        signal: options.signal,
      }),
    );

    if (enableFlightTopupLane) {
      lanePromises.push(
        this.#runLane({
          epochId: options.epochId,
          laneId: FLIGHT_TOPUP_LANE_ID,
          laneType: 'flight_topup',
          requests: flightTopupQueue,
          pausedByEnv,
          gapBreakdown,
          signal: options.signal,
        }),
      );
    }

    const laneReports = await Promise.all(lanePromises);
    const finishedAt = this.#nowFn();

    let cacheHits = 0;
    let liveRefreshed = 0;
    let preservedStale = 0;
    let gapsRecorded = 0;
    let rateLimitedEvents = 0;

    for (const report of laneReports) {
      cacheHits += report.cacheHits;
      liveRefreshed += report.liveRefreshed;
      preservedStale += report.preservedStale;
      gapsRecorded += report.gapsRecorded;
      rateLimitedEvents += report.http429Count;
    }

    return {
      epochId: options.epochId,
      startedAt,
      finishedAt,
      pausedByEnv,
      totalTasks: tasks.length,
      cacheHits,
      liveRefreshed,
      preservedStale,
      gapsRecorded,
      rateLimitedEvents,
      laneReports,
      providerStates: this.#cooldowns.snapshotAll(),
      gapBreakdown,
    };
  }

  async #runLane(params: {
    readonly epochId: string;
    readonly laneId: number;
    readonly laneType: 'general' | 'flight_topup';
    readonly requests: readonly FetchRequest[];
    readonly pausedByEnv: boolean;
    readonly gapBreakdown: Partial<Record<GapReason, number>>;
    readonly signal?: AbortSignal | undefined;
  }): Promise<LaneExecutionReport> {
    const batches = chunkArray(params.requests, this.#batchSize);

    let tasksProcessed = 0;
    let cacheHits = 0;
    let liveRefreshed = 0;
    let preservedStale = 0;
    let gapsRecorded = 0;
    let http429Count = 0;

    for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
      const batch = batches[batchIndex];
      if (!batch || batch.length === 0) {
        continue;
      }

      const laneAdapters =
        params.laneType === 'flight_topup'
          ? this.#adapters.filter((a) => a.supportedComponents.includes('flight'))
          : this.#adapters;

      const primaryProvider = laneAdapters[0]?.providerId ?? 'scheduler';
      let runRow: ProviderRefreshRunRow | null = null;

      if (this.#runLogger) {
        runRow = await this.#runLogger.startRun({
          epochId: params.epochId,
          laneId: params.laneId,
          provider: primaryProvider,
          batchIndex,
          status: params.pausedByEnv ? 'paused' : 'running',
          notes:
            params.laneType === 'flight_topup'
              ? 'Flight-only top-up lane batch'
              : 'General lane batch',
        });
      }

      let batchRowsWritten = 0;
      let batchGaps = 0;
      let batch429s = 0;

      for (const req of batch) {
        // Hard lane-4 safety assertion: flight_topup lane NEVER executes non-flight requests.
        if (params.laneType === 'flight_topup' && req.component !== 'flight') {
          continue;
        }

        const outcome: CacheFirstOutcome = await this.#executor.execute(req, laneAdapters, {
          refreshRunId: runRow?.id ?? null,
          signal: params.signal,
        });

        tasksProcessed += 1;
        http429Count += outcome.http429Count;
        batch429s += outcome.http429Count;

        switch (outcome.action) {
          case 'cache_hit':
            cacheHits += 1;
            break;
          case 'live_refreshed':
            liveRefreshed += 1;
            batchRowsWritten += 1;
            break;
          case 'preserved_paused':
          case 'preserved_stale':
            preservedStale += 1;
            break;
          case 'gap_recorded': {
            gapsRecorded += 1;
            batchGaps += 1;
            const reason = outcome.observation.gapReason;
            if (reason) {
              params.gapBreakdown[reason] = (params.gapBreakdown[reason] ?? 0) + 1;
            }
            break;
          }
        }
      }

      if (this.#runLogger && runRow) {
        const activeCooldown = this.#cooldowns.getCooldownUntil(primaryProvider);
        const finalStatus = params.pausedByEnv
          ? 'paused'
          : batch429s > 0 && batchRowsWritten === 0
            ? 'cooldown'
            : batchGaps > 0 && batchRowsWritten > 0
              ? 'partial'
              : 'completed';

        await this.#runLogger.finishRun({
          id: runRow.id,
          status: finalStatus,
          rowsWritten: batchRowsWritten,
          gapsRecorded: batchGaps,
          http429Count: batch429s,
          cooldownUntil: activeCooldown,
          finishedAt: this.#nowFn(),
        });
      }
    }

    return {
      laneId: params.laneId,
      laneType: params.laneType,
      batchesExecuted: batches.length,
      tasksProcessed,
      cacheHits,
      liveRefreshed,
      preservedStale,
      gapsRecorded,
      http429Count,
    };
  }
}
