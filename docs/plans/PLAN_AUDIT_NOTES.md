# TripBuilderPort Drive Plan Audit & Modifications (2026-12-16)

Reviewed all 3 Google Drive plans beginning with `"TripBuilderPort"`:

1. **`TripBuilderPort — Utility v3 Specification & Execution Plan (Muse-Ready)`** (`1CLFzoxxwJSMc2sFE54q-wb4kQtCAkMpIRhKvAyU67PM`) — **ACTIVE (Track B)**
2. **`TripBuilderPort — Option 2 Execution Plan: Neon Tiered Price Cache (003_tiered_price_cache)`** (`1ysI2s5XhF9fm77Oh00igoOF80ywOtutta5cqMeYyaWk`, v4 Agent-Audited) — **ACTIVE (Track A)**
3. **`TripBuilderPort — Option 2 Execution Plan (Neon Tiered Price Cache Migration)`** (`1nJUDExLgfA-iySDUz3fWizqFIAytWY2D_5DbEgBYmMA`) — **SUPERSEDED v1 DRAFT** (replaced by v4 Agent-Audited plan above; v1 `tiered_flight_arc_cache`, `CHAR(3)`, positional `UNNEST`, and B-tree `fetched_at` are intentionally skipped).

*(Note: Google Docs content cannot be edited via the `gdrive` CLI per skill constraints; repo-aligned modifications are tracked here and implemented directly in code.)*

## Modifications Made Before Implementation

### Track A — Option 2 v4 (`003_tiered_price_cache`)
1. **Added `'provider_cooldown'` to `price_gap_cache.gap_reason` CHECK constraint** so all 9 valid `gapReason` values from `src/docs/INVARIANTS.md` and `@tripbuilder/truth/src/status.ts` are accepted.
2. **Backward-compatible `src/packages/db/src/pool.ts`**: Retained all existing exports (`createPgPool`, `createMigrationPool`, `ManagedPool`, `QueryExecutor`, `toIsoDate*`, `toDate*`) while adding Fluid Compute settings (`max: 2` on `VERCEL`, `idleTimeoutMillis: 5000`, `connectionTimeoutMillis: 4000`, `query_timeout: 3000`), `withClient()` for single-client sequential Stage 0 reads, 1-retry cold-start connect wrapper, optional `attachDatabasePool` hook (no forced external `@vercel/functions` dependency), and `closePool()`.
3. **Local PostgreSQL 16.11 Execution + Neon Role Template**: Executed `up -> down -> up`, `web_api_user` role permission smoke tests, 50k-row `EXPLAIN (ANALYZE, BUFFERS)` + HOT update audit, and full integration suite locally on `127.0.0.1:5432/tripbuilder`; provided `003_roles_and_grants.template.sql` for Neon production rollout once the user supplies `DATABASE_URL_UNPOOLED`.
4. **Zero-extra-dep pruning script**: Implemented `src/scripts/db/prune_expired_cache.mjs` runnable directly via Node 22 without `tsx`.
5. **Preserve `REFRESH_PAUSED=true` & 5s `/api/refresh/status` deadline**: Wired DB-backed cooldown persistence via `@tripbuilder/workers` with graceful degraded HTTP 200 fallback when `DATABASE_URL` is unset or unreachable.

### Track B — Utility v3 & Bradley-Terry Calibration
1. **Corrected solver wiring target**: `src/packages/solver/src/booking-dag.ts` is the Booking Action DAG / 5-point Transfer Guardrail (not the trip optimizer); Utility v3 is wired into `src/packages/solver/src/dag-dp.ts` with `utilityVersion: 'v2'` remaining the default.
2. **Implemented Day 1–3 Weibull normalization**: Normalized `weibull` satiation curve in `utility-v3.ts` so its Day 1–3 sum matches the exponential anchor as specified in Section 2A.
3. **Completed Pareto frontier sweeper**: Added canonical itinerary deduplication and 1-pass chordal refinement (when adjacent cost delta > 12%) with strict TypeScript types (zero `any`, zero Node/DOM imports per `verify_ts_contracts.py`).
4. **Zero-dep Python 3.12 calibration CLI**: Implemented `src/scripts/calibrate/calibrate_bradley_terry.py` using pure Python 3.12 stdlib (projected L2-regularized logistic regression with sign constraints, 200-sample bootstrap 90% CIs, 5-fold CV across `exponential`/`mdcev_log`/`weibull`, and deterministic `smoke-test`).
5. **Truth-quarantined `/api/solve` integration**: Added optional `utilityVersion`, `softBudgetCents`, and `v3ParamOverrides` to `POST /api/solve`, returning `utilityV3Breakdown` and `paretoFrontierV3` while keeping `quarantinedModeled: true` and never netting perks/contingent credits into `BookableMoney` cash totals.
