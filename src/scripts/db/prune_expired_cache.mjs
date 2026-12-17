#!/usr/bin/env node
/**
 * 6-hourly tiered cache pruning, orphaned lease cleanup, ANALYZE / BRIN maintenance,
 * and Neon Free quota guardian (70% warn, 85% critical / modeled-row shedding).
 *
 * Usage:
 *   node scripts/db/prune_expired_cache.mjs [--reindex-brin]
 */
import { closePool, createMigrationPool } from '@tripbuilder/db';
import { evaluateNeonQuotaThresholds } from '@tripbuilder/workers';

export { evaluateNeonQuotaThresholds };

const CHUNK_SIZE = 5_000;
const RETENTION_GRACE_SQL = "INTERVAL '48 hours'";
const LEASE_ORPHAN_GRACE_SQL = "INTERVAL '1 hour'";
const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1024 * 1024 * 1024;

const EXPIRABLE_TABLES = [
  'flight_arc_cache',
  'hotel_stay_cache',
  'excursion_price_cache',
  'price_gap_cache',
];

const MODELED_EXPIRABLE_TABLES = [
  'flight_arc_cache',
  'hotel_stay_cache',
  'excursion_price_cache',
];

const ALL_TIERED_CACHE_TABLES = [
  'flight_arc_cache',
  'hotel_stay_cache',
  'excursion_price_cache',
  'price_gap_cache',
  'provider_cooldown_state',
];

const BRIN_INDEXES = [
  'idx_flight_arc_expires_brin',
  'idx_hotel_stay_expires_brin',
  'idx_excursion_expires_brin',
  'idx_price_gap_expires_brin',
];

async function pruneTableInChunks(pool, tableName, extraWhereSql = `expires_at < NOW() - ${RETENTION_GRACE_SQL}`) {
  let totalDeleted = 0;
  let chunks = 0;
  const sql = `
    WITH target AS (
      SELECT ctid
      FROM ${tableName}
      WHERE ${extraWhereSql}
      LIMIT $1
    ),
    deleted AS (
      DELETE FROM ${tableName} t
      USING target
      WHERE t.ctid = target.ctid
      RETURNING 1
    )
    SELECT COUNT(*)::int AS deleted_count FROM deleted`;

  while (true) {
    const res = await pool.query(sql, [CHUNK_SIZE]);
    const deleted = Number(res.rows[0]?.deleted_count ?? 0);
    totalDeleted += deleted;
    if (deleted > 0) chunks += 1;
    if (deleted < CHUNK_SIZE) break;
  }
  return { tableName, totalDeleted, chunks };
}

async function pollNeonConsumptionApi() {
  const apiKey = process.env['NEON_API_KEY']?.trim();
  const projectId = process.env['NEON_PROJECT_ID']?.trim();
  if (!apiKey || !projectId) {
    return null;
  }
  try {
    const url = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const p = data?.project ?? {};
    const computeCuHours = Number(((Number(p.compute_time_seconds ?? 0)) / 3600).toFixed(2));
    const egressGb = Number(((Number(p.data_transfer_bytes ?? 0)) / BYTES_PER_GB).toFixed(3));
    const storageMb = Number(((Number(p.synthetic_storage_size ?? 0)) / BYTES_PER_MB).toFixed(2));
    return { computeCuHours, egressGb, storageMb };
  } catch {
    return null;
  }
}

