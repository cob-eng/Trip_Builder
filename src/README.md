# TripBuilderPort (`src/`)

Portable Phase-1 rebuild of the joint trip optimizer: pure TypeScript DAG DP solver, tuned satiation utility v2, strict truth-labeled Postgres price store, cache-first extraction workers, Robbie & Five Cities/110 UI templates, Next.js App Router API routes, and 100% offline single-file HTML snapshots.

## Workspace Layout

| Path | Responsibility |
| :--- | :--- |
| `packages/truth` | Zero-dep TS: integer minor-unit `BookableMoney` vs `ModeledMoney`, `TruthStatus`, `GapReasonCode`, `reconcileLedger` estimate quarantine & partial-total relabeling, same-date arrival alignment, fail-closed `>=14/15` claim ceiling. |
| `packages/solver` | Pure ES2022 TS (zero Node/DOM deps): time-expanded DAG DP (`day × city × mask × stay`), tuned utility v2 (`normalized_exp` default), z-score quality & `ln(pop)` falsifier, 5-question elicitation, corridor + `<=121km` day-trip arcs, re-optimized marginals + give-ups, payment routing DSL, booking action DAG + 5-point transfer guardrail, lossless `plan-code.ts`. |
| `packages/db` | Postgres 16 migrations (`001_core_schema.sql`, `002_validation_tables.sql`, `v_aligned_summer_destinations`) and `$1..$n` parameterized repositories. |
| `packages/workers` | Cache-first extraction, per-provider 429 exponential backoff/circuit breaker, 4-lane scheduler (`REFRESH_PAUSED=true` default), read-only Duffel / rotating-hotel / excursion adapters. |
| `packages/ui` | Canonical `robbie.css` & `five-cities.css` tokens, React views (`RobbieTripView`, `DestinationsGridView`, `DreamFlowWizard`), RFC-4180 formula-safe CSV, plain summary, lossless `TBP1.` plan code, and offline static HTML exporters. |
| `apps/web` | Next.js App Router frontend (`/`, `/trips/[id]`, `/explore`, gated `/dev/verify`) and API routes (`/api/solve`, `/api/destinations`, `/api/snapshots`, `/api/refresh/status`). |
| `scripts/verify` | Zero-dep Python 3.12 parity & invariant verification harness (`run_all.py` — 8 gates). |
| `scripts/build_static_demos.py` | Generates standalone offline HTML demos in `dist/robbie-demo.html` and `dist/destinations-110-demo.html`. |
| `docs/` | Token-economy control docs: `INVARIANTS.md`, `STATE.md`, `DECISIONS.md` (incl. Phase 2 `ADR-006` for `TRAVEL_AGENT.md`), `FIXTURE_MANIFEST.json`, `VERCEL_DEPLOY.md`, `FREE_API_MATRIX.md`. |

## Quick Verification (Runs Now with Python 3.12)

```powershell
python scripts/build_static_demos.py
python scripts/verify/run_all.py
```

Open `dist/robbie-demo.html` or `dist/destinations-110-demo.html` directly in any browser (100% offline).

## Full Node 20+ & Postgres 16 Setup

```powershell
Copy-Item .env.example .env.local
docker compose up -d postgres
npm install
npm run typecheck
npm run test
npm run build
```

## Non-Negotiable Safety & Truth Rules
- **No booking / no actions:** Prepares and holds ready; never books, purchases, or transfers points.
- **No personal data:** Zero account balances, credentials, card numbers, or BYOK API-key UI.
- **Refresh paused:** `REFRESH_PAUSED=true` by default; never scrapes Google Flights or revives `TheTravelClub.ai`.
- **Estimate quarantine:** Modeled/estimate/gap dollars never sum into bookable totals, CSV totals, or headlines.
- **Claim ceiling:** No `"bookable"` or `"least money"` claims until `bookability_audits` passes `>=14/15` on both tracks within 2% with 0 P0 defects.
