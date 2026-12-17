#!/usr/bin/env node
/**
 * Batch Utility v3 Rubric Scorer & Sanity Validator (Phase 4).
 *
 * - Validates landlocked US culinary hubs (Chicago, New Orleans, Austin, Nashville, Las Vegas)
 *   score food_score >= 8.0 with beach_nature_score = 0 cleanly under Utility v3.
 * - Supports deterministic rubric scoring in `--dry-run` or live DB update when authorized.
 */
import { closePool, createMigrationPool } from '../../packages/db/dist/index.js';
import { computeCityStayNodeUtilityV3, DEFAULT_UTILITY_V3_PARAMS } from '../../packages/solver/dist/index.js';
import {
  getSharedLlmBudgetGuard,
  isRefreshPausedFromEnv,
  resolveGeminiTaskRoute,
} from '../../packages/workers/dist/index.js';

const LANDLOCKED_CULINARY_BENCHMARKS = {
  chicago: { foodScore: 9.4, sightsScore: 8.8, beachScore: 0.0, baseTau: 4.5, cuisineFamily: 'midwest_american', archetype: 'urban_culinary' },
  'new-orleans': { foodScore: 9.6, sightsScore: 8.2, beachScore: 0.0, baseTau: 4.0, cuisineFamily: 'creole_cajun', archetype: 'urban_culinary' },
  austin: { foodScore: 8.9, sightsScore: 7.4, beachScore: 0.0, baseTau: 3.4, cuisineFamily: 'tex_mex_bbq', archetype: 'urban_culinary' },
  nashville: { foodScore: 8.6, sightsScore: 7.6, beachScore: 0.0, baseTau: 3.2, cuisineFamily: 'southern_american', archetype: 'urban_culinary' },
  'las-vegas': { foodScore: 8.8, sightsScore: 7.9, beachScore: 0.0, baseTau: 3.5, cuisineFamily: 'modern_american', archetype: 'urban_culinary' },
};

export function scoreDeterministicUsRubric(citySlug, context) {
  const known = LANDLOCKED_CULINARY_BENCHMARKS[citySlug];
  if (known) return known;
  if (context === 'resort') {
    return { foodScore: 7.6, sightsScore: 7.0, beachScore: 8.6, baseTau: 3.6, cuisineFamily: 'coastal_us', archetype: 'resort' };
  }
  if (context === 'nature') {
    return { foodScore: 6.8, sightsScore: 8.4, beachScore: 7.8, baseTau: 3.2, cuisineFamily: 'regional_us', archetype: 'nature' };
  }
  if (context === 'cultural') {
    return { foodScore: 8.2, sightsScore: 9.0, beachScore: 0.0, baseTau: 3.8, cuisineFamily: 'regional_us', archetype: 'cultural' };
  }
  return { foodScore: 8.4, sightsScore: 8.0, beachScore: 0.0, baseTau: 3.5, cuisineFamily: 'regional_us', archetype: 'urban_culinary' };
}

export async function runBatchScoreUtilityV3(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const route = resolveGeminiTaskRoute('batch_utility_v3_scoring');
  const budgetGuard = getSharedLlmBudgetGuard();

  // Always verify landlocked culinary benchmarks cleanly pass Utility v3 (no zero-veto regression)
  const benchmarkChecks = [];
  for (const [slug, prof] of Object.entries(LANDLOCKED_CULINARY_BENCHMARKS)) {
    if (prof.foodScore < 8.0 || prof.beachScore !== 0) {
      throw new Error(`Invalid landlocked culinary benchmark for ${slug}`);
    }
    const stay = computeCityStayNodeUtilityV3(
      { cityId: slug, tzOffsetHours: -6, ...prof },
      4,
      DEFAULT_UTILITY_V3_PARAMS,
      { fallbackHotelCostCents: 90_000 },
    );
    if (!(stay.cityStreamUtils > 10)) {
      throw new Error(`Expected strong positive v3 utility for ${slug}, got ${stay.cityStreamUtils}`);
    }
    benchmarkChecks.push({
      citySlug: slug,
      foodScore: prof.foodScore,
      beachScore: prof.beachScore,
      utility4Nights: Number(stay.cityStreamUtils.toFixed(2)),
    });
  }

  if (!dryRun && isRefreshPausedFromEnv()) {
    console.log(
      JSON.stringify({
        ok: true,
        skippedDbWrite: true,
        reason: 'REFRESH_PAUSED=true (fail-closed). Pass --dry-run to preview.',
        benchmarkChecks,
      }),
    );
    return { ok: true, dryRun, updated: 0, benchmarkChecks };
  }

  const conn =
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['DATABASE_URL']?.trim();
  if (!conn) {
    console.log(JSON.stringify({ ok: true, dryRun, updated: 0, benchmarkChecks, dbSkipped: true }));
    return { ok: true, dryRun, updated: 0, benchmarkChecks };
  }

  const pool = createMigrationPool({
    connectionString: conn,
    max: 1,
    queryTimeoutMs: 30_000,
    applicationName: 'tripbuilder-batch-score-v3',
  });

  try {
    const rows = await pool.query(
      `SELECT city_slug, context, lng
       FROM destinations
       WHERE country_code = 'US' AND enriched_at IS NULL
       ORDER BY catalog_tier ASC, city_slug ASC
       LIMIT 25`,
    );
    let updated = 0;
    if (!dryRun) {
      const budgetCheck = budgetGuard.canExecute(route.budgetTask, 0.25, route.grounding);
      if (!budgetCheck.allowed) {
        return { ok: true, dryRun, updated: 0, shedReason: budgetCheck.reason, benchmarkChecks };
      }
      for (const r of rows.rows) {
        const s = scoreDeterministicUsRubric(r.city_slug, r.context);
        await pool.query(
          `UPDATE destinations SET
             food_score = $2,
             sights_score = $3,
             beach_nature_score = $4,
             tau_food_nights = $5,
             tau_sights_nights = $6,
             tau_beach_nature_nights = $7,
             cuisine_family = $8,
             enrichment_source = 'deterministic_v3_rubric',
             enriched_at = NOW(),
             updated_at = NOW()
           WHERE city_slug = $1`,
          [
            r.city_slug,
            s.foodScore,
            s.sightsScore,
            s.beachScore,
            Number((s.baseTau * 1.45).toFixed(2)),
            Number((s.baseTau * 0.90).toFixed(2)),
            Number((s.baseTau * 1.15).toFixed(2)),
            s.cuisineFamily,
          ],
        );
        updated += 1;
      }
    }

    console.log(
      JSON.stringify({
        ok: true,
        dryRun,
        pendingUnenrichedCount: rows.rows.length,
        updated,
        benchmarkChecks,
      }),
    );
    return { ok: true, dryRun, pendingUnenrichedCount: rows.rows.length, updated, benchmarkChecks };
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
  runBatchScoreUtilityV3({ dryRun }).catch((err) => {
    console.error('[batch_score_utility_v3] FAILED:', err);
    process.exit(1);
  });
}