export async function runPrune(options = {}) {
  const reindexBrin = Boolean(options.reindexBrin);
  const pool = createMigrationPool({
    applicationName: 'tripbuilder-prune-cache',
    queryTimeoutMs: 60_000,
  });

  try {
    const pruneSummary = [];
    for (const table of EXPIRABLE_TABLES) {
      pruneSummary.push(await pruneTableInChunks(pool, table));
    }

    // Clean orphaned refresh_inflight_lease rows (>1 hour past expiry) if Migration 004 is applied
    let prunedOrphanLeases = 0;
    const leaseReg = await pool.query(`SELECT to_regclass('public.refresh_inflight_lease')::text AS rel`);
    if (leaseReg.rows[0]?.rel) {
      const leaseRes = await pool.query(
        `WITH deleted AS (
           DELETE FROM refresh_inflight_lease
           WHERE expires_at < NOW() - ${LEASE_ORPHAN_GRACE_SQL}
           RETURNING 1
         )
         SELECT COUNT(*)::int AS cnt FROM deleted`,
      );
      prunedOrphanLeases = Number(leaseRes.rows[0]?.cnt ?? 0);
    }

    // Prefer SECURITY DEFINER maintain_tiered_price_cache when available, else fallback to per-table ANALYZE
    let maintainedViaFn = false;
    const fnReg = await pool.query(
      `SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'maintain_tiered_price_cache' LIMIT 1`,
    );
    const reindexed = [];
    if (fnReg.rows.length > 0) {
      const mRes = await pool.query('SELECT * FROM public.maintain_tiered_price_cache($1)', [reindexBrin]);
      maintainedViaFn = true;
      for (const r of mRes.rows) {
        if (r.action === 'brin_refresh') reindexed.push(String(r.table_name));
      }
    } else {
      for (const table of ALL_TIERED_CACHE_TABLES) {
        await pool.query(`ANALYZE ${table}`);
      }
      if (reindexBrin) {
        for (const indexName of BRIN_INDEXES) {
          await pool.query(`REINDEX INDEX CONCURRENTLY ${indexName}`);
          reindexed.push(indexName);
        }
      }
    }

    const sizeRes = await pool.query(
      'SELECT pg_database_size(current_database())::bigint AS size_bytes',
    );
    const sizeBytes = Number(sizeRes.rows[0]?.size_bytes ?? 0);
    const dbSizeMb = Number((sizeBytes / BYTES_PER_MB).toFixed(2));
    const neonMetrics = await pollNeonConsumptionApi();
    const effectiveStorageMb = Math.max(dbSizeMb, neonMetrics?.storageMb ?? 0);
    const quota = evaluateNeonQuotaThresholds({
      storageMb: effectiveStorageMb,
      computeCuHours: neonMetrics?.computeCuHours ?? 0,
      egressGb: neonMetrics?.egressGb ?? 0,
    });

    const shedModeled = [];
    if (quota.shouldShedModeledRows) {
      for (const tbl of MODELED_EXPIRABLE_TABLES) {
        shedModeled.push(
          await pruneTableInChunks(
            pool,
            tbl,
            "money_tier = 'modeled' AND observed_at < NOW() - INTERVAL '1 hour'",
          ),
        );
      }
    }

    console.log(
      JSON.stringify({
        ok: true,
        retentionGrace: '48 hours',
        chunkSize: CHUNK_SIZE,
        pruned: pruneSummary,
        prunedOrphanLeases,
        maintainedViaFn,
        reindexedBrin: reindexed,
        databaseSizeBytes: sizeBytes,
        databaseSizeMb: dbSizeMb,
        neonMetrics,
        quota,
        shedModeled,
      }),
    );

    for (const w of quota.warnings) {
      console.warn(`WARNING [neon-quota]: ${w}`);
    }
    for (const c of quota.criticals) {
      console.error(`CRITICAL [neon-quota]: ${c}`);
    }

    return {
      pruneSummary,
      prunedOrphanLeases,
      maintainedViaFn,
      reindexed,
      sizeBytes,
      sizeMb: dbSizeMb,
      storageWarning: quota.storageWarning,
      quota,
      shedModeled,
    };
  } finally {
    await pool.close();
    await closePool();
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '');

if (isMain) {
  const reindexBrin = process.argv.includes('--reindex-brin');
  runPrune({ reindexBrin }).catch((err) => {
    console.error('prune_expired_cache failed:', err);
    process.exitCode = 1;
  });
}
