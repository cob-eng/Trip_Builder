# TripBuilderPort — Frozen Architectural Decisions

## ADR-001: Satiation Normalization Default (`normalized_exp`)
- **Decision:** Default `satiationForm = 'normalized_exp'`: `A_i * (1 - exp(-n / (1.29 * tau_i))) / (1 - exp(-1 / (1.29 * tau_i)))`. Keep `'asymptotic_exp'` as explicit opt-in enum.
- **Evidence:** Numerically verified against `bundle/data/china-rankings.csv` Ranks 1–5 (`149.47 vs 149.5`, `153.39 vs 153.4`, `154.37 vs 154.4`). Asymptotic shorthand drifted by `-$793`.

## ADR-002: Pure Zero-Dep TypeScript Packages + Python 3.12 Local Parity Gate
- **Decision:** Keep `@tripbuilder/truth` and `@tripbuilder/solver` 100% pure ES2022 TypeScript (zero Node/DOM/framework deps; pure UTF-8/base64url for `plan-code.ts`) with `node:test` suites; pair with stdlib-only Python 3.12 scripts in `src/scripts/verify/` so math, SQL DDL, dataset stats, and static HTML audits run deterministically even without Node/Docker installed.

## ADR-003: Strict Estimate Quarantine & Same-Date Alignment at Both TS & SQL Layers
- **Decision:** Enforce truth invariants twice: compile-time/runtime in `@tripbuilder/truth` (`BookableMoney` vs `ModeledMoney`, `reconcileLedger`, `checkSameDateAlignment`) AND database-level in `001_core_schema.sql` (`chk_gap_vs_value` + `v_aligned_summer_destinations`).

## ADR-004: Fail-Closed Extraction & Claim Ceiling
- **Decision:** `REFRESH_PAUSED=true` default; cache-first fallback preserves original `sourceLabel` and `fetchedAt` on partial refresh/429 cooldown; `"bookable"`/`"least_money"` copy hard-blocked until `bookability_audits.passed = true` (`>=14/15` both tracks, `>=90%` within 2%, `0` P0).

## ADR-005: Phase 1 Scope Boundary
- **Decision:** Phase 1 delivers the faithful portable TripBuilderPort engine, DB schema, workers, Robbie/110/Dream UI, offline static HTML exports, and validation suite. Conversational multi-turn LLM travel-agent orchestration is deferred to Phase 2 design only.

## ADR-006: Phase 2 Travel-Information Agent & 6-Tool Read-Only MCP Design (`TRAVEL_AGENT.md`)
- **Status:** Design only (reviewed 2026-12-15; blocked until Phase 1 Node/Postgres + bookability gates pass; `REFRESH_PAUSED=true` stays enforced).
- **Architecture:** Deterministic adapters fetch, strip (descriptions `<=280` chars, no raw HTML/review dumps), dedupe, validate, and cache; LLM plans and interprets compact validated rows only.
- **MCP Surface (6 read-only tools only):** `search_cached`, `refresh` (refuses with `REFRESH_PAUSED|budget|429`), `get_rows`, `forum_candidates` (identities only, zero prices), `photo_candidates` (manifest + license/perceptual hash), `status`. Zero book/pay/cancel/loyalty/personal tools.
- **Governor Controls:** Enforces `REFRESH_PAUSED`, canonical query hash + in-flight coalescing + negative cache, HTTP `429` hard-stop circuit breaker (`15m -> 30m -> 1h -> 4h`), TTLs (flights `6-72h`, hotels `24-72h`, excursions `7-30d`; exclude `>4x TTL`), and call/token caps (`0/<=2k` cache, `<=12/<=8k` 1-city, `<=60/<=25k` 5-city, script-only sharded `<=5k` summary for 110 cities).
- **Build Order (Phase 2):** Governor + schema + cache search -> flight/hotel adapters -> forum-first excursion & licensed photo pipeline -> 10-city golden tests + external search-only MCP pilot (adopt only if beating internal adapter on golden set).

## ADR-007: Sourcing Archive Constraints & Non-Retry Dead-End Ledger (`docs/sourcing/`)
- **Status:** Adopted (`2026-12-15`); archive index at `docs/sourcing/README.md` (10 files verified readable; read on demand only to save tokens).
- **Hard Non-Retry Dead Ends & Gates:**
  - **Duffel §2.5(d) metasearch ban:** Booking/verification apps only (not a 110-city comparison grid or redirect-only metasearch).
  - **Dead / Closed:** Amadeus Self-Service (decommissioned Jul 17, 2026), Kiwi Tequila (closed May 2024), TripAdvisor Content API (retired Aug 31, 2026), Rome2rio (post-Omio portal down), Lonely Planet Thorn Tree (closed).
  - **Traffic / Partner Gates:** Skyscanner Travel API (`>=100k MAU`), Travelpayouts Live & Kiwi (`>=50k MAU`), GetYourGuide API (`>=100k` visits), Viator Full API (Basic per-product only until Full approval), Hotelbeds Cache / RateHawk / Expedia Rapid / Booking Demand (contract/certification).
  - **ToS & Scraper Boundary:** Google Flights and Booking.com are **outbound verification links only** (never scrape). RapidAPI / SerpApi / SearchApi scrapers are prototype-grade only and not licensing-clean to sell on.
  - **Only free live no-MAU hotel API:** Nuitee Connect / LiteAPI (5,000:1 search-to-book; verify Price Index pricing discrepancy and ToS cache/display rights before production).

## ADR-008: Trip Documents Archive On-Demand Reference & Privacy Boundary (`docs/archive/`)
- **Status:** Adopted (`2026-12-15`); unzipped `data/trip-documents-archive.zip` (`2,059,774` bytes, `209/209` files readable, `0` blocked) to `docs/archive/` with generated compact index `docs/archive/README.md`.
- **Token-Economy Rule:** Never inject `docs/archive/` wholesale; consult `docs/archive/README.md` first and read specific prototype specs/CSVs (`utility-function-optimization-summary.pdf`, `BOOKABILITY_PROOF.md`, `CITY_QUALITY_ZSCORE.md`, `COMBINATORICS_SOLVER.md`, `LLM_DEAL_RESEARCH_AGENT.md`, etc.) only on demand for the active ticket.
- **Dedupe & Privacy:** Exact SHA-256 check confirmed all 9 `docs/sourcing/*.md` files are already duplicated inside `docs/archive/trip-optimizer-prototype/`; 9 archive files matched personal/account/balance patterns, so both `docs/archive/` and `docs/sourcing/` are gitignored to keep the repository 100% personal-data-free.
