#!/usr/bin/env node
/**
 * 6-hourly tiered cache pruning, ANALYZE, Neon 0.5 GB storage guard, and optional weekly BRIN REINDEX.
 * Usage:
 *   node scripts/db/prune_expired_cache.mjs [--reindex-brin]
 * Connects via DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL using createMigrationPool().
 */
import { closePool, createMigrationPool } from '@tripbuilder/db';

const CHUNK_SIZE = 5_000;
const RETENTION_GRACE_SQL = "INTERVAL '48 hours'";
const WARN_DB_SIZE_MB = 350;
const BYTES_PER_MB = 1024 * 1024;

const EXPIRABLE_TABLES = [
  'flight_arc_cache',
  'hotel_stay_cache',
  'excursion_price_cache',
  'price_gap_cache',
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

async function pruneTableInChunks(pool, tableName) {
  let totalDeleted = 0;
  let chunks = 0;
  const sql = `
    WITH target AS (
      SELECT ctid
      FROM ${tableName}
      WHERE expires_at < NOW() - ${RETENTION_GRACE_SQL}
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
    if (deleted > 0) {
      chunks += 1;
    }
    if (deleted < CHUNK_SIZE) {
      break;
    }
  }
  return { tableName, totalDeleted, chunks };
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
      const result = await pruneTableInChunks(pool, table);
      pruneSummary.push(result);
    }

    for (const table of ALL_TIERED_CACHE_TABLES) {
      await pool.query(`ANALYZE ${table}`);
    }

    const reindexed = [];
    if (reindexBrin) {
      for (const indexName of BRIN_INDEXES) {
        await pool.query(`REINDEX INDEX CONCURRENTLY ${indexName}`);
        reindexed.push(indexName);
      }
    }

    const sizeRes = await pool.query(
      'SELECT pg_database_size(current_database())::bigint AS size_bytes',
    );
    const sizeBytes = Number(sizeRes.rows[0]?.size_bytes ?? 0);
    const sizeMb = Number((sizeBytes / BYTES_PER_MB).toFixed(2));
    const storageWarning = sizeMb > WARN_DB_SIZE_MB;

    console.log(
      JSON.stringify({
        ok: true,
        retentionGrace: '48 hours',
        chunkSize: CHUNK_SIZE,
        pruned: pruneSummary,
        analyzedTables: ALL_TIERED_CACHE_TABLES,
        reindexedBrin: reindexed,
        databaseSizeBytes: sizeBytes,
        databaseSizeMb: sizeMb,
        storageWarningThresholdMb: WARN_DB_SIZE_MB,
        storageWarning,
      }),
    );

    if (storageWarning) {
      console.warn(
        `WARNING: pg_database_size (${sizeMb} MB) exceeds ${WARN_DB_SIZE_MB} MB threshold (Neon Free Tier cap is 512 MB).`,
      );
    }

    return { pruneSummary, reindexed, sizeBytes, sizeMb, storageWarning };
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
