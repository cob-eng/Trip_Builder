import { toDate, toNullableDate, type QueryExecutor, type QueryResultRow } from '../pool.js';
import type {
  FinishRefreshRunInput,
  ProviderRefreshRunRow,
  RefreshRunStatus,
  StartRefreshRunInput,
} from '../types.js';

export interface ActiveProviderCooldown {
  readonly runId: string;
  readonly provider: string;
  readonly cooldownUntil: Date;
  readonly http429Count: number;
}

interface RawRefreshRunRow extends QueryResultRow {
  id: string;
  epoch_id: string;
  lane_id: number;
  provider: string;
  batch_index: number;
  status: RefreshRunStatus;
  rows_written: number;
  gaps_recorded: number;
  http_429_count: number;
  cooldown_until: Date | string | null;
  started_at: Date | string;
  finished_at: Date | string | null;
  notes: string | null;
}

function mapRefreshRunRow(row: RawRefreshRunRow): ProviderRefreshRunRow {
  return {
    id: row.id,
    epochId: row.epoch_id,
    laneId: Number(row.lane_id),
    provider: row.provider,
    batchIndex: Number(row.batch_index),
    status: row.status,
    rowsWritten: Number(row.rows_written),
    gapsRecorded: Number(row.gaps_recorded),
    http429Count: Number(row.http_429_count),
    cooldownUntil: toNullableDate(row.cooldown_until),
    startedAt: toDate(row.started_at),
    finishedAt: toNullableDate(row.finished_at),
    notes: row.notes,
  };
}

const REFRESH_RUN_SELECT_COLUMNS = `
  id,
  epoch_id,
  lane_id,
  provider,
  batch_index,
  status,
  rows_written,
  gaps_recorded,
  http_429_count,
  cooldown_until,
  started_at,
  finished_at,
  notes
`;

export class RefreshRepository {
  readonly #db: QueryExecutor;

  constructor(db: QueryExecutor) {
    this.#db = db;
  }

  async startRun(input: StartRefreshRunInput): Promise<ProviderRefreshRunRow> {
    const result = await this.#db.query<RawRefreshRunRow>(
      `INSERT INTO provider_refresh_runs (
         epoch_id,
         lane_id,
         provider,
         batch_index,
         status,
         notes
       ) VALUES (
         $1, $2, $3, $4, $5, $6
       )
       RETURNING ${REFRESH_RUN_SELECT_COLUMNS}`,
      [
        input.epochId,
        input.laneId,
        input.provider,
        input.batchIndex,
        input.status ?? 'running',
        input.notes ?? null,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error(`Failed to start provider_refresh_run for provider=${input.provider}`);
    }
    return mapRefreshRunRow(row);
  }

  async finishRun(input: FinishRefreshRunInput): Promise<ProviderRefreshRunRow> {
    const finishedAt = (input.finishedAt ?? new Date()).toISOString();
    const result = await this.#db.query<RawRefreshRunRow>(
      `UPDATE provider_refresh_runs
       SET
         status         = $2,
         rows_written   = $3,
         gaps_recorded  = $4,
         http_429_count = $5,
         cooldown_until = $6,
         finished_at    = $7,
         notes          = COALESCE($8, notes)
       WHERE id = $1
       RETURNING ${REFRESH_RUN_SELECT_COLUMNS}`,
      [
        input.id,
        input.status,
        input.rowsWritten,
        input.gapsRecorded,
        input.http429Count,
        input.cooldownUntil ? input.cooldownUntil.toISOString() : null,
        finishedAt,
        input.notes ?? null,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error(`provider_refresh_run not found for id=${input.id}`);
    }
    return mapRefreshRunRow(row);
  }

  async getActiveCooldown(
    provider: string,
    now: Date = new Date(),
  ): Promise<ActiveProviderCooldown | null> {
    const result = await this.#db.query<RawRefreshRunRow>(
      `SELECT ${REFRESH_RUN_SELECT_COLUMNS}
       FROM provider_refresh_runs
       WHERE provider = $1
         AND cooldown_until IS NOT NULL
         AND cooldown_until > $2
       ORDER BY cooldown_until DESC
       LIMIT 1`,
      [provider, now.toISOString()],
    );

    const row = result.rows[0];
    if (!row || row.cooldown_until === null) {
      return null;
    }

    return {
      runId: row.id,
      provider: row.provider,
      cooldownUntil: toDate(row.cooldown_until),
      http429Count: Number(row.http_429_count),
    };
  }

  async listRecentRuns(provider?: string, limit = 50): Promise<ProviderRefreshRunRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    if (provider !== undefined) {
      const result = await this.#db.query<RawRefreshRunRow>(
        `SELECT ${REFRESH_RUN_SELECT_COLUMNS}
         FROM provider_refresh_runs
         WHERE provider = $1
         ORDER BY started_at DESC
         LIMIT $2`,
        [provider, safeLimit],
      );
      return result.rows.map(mapRefreshRunRow);
    }

    const result = await this.#db.query<RawRefreshRunRow>(
      `SELECT ${REFRESH_RUN_SELECT_COLUMNS}
       FROM provider_refresh_runs
       ORDER BY started_at DESC
       LIMIT $1`,
      [safeLimit],
    );
    return result.rows.map(mapRefreshRunRow);
  }
}
