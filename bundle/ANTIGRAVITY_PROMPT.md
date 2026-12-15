# Antigravity Prompt — Rebuild Trip Builder

You are rebuilding a portable trip optimizer. Read README.md, docs/travel-optimizer-description.md, PRODUCT_SPEC, ENGINE_ARCHITECTURE, COMBINATORICS_SOLVER, UTILITY_TUNING_STATS, UI_TEMPLATE_ROBBIE, UI_TEMPLATE_FIVE_CITIES before coding. Inspect data/*.csv schemas.

## Goal
Joint optimizer over cities, order, nights, dates, extensions, hotels, flights, excursions, payment routing. Maximize explicit dollar-valued utility minus cost/travel friction, truth-labeled prices. Not cheapest finder, not LLM itinerary prose.

## Build order
1. Repo scaffold, README, env example, tests. Stack: TypeScript, React/Next frontend, API routes, Postgres, solver package pure TS no framework deps.
2. Solver: time-expanded DAG shortest-path DP day×city×floors-mask, directional dated arcs, floors, extension cap, corridor pruning, re-optimized marginals total_with-total_without, give-ups. Unit tests: Lisbon/Athens June grid, invariant 14n/floors/unique/hops, marginal correctness.
3. Utility: V=66[Σ A_i(1.29τ_i)(1-exp(-n_i/(1.29τ_i)))+ΣB_k+1.51R+1.59D]-C-34H-241·hops, B=1.14/0.55/0.27/0.13. λ slider advanced only; end users answer tradeoff/pace/quality questions mapping parameters behind curtain.
4. Data model: cities, excursions with z/tail-depth, price_observations source/fetched_at/provider/component/date/value/status, truth labels live/cached/stale/estimate/gap. Estimate dollars never in totals.
5. UI Robbie template: centered hero real photo, route/date pills, freshness banner, section nav, sticky total, value/mid/luxury presets, Ways to shape it give-ups, payment routing, excursion 16:10 real photo cards toggles, transport, breakdown/CSV/PDF export, extension scout bottom, named gaps. Five Cities grid/city for 110.
6. Dream flow: blank slate describe trip, date range, rewards, guided choices, top date ranges, extension scout.
7. Extraction workers: provider adapters Duffel/hotels, cache-first, per-provider cooldown, partial refresh preserves labels. No scraping Google Flights, no credential pooling.
8. Validation: reproduce europe-matrix stats, expert corpus scoring, bookability gate ≥14/15 within 2% before least/bookable claims.

## Acceptance
- Solver tests pass, utility reproduces tuned stops ~3.69 anchors ~4.13 on test pools
- Robbie-style single trip renders mobile 390px no overflow, toggles recalc
- 110 grid summer sampled dates, aligned totals only same-date bookable, gaps named
- Static HTML export works offline except outbound links
- No invented prices/photos, no AI imagery, no personal data

Work ticket-by-ticket, show diffs/tests each step, flag ambiguity instead of inventing.
