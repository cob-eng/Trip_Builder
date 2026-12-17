#!/usr/bin/env node
/**
 * Offline Resumable US Tier 1 City Grounding Enrichment (Phase 4).
 *
 * - Reads unenriched rows from `destinations` (`WHERE enriched_at IS NULL LIMIT 25`).
 * - Strictly fail-closed when `REFRESH_PAUSED !== 'false'` unless `--dry-run` is passed.
 * - Enforces `LlmBudgetGuard` (4,500/mo free Search & Maps grounding cap + $8.50 soft ceiling).
 * - NEVER writes to `flight_arc_cache` or `hotel_stay_cache` (zero LLM bookable prices).
 */
import { closePool, createMigrationPool } from '../../packages/db/dist/index.js';
import {
  getSharedLlmBudgetGuard,
  isRefreshPausedFromEnv,
  resolveGeminiTaskRoute,
} from '../../packages/workers/dist/index.js';

export async function runEnrichUsCitiesGrounding(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const limit = Math.min(50, Math.max(1, Number(options.limit ?? 25)));

  if (!dryRun && isRefreshPausedFromEnv()) {
    console.log(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: 'REFRESH_PAUSED=true (fail-closed). Pass --dry-run to preview queue.',
      }),
    );
    return { skipped: true, processed: 0 };
  }

  const conn =
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['DATABASE_URL']?.trim();
  if (!conn) {
    console.log(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: 'DATABASE_URL_UNPOOLED / DATABASE_URL not configured.',
      }),
    );
    return { skipped: true, processed: 0 };
  }

  const mapsRoute = resolveGeminiTaskRoute('us_city_grounding_maps');
  const searchRoute = resolveGeminiTaskRoute('us_city_grounding_search');
  const budgetGuard = getSharedLlmBudgetGuard();

  const pool = createMigrationPool({
    connectionString: conn,
    max: 1,
    queryTimeoutMs: 30_000,
    applicationName: 'tripbuilder-enrich-us-grounding',
  });

  try {
    const res = await pool.query(
      `SELECT city_slug, display_name, admin1_code, region_cluster, context
       FROM destinations
       WHERE country_code = 'US' AND enriched_at IS NULL
       ORDER BY catalog_tier ASC, city_slug ASC
       LIMIT $1`,
      [limit],
    );

    const planned = [];
    for (const row of res.rows) {
      const mapsDecision = budgetGuard.canExecute(
        mapsRoute.budgetTask,
        0.15,
        mapsRoute.grounding,
      );
      if (!mapsDecision.allowed) {
        break;
      }
      budgetGuard.recordUsage({
        task: mapsRoute.budgetTask,
        estimatedCents: 0.15,
        grounding: mapsRoute.grounding,
      });

      const searchDecision = budgetGuard.canExecute(
        searchRoute.budgetTask,
        0.15,
        searchRoute.grounding,
      );
      if (!searchDecision.allowed) {
        break;
      }
      budgetGuard.recordUsage({
        task: searchRoute.budgetTask,
        estimatedCents: 0.15,
        grounding: searchRoute.grounding,
      });

      planned.push({
        citySlug: row.city_slug,
        displayName: row.display_name,
        admin1: row.admin1_code,
        context: row.context,
        mapsModel: mapsRoute.model,
        searchModel: searchRoute.model,
      });
    }

    const apiKey = process.env['GEMINI_API_KEY']?.trim();
    if (!dryRun && !apiKey) {
      console.log(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: 'GEMINI_API_KEY not configured (requires Tier 1 Phase 0 key).',
          queuedCount: planned.length,
        }),
      );
      return { skipped: true, processed: 0, queuedCount: planned.length };
    }

    console.log(
      JSON.stringify({
        ok: true,
        dryRun,
        queuedCount: planned.length,
        budgetSnapshot: budgetGuard.getSnapshot(),
        sampleCities: planned.slice(0, 5),
      }),
    );
    return { skipped: false, dryRun, queuedCount: planned.length };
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
  const dryRun = process.argv.includes('--dry-run');
  runEnrichUsCitiesGrounding({ dryRun }).catch((err) => {
    console.error('[enrich_us_cities_grounding] FAILED:', err);
    process.exit(1);
  });
}
