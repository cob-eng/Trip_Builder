# Trip Builder — Antigravity Port Bundle

Rebuild a portable trip optimizer from specs, math, UI templates, and data in this bundle. Original was built inside Muse artifacts; static reports are HTML/CSS/JS, interactive backend/data store are Muse-bound and must be rebuilt.

## Contents
- `ANTIGRAVITY_PROMPT.md` — paste this first into Antigravity
- `docs/travel-optimizer-description.md` — full feature description, implemented vs modeled vs planned
- `docs/PRODUCT_SPEC.md`, `ENGINE_ARCHITECTURE.md`, `COMBINATORICS_SOLVER.md`
- Utility: `UTILITY_TUNING_STATS.md` (tuned coefficients), `UTILITY_SHAPE.md`, `FUNCTIONAL_FORM.md`, `CITY_QUALITY_ZSCORE.md`, `STAY_CAP.md`, `ML_UTILITY_PLAN.md`
- Validation: `EXPERT_CORPUS.md`, `EXPERT_GEOGRAPHY.md`, `EXPERT_OVERLAP.md`, `BOOKABILITY_PROOF.md`, `UNIQUENESS.md`
- UI: `UI_TEMPLATE_ROBBIE.md` (single-trip), `UI_TEMPLATE_FIVE_CITIES.md` (grid/city)
- China case: `CHINA_UTILITY.md`, `CHINA_DATE_GRID.md`, `GUILIN_PRICING.md`, `ZHANGJIAJIE_RATINGS.md`
- `data/*.csv` — europe-matrix, utility-v2, utility-tuning, expert-corpus (244 routes), china-rankings, CHINA_DATE_GRID
- `reference/travel-optimizer-showcase.pdf` — screenshots/features

## Data store summary (Dec 15, 2026)
110/110 cities completed, 94 priced, 1,526 priced rows, 3,927 summer rows, six sampled departures Jun 1–Aug 10, 2027. Providers Duffel/official flights, Expedia/Agoda/Radisson hotels. Refresh paused token cost. Aligned flight+hotel same-date totals only 17/110 — strict truth rule. 110 export assets (~32MB) excluded to keep bundle small; rebuild grid from data/schema, do not require assets.

## Reference surfaces
Robbie honeymoon report, China report, China excursions report, Five Cities, 110 Destinations — Robbie layout is canonical single-trip UI. No personal balances/account data in bundle.

## Target architecture
Frontend (React/Next or plain TS), API, Postgres price observations, solver pure TypeScript library, extraction workers scheduled jobs, truth-label layer. Static snapshot export HTML.

## Non-negotiables
Truth labels source/fetched-at, cached/stale, estimate dollars quarantined never totals, gaps named, real photos no AI/repeats, re-optimized marginals, DP not LP/greedy, elicitation questions not coefficients for end users.
