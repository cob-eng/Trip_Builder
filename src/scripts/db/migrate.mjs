#!/usr/bin/env node
/**
 * Idempotent PostgreSQL migration runner for local dev and Vercel builds.
 *
 * - Prefers DATABASE_URL_UNPOOLED (Neon direct endpoint), falling back to DATABASE_URL.
 * - Exits 0 cleanly (no-op) when neither env var is configured so offline builds succeed.
 * - Uses a PostgreSQL session advisory lock to serialize concurrent Vercel builds.
 * - Never logs connection strings, credentials, or hostnames.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMigrationPool } from '../../packages/db/dist/pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const MIGRATIONS_DIR = resolve(__dirname, '../../packages/db/migrations');
const ADVISORY_LOCK_KEY = 88421003;

function listMigrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d{3}_.+\.sql$/.test(name))
    .filter((name) => !name.endsWith('.down.sql') && !name.endsWith('.template.sql'))
    .sort();
}

async function main() {
  const conn =
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['DATABASE_URL']?.trim();

  if (!conn) {
    console.log('[db:migrate] Skipping: DATABASE_URL_UNPOOLED / DATABASE_URL not set.');
    return;
  }

  const files = listMigrationFiles();
  if (files.length === 0) {
    console.log('[db:migrate] No migration files found.');
    return;
  }

  const pool = createMigrationPool({
    connectionString: conn,
    max: 1,
    connectionTimeoutMillis: 10_000,
    queryTimeoutMs: 60_000,
    applicationName: 'tripbuilder-db-migrate',
  });

  try {
    await pool.withClient(async (client) => {
      await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);

        const existing = await client.query('SELECT version FROM schema_migrations');
        const applied = new Set(existing.rows.map((r) => String(r['version'])));

        let newlyApplied = 0;
        for (const file of files) {
          if (applied.has(file)) {
            continue;
          }
          const sql = readFileSync(resolve(MIGRATIONS_DIR, file), 'utf8');
          await client.query(sql);
          await client.query(
            'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
            [file],
          );
          console.log(`[db:migrate] applied ${file}`);
          newlyApplied += 1;
        }

        const counts = await client.query(
          `SELECT count(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
        );
        const tableCount = Number(counts.rows[0]?.['cnt'] ?? 0);
        console.log(
          `[db:migrate] ready (${newlyApplied} newly applied, ${files.length} total tracked, ${tableCount} public base tables).`,
        );
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
      }
    });
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'unknown';
  const msg = err instanceof Error ? err.message : 'Migration failed';
  // Redact any accidental URI credentials if a driver error echoes them.
  const safeMsg = msg.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]');
  console.error(`[db:migrate] ERROR (code=${code}): ${safeMsg}`);
  process.exit(1);
});
