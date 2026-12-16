# TripBuilderPort — Compact Project State

Updated: 2026-12-15 | Priority: truth > parity > interfaces > speed > features | Phase: 1 (Faithful Port Complete)

## DONE
- Isolated project-local dev environment under `.dev/` (zero admin, zero global pollution): portable **Node v22.24.0** (`npm 10.9.9`) in `.dev/node/`, **Python 3.12.6** venv in `.dev/venv/`, portable **PostgreSQL 16.11** in `.dev/pgsql/` + `.dev/pgdata/` running on `127.0.0.1:5432`, helper `src/scripts/dev-env.ps1`, `.gitignore`.
- Monorepo root (`src/package.json`, `tsconfig.base.json`, `.env.example`, `docker-compose.yml`, `README.md`).
- Control docs (`GEMINI.md`, `src/docs/{INVARIANTS.md,STATE.md,DECISIONS.md,FIXTURE_MANIFEST.json}`).
- Phase 2 spec (`TRAVEL_AGENT.md`, 22,133 bytes) reviewed and logged as design-only (`ADR-006`, manifest updated; live extraction remains paused).
- All 6 TypeScript workspaces built and typechecked cleanly (`0` errors): `@tripbuilder/{truth,solver,db,workers,ui,web}` (`next build` 9/9 routes).
- All **48/48** real Node unit tests PASS (`solver` 25/25, `truth` 10/10, `ui` 6/6, `workers` 7/7); fixed `solveTripDP` distinct stop-set diversity bug and wired `solveTripDP` into `/api/solve`.
- Live **PostgreSQL 16.11** migrations `001_core_schema.sql` & `002_validation_tables.sql` applied cleanly (`7` tables + `v_aligned_summer_destinations` view).
- Independent verifier pass (`code-reviewer` + `security-auditor`, `flash`, verifier != builder): all 3 CRITICAL, 1 HIGH, 5 WARNING, and 3 MEDIUM findings fixed and re-verified.
- All **8/8** deterministic Python gates PASS (`scripts/verify/run_all.py`) + offline demos generated in `src/dist/{robbie-demo.html,destinations-110-demo.html}`.
- Live UI verified via `browser` subagent at `http://127.0.0.1:3000` (desktop + `390x844` mobile, 0 console errors): Dream Flow blank slate + Pareto solve, Robbie live preset/excursion recalculation (`$2,342 -> $3,772 -> $3,936`) + `"no Edit credit"` + named gaps + zero overflow, 110 Destinations `17/110` aligned + `7n/10n` extrapolation notes + zero overflow, `/dev/verify` returns `404`.
- Vercel readiness (no deploy/account/payment): `src/apps/web/vercel.json`, `build:vercel` topological script (`Node 22.x`), names-only `src/.env.example`, Neon pooled/direct `createMigrationPool()` (`max: 3` on `VERCEL`), and `src/docs/VERCEL_DEPLOY.md`.
- Local git (`main`, no remote): tags `known-good-2026-12-15` (`bbecc0e`), `-ux` (`4dd9b7b`), `-free-apis` (`20cec6d`), and `-pre-vercel` (`docs/PRE_VERCEL_BACKLOG.md`, Visual-QA loop `docs/visual-qa/2026-12-15/REPORT.md` 10/10 PASS `0` defects, `/api/health` + `404`/`500` + rate limiter + CSP/HSTS, live Postgres up/seed/rollback proof, 130-route solver brute-force parity, `src/docs/LEGAL_PRIVACY_A11Y.md`, **67/67** Node tests, **8/8** Python gates, independent `security-auditor` & `ux-accessibility-checker` PASS).

## DOING
- None (Phase 1 build, tests, Postgres migrations, and live UI preview complete).

## BLOCKED
- Docker Desktop / WSL2 are not installed on host (admin elevation required if container workflows are desired later; bypassed cleanly using portable user-scope Node 22.24.0 + Python 3.12 venv + PostgreSQL 16.11 in `.dev/`).

## NEXT
1. Keep `.dev/` services local (`REFRESH_PAUSED=true`) while conducting any human review of `http://127.0.0.1:3000` or offline `src/dist/*.html`.
2. When authorized, run bookability retest (`>=14/15` within 2%, 0 P0) before lifting claim ceiling.
3. Begin Phase 2 `TRAVEL_AGENT.md` / `ADR-006` implementation (governor + 6-tool read-only MCP) only after explicit Phase 2 greenlight.

## RISK
- Live `pg` integration test against `127.0.0.1:5432` verified DDL/views; repository query integration tests remain unit/static verified until seeded observations are loaded.
- `REFRESH_PAUSED=true` remains enforced; zero live extraction, booking, or personal data.
