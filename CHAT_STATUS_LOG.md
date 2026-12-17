# TripBuilderPort — Append-Only Chat Status & Evidence Log

> Append-only operational log for Jacob + Chat. Every entry is timestamped; all secrets, credentials, tokens, and personal data are strictly redacted. `REFRESH_PAUSED=true` enforced unless explicitly authorized.

---

## [2026-12-15 16:16:14 EST] Phase 1 Complete — Isolated Dev Env, Live Postgres 16.11, Build/Test/Verify & Vercel Readiness Audit

### Compact Summary (`DONE / DOING / BLOCKED / NEXT / RISK`)
- **DONE:**
  - Isolated user-scope `.dev/` toolchain (zero admin): Node `v22.24.0`, npm `10.9.9`, Python `3.12.6` venv, PostgreSQL `16.11`, Git `2.44.0.windows.1`. Missing on host (admin required if containers desired later): `docker`, `WSL2`.
  - Monorepo install/build/typecheck/test: `npm.cmd install` (`49` packages, `src/package-lock.json` 40,747 B); `npm.cmd run build:vercel` **6/6** workspaces (`next build` 9/9 routes in `2.1s`); `npm.cmd run typecheck` **0 errors** (6/6 workspaces); `npm.cmd run test` **48/48 PASS** (`solver` 25/25, `truth` 10/10, `ui` 6/6, `workers` 7/7).
  - Live Postgres `16.11` (`127.0.0.1:5432`, db `tripbuilder`): `001_core_schema.sql` & `002_validation_tables.sql` applied cleanly → **7 tables** (`bookability_audits`, `cities`, `excursions`, `expert_routes`, `price_observations`, `provider_refresh_runs`, `trip_snapshots`) + **1 view** (`v_aligned_summer_destinations`).
  - Deterministic Python verification (`scripts/verify/run_all.py`): **8/8 PASS** (utility parity China Ranks 1–5 & 172 tuning pools `3.69` stops / `4.13n` anchors; DAG DP 300 June solutions `0` violations + Santorini marginal `$+532.10` vs `$130` naive; Europe 66-pair matrix; Expert 244-route / 205-family corpus; bookability `0/15` fail-closed + alignment gate; Postgres DDL; TS cross-package contracts/purity; offline HTML demos `robbie-demo.html` 67 KB & `destinations-110-demo.html` 88 KB).
  - Live UI browser audit (`http://127.0.0.1:3000`, desktop `1280x800` + mobile `390x844`, `0` console errors): `/` Dream Flow blank slate + Pareto solve + quarantine banner; `/trips/demo` Robbie live recalc `$2,342 -> $3,772 -> $3,936` + `"no Edit credit"` + named gaps + zero overflow; `/explore` `17/110` aligned vs `93` named gaps + `7n`/`10n` extrapolation notes + zero overflow; `/dev/verify` → HTTP `404` (`ENABLE_DEV_VERIFY_ROUTES=false`). Upgraded `/api/solve` to `solveTripDP` afterward and re-verified build/tests/gates.
  - Vercel readiness (no deploy/account/payment): `src/apps/web/vercel.json` (`Root Directory=src/apps/web`, `framework=nextjs`, `maxDuration: 15`, `0` crons), `src/package.json` (`build:vercel`, Node `22.x`), names-only `src/.env.example` (`9` keys, `0` secrets), `src/packages/db/src/pool.ts` (Neon `max: 3` on `VERCEL` + `createMigrationPool`), `src/docs/VERCEL_DEPLOY.md`.
  - Phase 2 `TRAVEL_AGENT.md` (22,133 B) reviewed design-only (`ADR-006`, manifest `present_phase2_design_only`).
  - Independent `code-reviewer` + `security-auditor` (`flash`, verifier != builder): all 3 CRITICAL, 1 HIGH, 5 WARNING, 3 MEDIUM findings fixed and re-verified.
- **DOING (2 Running Local Daemons):**
  1. Portable PostgreSQL `16.11` (`127.0.0.1:5432`, started `16:06:09 EST`).
  2. Next.js `15.5.29` production server (`http://127.0.0.1:3000`, `REFRESH_PAUSED=true`, `ENABLE_DEV_VERIFY_ROUTES=false`, started `16:08:12 EST`).
- **BLOCKED:** None for Phase 1 local dev (GitHub/Vercel push awaits `git init` + remote setup).
- **NEXT:** `git init` (confirm `.gitignore` excludes `.dev/` & `.env*`, commit `src/package-lock.json`) when ready to push; optional seeded live `pg` integration test; Phase 2 MCP governor only after Phase 2 greenlight.
- **RISK:** `REFRESH_PAUSED=true` locked; `/` browser check ran prior to `/api/solve` → `solveTripDP` swap (verified by build + 48/48 tests + 8/8 gates); repo SQL queries verified at DDL/unit level (no seeded live DB query integration run yet).

### Key Raw Evidence Logs (Secrets Redacted)

```text
=== VERSIONS & GIT ===
Node:   v22.24.0
npm:    10.9.9
Python: Python 3.12.6
psql:   psql (PostgreSQL) 16.11
git:    git version 2.44.0.windows.1
Git:    Not a git repository (no .git directory in C:\Users\isaac\TripBuilderPort)

=== VERCEL CONFIG & ENV AUDIT ===
VERCEL.JSON OK: framework=nextjs, buildCommand=cd ../.. && npm run build:vercel, maxDuration=15, crons=none
.ENV.EXAMPLE OK: 9 keys, zero credentials/URLs
OK  .gitignore (312 bytes)
OK  GEMINI.md (2195 bytes)
OK  src\package.json (875 bytes)
OK  src\package-lock.json (40747 bytes)
OK  src\.env.example (997 bytes)
OK  src\apps\web\vercel.json (332 bytes)
OK  src\apps\web\next.config.ts (549 bytes)
OK  src\packages\db\src\pool.ts (4195 bytes)
OK  src\docs\VERCEL_DEPLOY.md (7444 bytes)

=== NEXT.JS BUILD (npm.cmd run build:vercel) ===
Next.js 15.5.29 — Compiled successfully in 2.1s, Generating static pages (9/9)
Route (app)               Size   First Load JS
/                         121 B  136 kB (Static)
/_not-found               988 B  104 kB (Static)
/api/destinations         133 B  103 kB (Dynamic)
/api/refresh/status       133 B  103 kB (Dynamic)
/api/snapshots            121 B  136 kB (Dynamic)
/api/solve                133 B  103 kB (Dynamic)
/dev/verify               133 B  103 kB (Dynamic -> 404 when ENABLE_DEV_VERIFY_ROUTES=false)
/explore                  121 B  136 kB (Static)
/trips/[id]               121 B  136 kB (Dynamic)

=== TYPECHECK & NODE UNIT TESTS ===
typecheck: 6/6 workspaces (db, solver, truth, ui, workers, web) -> 0 errors
tests:     @tripbuilder/solver 25/25 | @tripbuilder/truth 10/10 | @tripbuilder/ui 6/6 | @tripbuilder/workers 7/7 -> 48/48 PASS

=== PYTHON VERIFICATION GATES (scripts/verify/run_all.py) ===
[China Rank 1] utils=149.47 (csv 149.5) | val=$5184 (csv $5185)
[China Rank 2] utils=153.39 (csv 153.4) | val=$5180 (csv $5182)
[China Rank 3] utils=154.37 (csv 154.4) | val=$5115 (csv $5115)
[Utility Tuning 172 pools] baseline avg stops=4.99 -> tuned avg stops=3.69 | tuned avg anchor nights=4.13
[June 30-day grid] Checked 300 solutions across 30 departures: 0 invariant violations.
[Asymmetric Return-Hop Marginal] Santorini naive outbound=$130 vs true re-optimized marginal=$+532.10 | give-ups: Lisbon: 7n -> 4n (-3n)
[Europe Matrix] Pairs: 66 | v1=3.97 | recal=3.71 | v2=4.92 | v2 median dcost=+4.5%
[Expert Corpus] Total routes: 244 | Complete: 241 | Route families: 205 | 12-15n Guidebook EU=4.88 Asia=4.74 vs Operator EU=8.57 Asia=7.57
[Bookability Gate] 0/15 blocked fail-closed; overnight arrival +1 rejected with gap_reason='unaligned_dates'
[Postgres DDL] 001_core_schema.sql (11693 chars) & 002_validation_tables.sql (3604 chars) OK
[TS Contracts] ['@tripbuilder/db','@tripbuilder/solver','@tripbuilder/truth','@tripbuilder/ui','@tripbuilder/workers'] PASS
[Offline HTML] destinations-110-demo.html (88 KB) -> OK | robbie-demo.html (67 KB) -> OK
ALL VERIFICATION GATES PASSED (8/8).

=== LIVE POSTGRES 16.11 SCHEMA & DAEMON LOG ===
BASE TABLE|bookability_audits
BASE TABLE|cities
BASE TABLE|excursions
BASE TABLE|expert_routes
BASE TABLE|price_observations
BASE TABLE|provider_refresh_runs
BASE TABLE|trip_snapshots
VIEW|v_aligned_summer_destinations
2026-12-15 16:06:10.657 EST LOG: database system is ready to accept connections
2026-12-15 16:12:58.838 EST LOG: checkpoint complete: wrote 1007 buffers (6.1%); 0 WAL file(s) added

=== LIVE NEXT.JS DAEMON LOG ===
> @tripbuilder/web@1.0.0 start
> next start -H 127.0.0.1 -p 3000
▲ Next.js 15.5.29 — Local: http://127.0.0.1:3000 — Ready in 720ms (0 errors, 0 warnings)

=== BROWSER CONSOLE & LOGS SUMMARY ===
ConsoleErrors: 0 across /, /trips/demo, /explore, /dev/verify (only expected 404 on /dev/verify and aborted Next.js _rsc prefetches on navigation).
```

---

## [2026-12-15 16:18:50 EST] Git Baseline Milestone — `known-good-2026-12-15`

- **Milestone Gate:** ALL GREEN before commit/tag (`build:vercel` 6/6 + Next.js 9/9 routes in `1.5s`; `typecheck` 6/6 `0` errors; `npm run test` **48/48 PASS**; `scripts/verify/run_all.py` **8/8 PASS**; secret scan **348 files, 0 hits**; `.gitignore` excludes `.dev/`, `.env*`, keys, DBs, binaries/zips while tracking `src/package-lock.json`, `src/.env.example`, and `CHAT_STATUS_LOG.md`).
- **Git Config:** Local repo initialized on branch `main`, zero remote, zero push; annotated tag `known-good-2026-12-15` created for rollback.
- **Policy Added (`GEMINI.md`):** Every all-tests-pass milestone gets a local commit + annotated tag + `CHAT_STATUS_LOG.md` entry; never tag red.

---

## [2026-12-15 16:34:40 EST] UI/UX & WCAG 2.2 AA Polish Milestone — `known-good-2026-12-15-ux`

- **Rollback Tag:** `known-good-2026-12-15` (`bbecc0e`) remains intact for instant rollback (`git checkout known-good-2026-12-15`).
- **Agents Used (verifier != builder):** Checked installed plugins/Marketplace (no installed UI/UX agent; `Mobbin` is an uninstalled Marketplace partner plugin). Spawned custom **`ui-ux-designer`** (builder) + **`ux-accessibility-checker`** (independent read-only WCAG 2.2 AA verifier) + **`browser`** (`1280x800` desktop & `390x844` mobile verification).
- **Cited Research Sources (applied conceptually — zero proprietary code/assets copied):**
  - Nielsen Norman Group (NN/g) — Progressive Disclosure & Complex Form Chunking: https://www.nngroup.com/articles/progressive-disclosure/
  - Baymard Institute — Travel & E-Commerce Comparison Card Scannability, Inline Validation, & Mobile Checkout UX: https://baymard.com/research
  - Smashing Magazine — Mobile-First Sticky Summary Bar & Smart Interface Design Patterns: https://www.smashingmagazine.com/category/ux-design
  - W3C WAI — WCAG 2.2 AA (`SC 1.4.3` Contrast 4.5:1, `SC 1.4.11` Non-text Contrast 3:1, `SC 2.4.1` Bypass Blocks, `SC 2.4.11` Focus Not Obscured, `SC 2.5.8` Target Size, `SC 2.3.3` Animation from Interactions): https://www.w3.org/TR/WCAG22/
  - MDN Web Docs — `:focus-visible`, `prefers-reduced-motion`, & ARIA Live Regions (`aria-live`, `aria-atomic`, `aria-invalid`, `aria-describedby`): https://developer.mozilla.org/en-US/docs/Web/Accessibility
- **Key Polish Changes (100% truth labels, data, and functionality preserved):**
  - **CSS Token Isolation (`robbie.css` vs `five-cities.css`):** Scoped Robbie tokens strictly to `.robbie-shell, body.robbie-page`, eliminating `:root` bleed into Five Cities / Dream Flow (`#FAF7F2` / `#1A1A1A` / sole teal `#0E7C66` hairline).
  - **WCAG 2.2 AA Contrast (Light & Dark verified):** Robbie Light accent `#a93764` (`6.14:1` on card, `5.45:1` on soft rose), muted `#4c5e67` (`6.21:1`), warn `#8a5404` (`5.69:1`); Robbie Dark `--accent-ink: #180a10` (`8.28:1`, fixing prior `2.33:1` white-on-pink); Five Cities teal `#0E7C66` (`4.80:1` on bg, `4.53:1` on soft teal; dark `7.87:1`); interactive control borders `--control-border` (`3.23–4.00:1`).
  - **Keyboard, Focus & Reduced Motion:** Added Skip-to-main-content link (`#main-content`) + `PrimaryNav` (`aria-current="page"`, 44px targets), `3px` `:focus-visible` rings, `scroll-padding-top: 76px` (`120px` at `<=640px` for 2-row wrapped mobile nav) + `scroll-padding-bottom: 112px`, `44px` range slider targets, `prefers-reduced-motion: reduce`, and City Detail Sheet `Escape` close + focus restoration.
  - **Empty / Loading / Error States & Live Regions:** `DreamFlowWizard` pre-solve 3-output empty preview (blank slate, no default city), inline validation (`aria-invalid` + `aria-describedby` + non-color warning cue), `aria-busy` skeleton, `role="alert"` retry/reset banner; `RobbieTripView` `aria-live="polite"` sticky total + clearer Gross/Credit/Net hierarchy; `DestinationsGridView` `aria-live="polite"` count + empty-filter `"Reset all filters"` CTA; synced `static-html.ts` (fixed `eraserApplied` in offline CSV) & `build_static_demos.py` (`robbie-demo.html` 72 KB, `destinations-110-demo.html` 98 KB).
- **Verification Evidence (ALL GREEN, `EXIT=0`):**
  - Independent `ux-accessibility-checker`: **PASS** (`0 CRITICAL`; all 4 minor warnings fixed in follow-up pass before tagging).
  - Live `browser` verification (`http://127.0.0.1:3000`, `1280x800` desktop & `390x844` mobile, `0` console errors): `/` blank slate + inline validation + 4 distinct `Classic` & `Reveal` Pareto itineraries (`Lisbon+Madrid+Athens`, `Porto+Lisbon+Athens`, `Lisbon+Athens` Reveal, `Lisbon+Athens+Santorini`); `/trips/demo` live recalc `$2,342 -> $3,772 -> $3,936` + `"no Edit credit"` + named gaps + `390px` zero overflow; `/explore` `17/110` aligned + empty-filter reset + City Detail `Escape` close + `390px` zero overflow. Host-verified mobile screenshot inspected cleanly (`final_step_20.png`).
  - `python scripts/build_static_demos.py` -> `0`; `npm.cmd run build:vercel` -> `0` (6/6 workspaces, Next.js 9/9 routes in `3.0s`); `npm.cmd run typecheck` -> `0`; `npm.cmd run test` -> **48/48 PASS**; `python scripts/verify/run_all.py` -> **8/8 PASS**.

---

## [2026-12-15 16:53:30 EST] Free Travel API Matrix, Adapters & Governor Milestone — `known-good-2026-12-15-free-apis`

- **Rollback Tags:** `known-good-2026-12-15-ux` (`4dd9b7b`) and `known-good-2026-12-15` (`bbecc0e`).
- **Exhaustive 11-Category Matrix & Signup Checklist:** `src/docs/FREE_API_MATRIX.md` (verified 2026 free tiers, keys, commercial/display/storage rights, rate limits, bookability, and exact Jacob signup checklist). Key legal/sunset traps documented:
  - **Closed/Sunset:** Amadeus Self-Service (sunset Jul 17, 2026), Kiwi Tequila (closed May 2024), Rome2rio (closed/Omio B2B), Eventbrite global search (deprecated).
  - **No Free Public API (honest gaps, zero scraping):** Car rentals (CarTrawler/DiscoverCars/Booking Demand B2B only), RetailMeNot, CashbackMonitor, Slickdeals.
  - **License/Storage Traps Enforced in Code:** Open-Meteo free tier is **non-commercial only** (commercial mode defaults to US Gov public-domain NASA POWER); Unsplash requires **hotlink `photo.urls` + UTM attribution** (no local mirror); Wikimedia Commons allows local caching with CC0/CC-BY/PD attribution (`neverUseAsBookingUrl: true`); Travelpayouts Data API v3 is strictly `cached` / `indicative_lead` (never `live_bookable`); Xotelo rejected (unofficial TripAdvisor scraper); Foursquare ID-only caching caveat documented.
- **Implemented Behind `@tripbuilder/workers` Travel-Agent Interface:**
  - **Zero-key open adapters:** `fx-frankfurter.ts` (MIT/ECB), `weather-climate.ts` (NASA POWER commercial-safe + gated Open-Meteo), `photos-wikimedia.ts` (CC0/CC-BY/PD strict filter + underscored non-photo/AI rejection), `places-wikivoyage-osm.ts` (Wikivoyage `identity_only` zero prices + Nominatim geocoder with serialized `>=1100ms` limiter), `rail-amtrak-mobility.ts` (Amtrak GTFS/Mobility + non-SLA DB `transport.rest` schedules, zero fabricated fares).
  - **Key-gated fail-closed adapters (`portal_gated` when env var unset — zero faked access):** `flights-travelpayouts.ts` (`TRAVELPAYOUTS_API_TOKEN`), `events-ticketmaster.ts` (`TICKETMASTER_API_KEY`, serialized `>=200ms` limiter), `photos-unsplash.ts` (`UNSPLASH_ACCESS_KEY`, `hotlinkOnly: true`).
  - **Shared HTTP safety (`http-safety.ts`):** `assertSafeHttpsBaseUrl` (HTTPS + host allowlist preventing SSRF/credential leak), `withDefaultTimeout` (`15s` `AbortSignal.timeout`), promise-queue `SerialRateLimiter`.
  - **6-Tool Read-Only `TravelDataGovernor` (`travel-governor.ts`):** `searchCached`, `refresh` (`REFUSED` on `REFRESH_PAUSED | budget | 429`), `getRows`, `forumCandidates` (zero prices), `photoCandidates` (strict license + Unsplash UTM/hotlink check), `status`; normalized `providerKey` cooldown tracking + empty-row negative caching.
  - Updated names-only `src/.env.example` (`21` keys, `0` credentials).
- **Tiny 4-Call Live Read-Only Smoke Test (`node src/scripts/smoke_free_apis.mjs`, 4/4 `200 ok`, zero keys/scraping):**
  - `frankfurter`: `200 ok` (`125ms`) · MIT/ECB `2026-12-15` · `USD->EUR 0.93171, GBP 0.7797, JPY 162.04`
  - `nasa_power`: `200 ok` (`426ms`) · US Gov PD · Lisbon `38.72,-9.14` · Jan `18.07/4.71°C`, Jul `32.37/15.03°C`, Ann `1.48 mm/d`
  - `wikimedia_commons`: `200 ok` (`476ms`) · `CC BY-SA 3.0` · 3 qualified real photos (`File:20101024 Acropolis panoramic view...`, artist `Ggia`, `localCacheAllowed: true`, `neverUseAsBookingUrl: true`)
  - `wikivoyage`: `200 ok` (`162ms`) · `CC BY-SA 4.0` · 3 `identity_only` (`Lisbon`, `Greater Lisbon`, `Lisbon/Belém`), `priceCents: null`
- **Independent Audit (`code-reviewer` + `security-auditor`, `flash`, verifier != builder):** Caught and fixed 1 CRITICAL (cooldown provider-key normalization), 1 HIGH (SSRF `baseUrl` host allowlist), 4 WARNING (empty-row negative cache, Ticketmaster `endDateTime` cache key, underscored Wikimedia filename regex, stale-cache preservation on pause/cooldown), 4 MEDIUM (15s timeout, serialized rate limiters, HTTPS `thumbUrl`, governor Unsplash UTM check) + 5 new regression tests.
- **Full Verification Gates (`EXIT=0`):** `.env.example` `21` keys clean · `build:vercel` **6/6** (Next.js 9/9 routes in `2.1s`) · `typecheck` **0 errors** · `npm run test` **66/66 PASS** (`solver` 25, `truth` 10, `ui` 6, `workers` 25) · `scripts/verify/run_all.py` **8/8 PASS** · secret scan **163 files, 0 hits**.

---

## [2026-12-15 20:04:00 EST] Pre-Vercel Backlog, Robbie UX Cleanup & Visual-QA Loop Milestone — `known-good-2026-12-15-pre-vercel`

- **Rollback Tags:** `known-good-2026-12-15-free-apis` (`20cec6d`), `known-good-2026-12-15-ux` (`4dd9b7b`), `known-good-2026-12-15` (`bbecc0e`).
- **Master Backlog & Parked Jacob Decisions:** Created `docs/PRE_VERCEL_BACKLOG.md` tracking all P0/P1/P2 items with owner, independent verifier (`verifier != builder`), acceptance tests, and evidence. All safely automatable P0 & P1 items are **DONE**; strictly parked 5 Jacob-only decisions (`J1` repo name/push, `J2` Preview vs Prod target, `J3` Neon region/free confirm, `J4` optional API signups/keys, `J5` any spend / unpausing `REFRESH_PAUSED`).
- **Permanent Visual-QA Agent Loop (`eng-agent-suite` now 11 agents):** Added permanent `visual-qa-inspector` (read-only) + `ui-ux-designer` + orchestrator **Recipe G** (max 2 fix cycles → escalate), plus deterministic zero-quota headless Chrome CDP capture harness `src/scripts/visual_qa_capture.mjs`.
- **Sample Trip Report (`/trips/lisbon-athens-summer-2027`) Cleanup & Visual-QA Evidence:**
  - Fixed all 9 BEFORE desktop/390px rough edges: static mobile `.tbp-header`, `scroll-margin-top: 84px`, responsive stacked `.ledger-table` (zero `Net USD` clipping at 390px), typographic `−$` minus, non-duplicate `$0`-credit hotel stacks, AA disabled `"4 nights"` pill (`13.36:1`), dynamic Partial Total item count/list in `.totalbar`, non-duplicated excursion titles + `✓ On`/`Off`, uniform `.actions` grid, `role="alert"` invalid Plan Code.
  - **Visual-QA Report (`docs/visual-qa/2026-12-15/REPORT.md`):** **PASS** across **10** desktop (`1280x800`) + mobile (`390x844`) captures (`/`, `/explore`, `/trips/lisbon-athens-summer-2027`; empty, error, results, toggles, sticky) — **`0` defects**, **`0px` overflow**, **`0` console errors**. Independent `ux-accessibility-checker`: **PASS** (`0 CRITICAL`).
- **P0 Web Deployment Hardening, DB Rollback Proof & P1 Solver Brute-Force Parity:**
  - Added `GET /api/health` (`200`, `Cache-Control: no-store`, zero secrets), custom `not-found.tsx` (404) & `error.tsx` (500, zero stack traces), bounded sliding-window rate limiter (`src/apps/web/src/lib/rate-limit.ts`: 30/min `/api/solve`, 20/min `/api/snapshots`, 60/min `/api/destinations`), global CSP + HSTS + `Permissions-Policy` in `next.config.ts`, OpenGraph/Twitter meta in `layout.tsx`, and `src/docs/LEGAL_PRIVACY_A11Y.md`.
  - Added Postgres 16 rollback scripts (`001_core_schema.down.sql`, `002_validation_tables.down.sql`) + idempotent `seed_sample.sql`; executed full scratch-DB proof (`tripbuilder_mig_test`): up → 2× idempotent seed → `v_aligned_summer_destinations` returned only `medellin` → `chk_gap_vs_value` rejected bad gap → down left `0` tables → scratch DB dropped.
  - Added exhaustive 130-route brute-force exactness parity test in `packages/solver/src/__tests__/dag-dp.test.ts` (`solveDagDp` matches brute-force optimum within `1e-6`).
- **Independent Security Verifier (`security-auditor`, `flash`, verifier != builder):** **PASS** (`0 CRITICAL / 0 HIGH`).
- **Full Verification Gates (`EXIT=0`):** `build:vercel` **6/6** · `typecheck` **0 errors** · `npm run test` **67/67 PASS** (`solver` 26, `truth` 10, `ui` 6, `workers` 25) · `scripts/verify/run_all.py` **8/8 PASS** · live `GET /api/health` `200` + CSP/HSTS/XFO · secret scan **188 files, 0 hits**.


---

## 2026-12-15 — Token-Economy Automation Pass (`known-good-2026-12-15-token-economy`)

- **DONE:**
  1. Switched all 4 test packages (`solver`, `truth`, `ui`, `workers`) to `node --test --test-reporter=dot` (kept `test:verbose` fallback). Verified `npm.cmd run test` exits `0` in **867 bytes** (down from ~25 KB TAP output, ~96.5% smaller).
  2. Added `--quiet` / `CI_QUIET=1` mode to `src/scripts/verify/run_all.py`: prints 1 line on pass (`ALL VERIFICATION GATES PASSED (8/8).`, **38 bytes**), full stdout/stderr on failure.
  3. Added `.gitattributes` (LF normalization) + `git config --local core.safecrlf false` to silence repetitive Windows CRLF warnings.
  4. Updated `GEMINI.md` and global plugin `eng-agent-suite/rules/AGENTS.md` to enforce `Model: "flash"` default for routine specialists, direct execution for 1–3 file edits, targeted single-workspace iteration, and post-tag `/compact` reminders.
  5. Trimmed all 11 agent `description` fields in `eng-agent-suite/agents/*.md` to 1 crisp sentence each (`1,243` total chars across all 11 agents).
- **VERIFICATION EVIDENCE:**
  - `npm.cmd run test` -> exit `0` (`867` bytes, all 4 workspaces green)
  - `python scripts/verify/run_all.py --quiet` -> exit `0` (`ALL VERIFICATION GATES PASSED (8/8).`, `38` bytes)
  - Agent frontmatter check -> `AGENTS_OK count=11 total_desc_chars=1243`
- **ROLLBACK TAG:** `known-good-2026-12-15-token-economy` (prior tag: `known-good-2026-12-15-pre-vercel`)

---

## 2026-12-15 20:36 EST — Photo Integration + Local Image Cache (`known-good-2026-12-15-photo-cache`)

- **DONE:**
  - Captured Robbie `390x844` mobile reference screenshots (6 views: hero, stops/hotels, excursions, transport, breakdown/sticky, extensions; 25 imgs, 0 broken, 0px overflow) in `docs/visual-qa/robbie-mobile-reference/` + `REPORT.md`.
  - Built cache-first local image library in `src/apps/web/public/images/cache/{cities,excursions}/` + `manifest.json` (`114/114` entities cached: `110/110` cities + `4/4` excursions; `14` static-example baseline + `100` Wikimedia Commons CC/PD batch-verified; `114` unique SHA-256 hashes, `0` duplicates, `25.1 MB` total; zero AI imagery, zero Instagram/TikTok, zero Wikipedia photo-page links).
  - Integrated cached local photos directly into `RobbieTripView` (`4:3` stop cards + `16:10` excursion cards with experience captions, explicit width/height, lazy loading) and `DestinationsGridView` (`16:10` city cards + detail sheet hero photo + honest named-gap fallback); expanded `isLocalOfflinePhoto` to allow `/images/cache/` safely with path-traversal rejection.
  - Added `src/scripts/capture_robbie_mobile_ref.mjs`, `src/scripts/build_image_cache.mjs`, `src/scripts/audit_photo_cache.mjs`, and `src/apps/web/src/lib/photo-manifest.ts`.
- **VERIFICATION EVIDENCE:**
  - `node src/scripts/audit_photo_cache.mjs`: PASS (`110/110` `/explore` + `6/6` `/trips/lisbon-athens-summer-2027` on desktop & `390x844`; `0` broken, `0` duplicates, `0` remote `http(s)://` srcs, `0px` overflow).
  - `node src/scripts/visual_qa_capture.mjs` (`2026-12-15-photo`): **PASS** (`10/10` captures, `0` defects, sticky bar `41–85px`, `0px` overflow, `0` console errors).
  - `npm.cmd run typecheck` + `npm.cmd run test` + `npm.cmd run build --workspace=@tripbuilder/web`: exit `0`.
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8).`
- **RISK / NEXT:** Local repo only (no remote/push/deploy); `REFRESH_PAUSED=true`; awaiting Jacob decisions for GitHub/Neon/Vercel/API signups.

---

## 2026-12-15 20:46 EST — Hybrid Dream Pipeline (`known-good-2026-12-15-hybrid-dream-pipeline`)

- **DONE:**
  - Implemented lightweight LLM intent parser (`src/packages/workers/src/dream-intent-parser.ts`) targeting `gemini-2.5-flash-lite` (`GEMINI_API_KEY` + `DREAM_LLM_ENABLED=true`) with automatic deterministic zero-key NL fallback (`parseDreamIntentDeterministic`). Never invents prices.
  - Implemented key-gated LiteAPI / Nuitée Connect live hotel adapter (`src/packages/workers/src/adapters/hotels-liteapi.ts`) honoring `LITEAPI_API_KEY`, `REFRESH_PAUSED`, `429` cooldowns, `expiresAt`, and payable-at-property fee disclosure.
  - Implemented curated ToS-clean `AllowlistDealScout` (`src/packages/workers/src/adapters/allowlist-deal-scout.ts`) for public RSS deal feeds & open guides; explicitly blocks Google Flights, Booking.com, Expedia, Kayak, Airbnb, Skyscanner, TripAdvisor, Instagram, TikTok; stamps every lead `cached` + `indicative_lead`.
  - Wired `parseDreamIntent` + `providerStatus` into `POST /api/solve` (`src/apps/web/src/app/api/solve/route.ts`) and documented `DREAM_LLM_ENABLED` / `GEMINI_API_KEY` in `src/.env.example` (names only, zero secrets).
- **VERIFICATION EVIDENCE:**
  - `npm.cmd run test`: PASS (all workspaces + 4 new `hybrid-dream-pipeline.test.ts` tests).
  - `npm.cmd run typecheck` + `npm.cmd run build --workspace=@tripbuilder/web` (2.9s): exit `0`.
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8).`
- **BLOCKED / JACOB-ONLY:** API key signups (`GEMINI_API_KEY`, `DUFFEL_API_KEY`, `LITEAPI_API_KEY`, `TRAVELPAYOUTS_API_TOKEN`) require Jacob to sign up personally and add keys to `.env.local` / Vercel; agent never creates accounts or credentials. `REFRESH_PAUSED=true` remains active.

---

## 2026-12-15 20:50 EST — Sourcing Archive Verification & Matrix/ADR Delta Sync

- **VERIFIED READABILITY (`docs/sourcing/`):** `10/10` files readable, `0` blocked (`9/10` had Windows `Zone.Identifier` ADS from transfer; none blocked read). Read index (`README.md`) + `TRAVEL_APIS.md` + `FREE_LIVE_APIS.md` on demand only (lean token use).
- **UPDATED:**
  - `src/docs/FREE_API_MATRIX.md`: added Duffel §2.5(d) metasearch ban (booking/verification apps only, not comparison grid), Skyscanner `>=100k MAU` gate, Travelpayouts Live/Kiwi `>=50k MAU` gate, GetYourGuide `>=100k` visits + anti-cache rule, Nuitee/LiteAPI as sole free live no-MAU hotel API + Price Index `$0.05/$0.02` discrepancy note, Hotelbeds Cache prod path, TripAdvisor Content Aug 31 2026 retirement, Thorn Tree closure, and Google/Booking outbound-only + RapidAPI/SerpApi/SearchApi prototype-only scraper boundary.
  - `src/docs/DECISIONS.md`: added `ADR-007` locking the non-retry dead-end ledger and sourcing archive policy.
- **PRIVACY NOTE:** Left `docs/sourcing/` untracked in git because `docs/sourcing/TRAVEL_APIS.md` contains an account ID (`822549`); all committed docs remain 100% personal-data-free.
- **GATES:** `python scripts/verify/run_all.py --quiet` -> `ALL VERIFICATION GATES PASSED (8/8).`

---

## 2026-12-15 20:53 EST — Real Explore 110 Dataset + Curated WebP Cache (`known-good-2026-12-15-explore110-real`)

- **DONE:**
  - Verified `data/100-destinations-2027.zip` (`33,067,709` bytes, `ZoneId=YES`, readable), unzipped to gitignored `data/explore110/`.
  - Parsed `DATA`, `SUMMER`, and `RAW` deterministically via `src/scripts/import_explore110.mjs` into `src/apps/web/src/lib/explore110-data.json`: **110 cities**, **94 priced**, **16 unpriced**, **1,526 underlying price rows**, **17 same-date aligned** (Cheapest: Medellín `$1,107` Aug 10; median `$1,604`).
  - Cached all **110/110** curated real Wikimedia WebP city images into `src/apps/web/public/images/cache/explore110/` (with CP437/diacritic filename normalization), replaced superseded `cities/` JPEGs (`10.29 MB` total for all 114 entities vs 25.1 MB prior), and updated `manifest.json` (`114/114` cached, `114` unique SHA-256 hashes, `0` duplicates, `0` gaps).
- **VERIFICATION EVIDENCE:**
  - `node src/scripts/audit_photo_cache.mjs`: **PASS** (`/explore` `110/110` + `/trips/lisbon-athens-summer-2027` `6/6` desktop & `390x844`; `0` broken, `0` duplicates, `0` remote, `0px` overflow).
  - `node src/scripts/visual_qa_capture.mjs` (`2026-12-15-explore110`): **PASS** (`10/10` captures, `0` defects).
  - `npm.cmd run test` + `npm.cmd run typecheck` + `next build` (3.3s) + `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---

## 2026-12-15 20:57 EST — Dynamic Explore 110 Route Generation & Live Hybrid Solver Test (`known-good-2026-12-15-dynamic-route-gen`)

- **DONE:**
  - Built `src/apps/web/src/lib/explore110-route-builder.ts` (`buildExplore110DynamicRoute`) to construct real-data-grounded `@tripbuilder/solver` `SolverGraph` + `TripSpec` instances directly from `explore110-data.json` guided by `ParsedDreamIntent` (with canonical Lisbon–Athens June graph preserved for parity).
  - Wired dynamic route generation + `routeMeta` into `POST /api/solve` (`src/apps/web/src/app/api/solve/route.ts`).
- **LIVE PIPELINE BENCHMARK (4 prompts against real Explore 110 rows, `REFRESH_PAUSED=true`):**
  - `Americas (Medellin+Cartagena)`: HTTP `200`, `113ms`, `explore110_dynamic`, `alignedInGraph=6`, 4 Pareto options (`Medellín(7n)->Boston(3n) $1,615 estimate`).
  - `Asia (Tokyo+Kyoto)`: HTTP `200`, `31ms`, `explore110_dynamic`, `alignedInGraph=1`, 4 Pareto options (`Kyoto(5n)->Tokyo(5n)->Delhi & Agra(2n) $3,874 estimate`).
  - `Region-only (Europe)`: HTTP `200`, `25ms`, `explore110_dynamic`, `alignedInGraph=3`, 4 Pareto options (`Rome(4n)->Paris(4n)->Dubrovnik(2n) $2,844 estimate`).
  - `Canonical (Lisbon+Athens)`: HTTP `200`, `13ms`, `lisbon_athens_canonical`, 4 Pareto options (`Lisbon(4n)->Athens(4n) $3,373 estimate`).
- **OBSERVED REFINEMENT OPPORTUNITY:** Broad region matching (`Americas`, `Asia`) paired distant cities (`Medellín->Boston`, `Tokyo+Kyoto->Delhi & Agra`); next refinement should use real lat/lon distance filtering from `MAP_PINS` / coordinates to keep multi-stop routes geographically coherent.
- **GATES:** `npm.cmd run typecheck`, `npm.cmd run test`, `next build` (2.1s), `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---

## 2026-12-15 20:59 EST — Trip Documents Archive Unzip, Dedupe & Index (`docs/archive/`)

- **VERIFIED & EXTRACTED:** `data/trip-documents-archive.zip` (`2,059,774` bytes, `ZoneId=YES`, readable) -> unzipped to `docs/archive/` (`209/209` files readable, `0` blocked: `1` root PDF, `15` `research_notes/*.md`, `193` `trip-optimizer-prototype/*`).
- **GENERATED INDEX & DEDUPE:** `docs/archive/README.md` (read on demand only); exact SHA-256 dedupe confirmed all `9` `docs/sourcing/*.md` files are exact duplicates of `trip-optimizer-prototype/*.md`.
- **PRIVACY & DECISIONS:** Privacy scan flagged `9` files in raw archive with personal/account/balance patterns; added `docs/archive/` and `docs/sourcing/` to `.gitignore` and logged `ADR-008` in `src/docs/DECISIONS.md`.
- **GATES:** `python scripts/verify/run_all.py --quiet` -> `ALL VERIFICATION GATES PASSED (8/8).`

---

## 2026-12-15 21:02 EST — Sample Trip Hotel Photos (`known-good-2026-12-15-hotel-photos`)

- **DONE:**
  - Cached 6 open-licensed Wikimedia Commons photos for the Sample Trip Report hotels (`src/apps/web/public/images/cache/hotels/`, registered in `manifest.json`: `120/120` total cached entities, `120` unique SHA-256 hashes, `0` duplicates, `0` gaps, `10.65 MB` total).
  - Rendered crisp `4:3` hotel thumbnails (`96x72px` desktop, `72x54px` mobile, `loading="lazy"`, explicit `width`/`height`) in `RobbieTripView` (`src/packages/ui/src/components/RobbieTripView.tsx` + `robbie.css`), with honest neighborhood captions for boutique properties without Commons exterior photos and direct exterior caption for Hotel Grande Bretagne.
- **VERIFICATION EVIDENCE:**
  - `node src/scripts/audit_photo_cache.mjs`: **PASS** (`/trips/lisbon-athens-summer-2027` `12/12` imgs = 2 stops + 6 hotels + 4 excursions; `/explore` `110/110`; `0` broken, `0` duplicates, `0` remote, `0px` overflow on `1280x800` & `390x844`).
  - `npm.cmd run test` + `npm.cmd run typecheck` + `next build` (2.6s) + `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---

## 2026-12-15 21:14 EST — 53-Card Generic Catalog & Credit Constraints (`known-good-2026-12-15-card-catalog`)

- **DONE:**
  - Integrated `docs/cards/cards.json` (`53` distinct generic public cards: `17` verified-in-docs, `36` unverified flagged; zero personal balances/accounts) into `@tripbuilder/solver` (`src/packages/solver/src/catalog/cards-data.ts` + `card-catalog.ts`).
  - Implemented `searchCardCatalog`, `buildPaymentCreditsFromHeldCards`, and `evaluateHeldCardsSummary`: enforces `cadence` (calendar vs anniversary), `one_per_booking` (`combinableWith: 'none'`), `2+2` split-stay eligibility, `prepaid_required`, `min_nights`, `reversal_on_cancel`, and strict contingency quarantine (**unverified cards and stacking/enrollment/prepaid credits are ALWAYS marked `contingent: true` and never netted into `totalCommittedCreditsCents` or headline totals**), plus earn, lounge, baggage, transfer-partner, and eraser perks.
  - Added searchable 53-card typeahead + user-entered balance, anniversary month, and enrollment controls to `DreamFlowWizard` (`src/packages/ui/src/components/DreamFlowWizard.tsx`, wired from `src/apps/web/src/app/page.tsx`) and returned `cardRoutingSummary` from `POST /api/solve`.
- **VERIFICATION EVIDENCE:**
  - `npm.cmd run test`: PASS (all workspaces + 3 new `card-catalog.test.ts` tests verifying 53/17/36 counts, typeahead search, and `totalCommittedCreditsCents === 0` for unverified cards).
  - `npm.cmd run typecheck` + `next build` (2.5s) + `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---

## 2026-12-15 21:22 EST — Muse-Parity Explore 110 City Detail Report (`known-good-2026-12-15-explore110-city-report`)

- **DONE:**
  - Checked Muse URL (`https://muse.ai/s/100-destinations-2027-...`): Muse renders inside a cross-site `metaaiusercontent.com` iframe blocked by browser sandbox, so inspected the exact local `data/explore110/100-destinations-2027/index.html` (`openDest()`) source instead.
  - Extended `src/scripts/import_explore110.mjs` to generate `src/apps/web/src/lib/explore110-details.json` (`695 KB` across all 110 cities: 6 sampled summer dates with real flights & top 4 hotels, up to 10 curated excursions per city, neighborhood, entry requirements, local traps, and reference bands) and exposed `GET /api/destinations/[id]`.
  - Reconstructed the full Muse-parity city detail report in `DestinationsGridView.tsx` + `five-cities.css`: editorial hero, route pills, entry pill, section jump nav, freshness banner, `16:10` cached WebP hero photo, stay-length (`5/7/10/14n`) toggle, interactive 6-date matrix, flight + selectable hotel cards, toggleable excursions with separate advisory subtotal, day-by-day outline, traps + outbound Google Flights/Booking links, and compact sticky footer.
- **VERIFICATION EVIDENCE:**
  - Live `GET /api/destinations/medellin` & `/api/destinations/lisbon`: HTTP `200`, 6 sample slots + excursions returned.
  - `npm.cmd run test` + `npm.cmd run typecheck` + `next build` (2.8s) + `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---

## 2026-12-15 21:24 EST — Clean Airbnb-Inspired Theme Polish (`known-good-2026-12-15-airbnb-theme`)

- **DONE:**
  - Updated `src/packages/ui/src/tokens/five-cities.css` and `src/packages/ui/src/tokens/robbie.css` to a unified, calmer Airbnb-inspired palette: crisp `#FFFFFF` canvas, `#222222` charcoal ink, `#5E5E5E` slate muted (`6.4:1` AA), `#EBEBEB` whisper hairlines, `#D70466` coral-rose accent (`5.7:1` AA), charcoal `#222222` active filter pills, neutral `#F7F7F7` freshness banners (replacing busy yellow/teal clash), and matching neutral dark mode (`#121212` / `#1C1C1C`).
- **VERIFICATION EVIDENCE:**
  - `node src/scripts/visual_qa_capture.mjs` (`2026-12-15-airbnb-theme`): **PASS** (`10/10` captures, `0` defects, `0px` overflow, `0` console errors across desktop `1280x800` & mobile `390x844`).
  - `npm.cmd run test` + `next build` (2.6s) + `python scripts/verify/run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8).`): exit `0`.

---
## 2026-12-15T21:33:00-05:00 — Explore 110 Excursion Photos + City View Pill Cleanup
- **DONE:**
  - Copied all 220 curated WebP sprite strips (`110` in `assets/thumbs/`, `4.82 MB` + `110` in `assets/exc/`, `14.86 MB`) from `data/explore110/100-destinations-2027/` into `src/apps/web/public/images/cache/explore110-sprites/{thumbs,exc}/`.
  - Updated `src/scripts/import_explore110.mjs` to parse `PH`, `EXC_EXTRA`, `ATLAS_FILES`, and `PHOTO_BLOCK` (`47` quarantined wrong-place tiles withheld) and emit `photo` sprite descriptors on `1,000/1,022` excursions (`761` actual place + `239` illustrative neighborhood/food/venue; `22` honest withheld gaps) in `src/apps/web/src/lib/explore110-details.json`, while preserving all `120/120` manifest entries (`110` cities + `4` sample excursions + `6` sample hotels).
  - Updated `src/packages/ui/src/types.ts`, `src/packages/ui/src/components/DestinationsGridView.tsx`, and `src/packages/ui/src/tokens/five-cities.css`:
    - Rendered `4:3` (`108×81px` desktop / `84×63px` mobile) local WebP sprite thumbnails on every Explore 110 excursion card with `Actual place` vs `Illustrative city view` label & creator/license attribution.
    - Fixed `.fc-shell button` / `button[aria-pressed="true"]` CSS selector leak that turned selected date/hotel/excursion cards into dark blocks.
    - Replaced stacked oval pills in the city sheet header with a clean inline metadata strip (`.fc-route-meta`), neutral entry callout (`.fc-entry-note`), borderless Airbnb-style section tabs (`.fc-tab-btn`), and a segmented stay-length control (`.fc-seg-btn`).
- **EVIDENCE:**
  - `npm.cmd run typecheck` (6/6 workspaces): PASS
  - `npm.cmd run test` (solver/truth/ui/workers): PASS
  - `npm.cmd run build --workspace=@tripbuilder/web`: PASS (2.7s)
  - `python src/scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8).`
  - `node src/scripts/visual_qa_capture.mjs`: `VISUAL_QA_DONE: verdict=PASS captures=10 defects=0`
  - Live smoke check: `GET /api/destinations/london` -> `10/10` excursions with photos; `GET /images/cache/explore110-sprites/thumbs/d026.webp` -> HTTP `200` (`42,952` bytes).
- **TAG:** `known-good-2026-12-15-excursion-photos-pills`

---
## 2026-12-15T21:44:00-05:00 — Muse-Parity + Sleek Airbnb Explore 110 City View Redesign
- **DONE:**
  - Dispatched `ui-ux-designer` (`Model: inherit`) to redesign the Explore 110 City Detail Report sheet ([DestinationsGridView.tsx](file:///C:/Users/isaac/TripBuilderPort/src/packages/ui/src/components/DestinationsGridView.tsx), [five-cities.css](file:///C:/Users/isaac/TripBuilderPort/src/packages/ui/src/tokens/five-cities.css)) following the original Muse `openDest()` progressive-disclosure blueprint with our clean Airbnb palette (`#FFFFFF`, `#222222`, `#5E5E5E`, `#EBEBEB`, `#D70466`).
  - Added sticky frosted top bar + frosted bottom total bar (`backdrop-filter: blur(12px)`), prominent `16:10` hero photo directly under the lede, single centered row of 3 airy metadata pills + compact neutral entry pill, horizontal underline Jump Nav that auto-opens target folds, Stay-length (`5n/7n/10n/14n`) + Split-cost (`1 person`–`4 ways` with live `≈ $X / person`) segmented controls, and 5 Muse-style `<details class="fc-fold">` accordions with live 1-line subtitles (Stays & Excursions open by default with first 4 excursions + `"Show all N excursions"` toggle; 6 Dates, Day-by-day, Entry & traps collapsed).
  - Independent `visual-qa-inspector` caught 1 P1 + 2 P2 mobile/a11y polish items (`16px` outbound link targets, mobile jump-nav mid-word clip, `38px` segmented buttons); fixed all 3 in `five-cities.css` and re-verified (`Cycle 2: PASS, 0 defects`).
- **EVIDENCE:**
  - `npm.cmd run typecheck` (6/6), `npm.cmd run test`, `npm.cmd run build --workspace=@tripbuilder/web` (2.4s): **PASS**
  - `python src/scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8).`
  - `node src/scripts/visual_qa_capture.mjs`: `VISUAL_QA_DONE: verdict=PASS captures=10 defects=0`
  - Independent `visual-qa-inspector` Cycle 2 (`1280x800` + `390x844`): **VERDICT: PASS** (`0` P0/P1/P2 defects, `0px` doc/sheet overflow, `0` console errors, `9/9` 4:3 excursion sprites HTTP `200`/`304`, `h=40–44px` touch targets).
- **TAG:** `known-good-2026-12-15-muse-airbnb-city-view`

---

## 2026-12-15 22:13 EST — Explore 110 Unified City Map, Hotel Photos, Muse Parity & Dark Slate Mode (`known-good-2026-12-16-city-map-dark-slate`)
- **DONE:**
  - **Data Extraction (`tdd-engineer`):** Updated `src/scripts/import_explore110.mjs` & `src/packages/ui/src/types.ts`, regenerated `src/apps/web/src/lib/explore110-details.json` with `110/110` city anchors (`DEST_GEO`), `108/110` verified neighborhood views (`hoodPhoto`), `6` exact named hotel photos, `9` verified hotel coords, `288` excursion coords (`MAP_PINS.exc`), `77` excursion trap flags (`isTrap`), and `nonhotelDailyUsd`. Photo manifest preserved at `120/120` unique hashes.
  - **UI/UX & Unified Map (`ui-ux-designer`):** Built `src/packages/ui/src/components/CityMap.tsx` (Leaflet + key-free OpenStreetMap tiles with light/dark slate CSS styling, dual hotel `H1..` & excursion `1..` pins synced with selection/ticks, `All / Hotels / Excursions` filter pills, `ResizeObserver`, collapsible Map list with Google Maps search links for unpinned items). Upgraded hotel cards to `184×138px` desktop / `96×72px` mobile (`4:3`) matching excursion thumbnails, with honest `"Hotel photo"` vs `"Neighborhood view"` (`"Area view"` on mobile) labels. Added Muse-parity excursion checkboxes, live subtotal/delta, `↩ Undo`, `Reset picks`, collapsible tourist traps toggle, day-by-day `1/2 sights` pace toggle, quarantined `Breakdown & export` (CSV + Print/PDF + outbound live checks), and `Nearby cities to combine` scout.
  - **Dark Slate Theme Toggle:** Added `☾ Dark / ☀ Light` toggle in `src/apps/web/src/components/PrimaryNav.tsx` and tuned `robbie.css` + `five-cities.css` dark tokens to Muse deep navy-slate (`#0f1722` bg / `#16202e` cards) across `/`, `/explore`, and `/trips/lisbon-athens-summer-2027`.
  - **Independent QA & Review (`code-reviewer` + `visual-qa-inspector`):** Fixed `code-reviewer` P1 (excursion prices already for 2; removed `× 2` & `/pp`), switched from CARTO (API-key watermark tiles caught in Cycle 1) to key-free OSM tiles, fixed mobile hotel badge clipping, and bumped Leaflet zoom buttons to `40×40px`. Cycle 2 `visual-qa-inspector`: **VERDICT: PASS** (`docs/visual-qa/2026-12-16-city-map/cycle2/`, `0px` overflow, `0` console errors, real OSM street tiles in light + dark mode).
  - **Vercel Build & Gates:** `npm.cmd run build:vercel` EXIT 0, `npm.cmd run test` EXIT 0, `python scripts/verify/run_all.py --quiet` -> `ALL VERIFICATION GATES PASSED (8/8).`
- **ACTIVE SERVERS:** Portable Postgres 16.11 (`127.0.0.1:5432`, `task-318`), Next.js 15.5.29 (`http://127.0.0.1:3000`, `task-1499`, `REFRESH_PAUSED=true`).
- **NEXT / PARKED (Jacob-only):** Private GitHub remote URL + push, Vercel Hobby import (`Root Directory: src/apps/web`, `REFRESH_PAUSED=true`), optional Neon Postgres `DATABASE_URL` / API keys.

---

## 2026-12-15 22:18 EST — Dev-Only Disclaimers Gating for Production Deploy (`known-good-2026-12-16-prod-disclaimers`)
- **DONE:** Gated verbose dev/audit disclaimers (`REFRESH_PAUSED=true`, extrapolation formula banner, `Quarantined Modeled Output` banner, and internal `"quarantined"` jargon) behind `NEXT_PUBLIC_SHOW_DEV_DISCLAIMERS` (defaults to `true` in `npm run dev` / `NODE_ENV=development`, `false` in production/Vercel builds) across `DestinationsGridView.tsx`, `DreamFlowWizard.tsx`, and `RobbieTripView.tsx`, plus documented in `src/.env.example`. All truth math invariants and concise live-recheck notices remain intact.
- **VERIFICATION:** `npm.cmd run build:vercel` EXIT 0, `npm.cmd run test` EXIT 0, `python scripts/verify/run_all.py --quiet` -> `ALL VERIFICATION GATES PASSED (8/8).`

## 2026-12-16 Dark default + Dream LLM tuning
DONE: dark default (tag known-good-2026-12-16-dark-default); LLM timeout 240s, maxOutputTokens 16384, model gemini-4-hydrogen. build/test/8 gates green.
RISK: gemini-4-hydrogen times out >240s live; fallback parser active. NEXT: pick fast model via DREAM_LLM_MODEL.

## 2026-12-16 — Option 2 v4 Tiered Price Cache (003) + Utility v3 & Bradley-Terry Calibration
- **DONE:**
  - Audited 3 Google Drive plans (`TripBuilderPort*`); recorded repo-alignment modifications in `docs/plans/PLAN_AUDIT_NOTES.md` (skipped superseded v1 cache draft).
  - **Track A (Tiered Price Cache `003`):** Added `003_tiered_price_cache.sql` (+ `'provider_cooldown'` gap reason), `003_tiered_price_cache.down.sql`, `003_roles_and_grants.template.sql`, hardened `src/packages/db/src/pool.ts` (`max: 2` on `VERCEL`, `withClient`, cold-start 1-retry, `closePool`, zero `pg.types` mutation), `src/packages/db/src/tiered-cache.ts` (13 Bookable/Modeled batch read/upsert/gap/cooldown/Stage 0 functions with per-`stops_bucket` Pareto & top-3+top-2 Edit-card hotel guarantees), DB-backed cooldowns & Stage 0/2a->2b helpers in `@tripbuilder/workers`, hardened `/api/refresh/status` (rate limit + 5s `AbortSignal` + redacted degraded fallback), and `src/scripts/db/prune_expired_cache.mjs`.
  - **Track B (Utility v3 & Calibration):** Added pure-TS `utility-v3.ts` (multi-stream Food/Sights/Beach, Day 1–3 normalized Weibull, hotel amenity uplift + unnetted verified perks, 7-entry mode/cabin friction + schedule traps, arc-additive Day-1 jet lag, pairwise contrast), wired version-flagged `utilityVersion: 'v2' | 'v3'` (default `'v2'`) into `dag-dp.ts` & `/api/solve`, added `pareto-frontier.ts` (9-alpha + 1-pass chordal refinement + canonical dedup + soft budget) and `elicitation-v3.ts` (5D online Gaussian posterior), plus pure-Python 3.12 `src/scripts/calibrate/calibrate_bradley_terry.py`.
- **EVIDENCE:**
  - Live PG16 (`127.0.0.1:5432/tripbuilder`): `003 up -> down -> up` PASS; 13/13 `@tripbuilder/db` integration tests PASS (`web_api_user` role/grants/gap-DELETE, `23514` CHECKs, 50k-row `EXPLAIN` flight `0.150ms` / hotel `0.233ms` Index Scan, PG16 HOT updates `158 -> 250`); `prune_expired_cache.mjs --reindex-brin` PASS (`38.38 MB`).
  - Post-review full verification: `typecheck` exit 0, `build:vercel` exit 0, `npm run test` exit 0 (all workspaces), `calibrate_bradley_terry.py smoke-test` exit 0 (max WTP error `9.6%` <= 15%, CV log-loss `0.4246` < 0.45), `python scripts/verify/run_all.py --quiet` `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer` PASS (0 P0/P1) & `security-auditor` findings remediated (rate limit + error redaction on `/api/refresh/status`, booking-year/`endDate > startDate` + weight re-normalization on `/api/solve`).
- **TAG:** `known-good-2026-12-16-cache-and-utility-v3` (local `main`; not pushed yet).
- **RISK / NEXT:** Production Neon provisioning (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `003_roles_and_grants.template.sql`) remains a Jacob-only step; `REFRESH_PAUSED=true` stays enforced.

## 2026-12-16 10:18 EST — Dream Builder Explore-110 UI Parity & Active Chip Specificity Fix
- **DONE:**
  - Redesigned `DreamFlowWizard.tsx` + `five-cities.css` to mirror Explore 110's Dark Slate / Light aesthetic across desktop (`1280x800`) and mobile (`390x844`): left-aligned section headers with kickers, numbered `01`–`05` quick tradeoff rows with `.fc-chip` active styling, selectable Top 5 Date Ranges grid (`aria-pressed`), structured Worth Deciding rows with tabular-nums metric pills, 2-column Pareto Frontier comparison cards (`#1` highlighted, stop-chain pills, `Give-up:` footer), 2-column Extension Scout cards with `formatSignedUsd` (fixing `+-$20`), clean `Plan Code (Share / Reload)` utility bar, 2-row 390px mobile nav, and `.fc-sticky` bottom summary bar.
  - Scoped `.gap` in `robbie.css` to `.robbie-shell .gap, body.robbie-page .gap` to eliminate dashed-box CSS bleed into `.fc-badge.gap` across Dream Builder and Explore 110.
  - Wrapped `.fc-shell/.five-cities-page button:not(...)` reset in `:where(...)` in `five-cities.css` (caught by independent Cycle 1 visual QA) so `.fc-chip[aria-pressed="true"]` and `.fc-nights-group button[aria-pressed="true"]` win cleanly on both `/` and `/explore`.
  - Hid unfocused `.skip-link` with `opacity: 0; pointer-events: none` (restored on `:focus, :focus-visible`) to prevent visual ghosting while preserving WCAG 2.4.1 keyboard navigation.
- **EVIDENCE:**
  - Independent `visual-qa-inspector` Cycle 2 (`docs/visual-qa/2026-12-16-dream-builder/`): **PASS** (`0` defects, `overflowPx: 0`, `small: 0`, `clipped: 0`, `brokenImgs: 0`, `consoleErrors: 0` across 20 Dream Builder dark/light desktop/mobile states + 10 cross-route `/`, `/explore`, `/trips/lisbon-athens-summer-2027` captures).
  - Full verification after final edit: `npm.cmd run build:vercel` EXIT 0, `npm.cmd run typecheck` EXIT 0 (6 workspaces), `npm.cmd run test` EXIT 0 (144 tests across `db`/`solver`/`truth`/`ui`/`workers`), `python scripts/verify/run_all.py --quiet` -> `ALL VERIFICATION GATES PASSED (8/8).`
- **TAG & PUSH:** `known-good-2026-12-16-dream-ui-parity` — pushed `main` + tags to `origin` (`https://github.com/cob-eng/Trip_Builder.git`).

## 2026-12-16 10:39 EST — Production Neon Postgres Connected & Migrated (001–003)
- **DONE:**
  - Verified Neon Postgres env vars (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`) linked to Vercel `trip-builder` (`production`, `preview`).
  - Added idempotent advisory-locked migration runner `src/scripts/db/migrate.mjs` (`npm run db:migrate`) wired into `build:vercel` (skips cleanly if no DB URL set; never logs credentials/URIs), plus added `.vercel/` to `.gitignore`.
  - Pushed `2ba046d` to `origin/main`, triggering Vercel production deploy `dpl_7X2mVkH9xMyyq8qCSYLpdtfdgz4E` (`READY`).
- **EVIDENCE:**
  - Local tests: no-op without DB (`exit 0`), PG16 run #1 (`3 newly applied, 3 total tracked, 13 public base tables`), PG16 run #2 (`0 newly applied`), `build:vercel` (`exit 0`), `typecheck` (`exit 0`), `test` (`exit 0`, 144 tests), `run_all.py --quiet` (`8/8 PASS`).
  - Vercel production build log (`dpl_7X2mVkH9xMyyq8qCSYLpdtfdgz4E`): `[db:migrate] applied 001_core_schema.sql`, `002_validation_tables.sql`, `003_tiered_price_cache.sql`, `ready (3 newly applied, 3 total tracked, 13 public base tables).`
  - Live `https://trip-builder-delta.vercel.app/api/refresh/status`: HTTP 200, `"degraded": false, "source": "database", "readOnly": true, "liveSpendTriggered": false`.
- **TAG:** `known-good-2026-12-16-neon-live`.

## 2026-12-16 10:47 EST — Dream LLM Speed/Thinking Fix + 6-Hourly Cache Pruner Workflow
- **DONE:**
  - **Dream LLM (`src/packages/workers/src/dream-intent-parser.ts`):** Added model-aware `thinkingConfig` minimization (`thinkingLevel: "MINIMAL", includeThoughts: false` on Gemini 3+/4+ with 1-time HTTP 400 `LOW` self-heal; `thinkingBudget: 0` on Gemini 2.5), strict `responseSchema` for all 11 intent fields, `thought: true` part exclusion, dynamic `DREAM_LLM_MODEL` / `DREAM_LLM_TIMEOUT_MS` (default `15_000`ms, down from `240_000`ms) / `DREAM_LLM_THINKING_LEVEL` / `DREAM_LLM_THINKING_BUDGET` env resolution, non-PII latency/token telemetry, and error redaction across all failure paths. Lowered `src/apps/web/vercel.json` `/api/solve` `maxDuration` from `300`s to `30`s and updated `src/.env.example`.
  - **6-Hourly Cache Pruner (`.github/workflows/prune-price-cache.yml` + `npm run db:prune`):** Added scheduled GitHub Actions workflow (`17 */6 * * *` 6-hourly prune + `37 4 * * 0` weekly `--reindex-brin` + `workflow_dispatch`), least-privilege `contents: read`, `cancel-in-progress: false`, and graceful notice-only skip when `DATABASE_URL_UNPOOLED` repo secret is not yet set.
- **EVIDENCE:**
  - Independent `code-reviewer`: **PASS** (0 P0/P1; both P2 notes applied and re-verified).
  - Local `npm.cmd run db:prune` (`ok: true`, `27.25 MB`), `build:vercel` (`exit 0`), `typecheck` (`exit 0`, 6 workspaces), `test` (`exit 0`, 144 tests including thinkingConfig/thought-filter/self-heal coverage), `run_all.py --quiet` (`ALL VERIFICATION GATES PASSED (8/8)`).
- **TAG:** `known-good-2026-12-16-dream-llm-and-pruner` (pushed to `origin`).

## 2026-12-16 10:55 EST — Live Dream LLM Verified Fast (3.29s on `gemini-4-hydrogen`) + Region Fix
- **DONE:**
  - Fixed Explore 110 region/country normalization in `src/apps/web/src/lib/explore110-route-builder.ts` (caught by live test: non-canonical LLM regions previously yielded empty `regionalPool` -> HTTP 500) and constrained `targetRegions` in `DREAM_INTENT_RESPONSE_SCHEMA` to the 5 Explore 110 regions (`df9ac15`).
  - Updated `buildThinkingConfig` in `src/packages/workers/src/dream-intent-parser.ts` to send `thinkingLevel: "LOW"` directly for Gemini 4 models (`gemini-4-hydrogen` supports `low|medium|high|xhigh`, defaulting to `high`, not `MINIMAL`) while keeping `MINIMAL` for Gemini 3.x and `thinkingBudget: 0` for Gemini 2.5 (`b810dd0`).
- **LIVE EVIDENCE (`dpl_8HP9GRb7V9zGn5UnPB8LYhHZ9HrH`, `READY`):**
  - `POST https://trip-builder-delta.vercel.app/api/solve` (`"10 nights in Japan for 2 travelers from LAX, focused on Kyoto food and temples plus Tokyo neighborhoods"`): **HTTP 200 in `3,290 ms`** (down from `>240,000 ms` timeout!), `parserMode: "llm_flash_lite"`, `modelUsed: "gemini-4-hydrogen"`, `fallbackReason: null`, `targetCities: ["Kyoto","Tokyo"]`, `targetRegions: ["Asia"]`, `originHint: "LAX"`, `paretoFrontier: 4` (`Best Overall Value: $3,624`).
- **TAG:** `known-good-2026-12-16-llm-live-fast` (pushed to `origin`).

---

## 2026-12-16 — Live Trip Report Mirror, Neon Cache Seeder & Advanced Mode Removal (`known-good-2026-12-16-live-trip-report`)

- **DONE:**
  - Built idempotent Postgres cache seeder (`src/scripts/db/seed-explore110-cache.mjs`, wired into `npm run db:seed-cache` and `build:vercel` with advisory lock `88421004` + URI redaction): seeds **110 cities, 1,022 curated excursions, and 1,648 verified cached price observations** (Explore 110 flights/hotels/excursions + Lisbon/Athens verified hotels & hop) cleanly into PostgreSQL / Neon Postgres.
  - Built DB-first + live-adapter-ready `src/apps/web/src/lib/live-trip-report-builder.ts` and updated `/api/solve` + `explore110-route-builder.ts`: queries Neon Postgres cache first (date & occupancy aware, strict 2h freshness guard for `'live'`, otherwise `'cached'`), optionally calls `LiteApiHotelsAdapter` when unpaused + keyed with full ISO-2 country mapping, maps Low (`value`) / Mid-Range (`mid`) / High (`luxury`) real named hotels without duplication, attaches curated excursions with local cached WebP photos, resolves verified gateway flights, and keeps genuinely uncached items as honest `'gap'` rows (zero fabricated prices).
  - Removed **Advanced Utility Mode** (`λ`/`μ`/`B` drawer, sliders, type field, and API override) from `DreamFlowWizard.tsx`, `types.ts`, and `/api/solve/route.ts`.
  - Mirrored the **Sample Trip Report (`RobbieTripView`) UI** on `/` (`DreamFlowWizard.tsx` + scoped `.robbie-shell` styles in `robbie.css`, Dark Slate default & Light theme, `44x44px` touch targets, sprite photo rendering for hotels & excursions, embedded interactive Low/Mid/High presets, excursion toggles, Truth Ledger, exports, and sticky `.totalbar`).
- **EVIDENCE:**
  - `npm run db:seed-cache` (local PG 16.11): seeded `110 cities, 1022 excursions, 1648 observations` (`rc1=0 rc2=0` idempotent).
  - `npm run typecheck`: `exit 0` (all 6 workspaces).
  - `npm run build:vercel`: `exit 0` (`db:migrate` + `db:seed-cache` + Next.js 15.5.29 production build).
  - `npm run test`: `exit 0` (`145` workspace tests across db/solver/truth/ui/workers).
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (Cycle 2, 0 P0/P1 blockers).
  - Independent `visual-qa-inspector` (`docs/visual-qa/2026-12-16-live-trip-report/REPORT.md`): **PASS** (Cycle 2, 0 CRITICAL / 0 HIGH / 0 MEDIUM defects across `1280x800` & `390x844` Dark/Light; `smallButtons: 0`, `0px` horizontal overflow, `0` broken images, `0` console/network errors; Low `$4,081` / Mid-Range `$4,643` / High `$5,457` + excursion toggle `$4,643 -> $4,679`).
- **BLOCKED / USER-ONLY:** Live real-time API refresh (`truthLabel: 'live'`) requires user-supplied provider API keys (`DUFFEL_API_KEY`, `LITEAPI_API_KEY`, `TRAVELPAYOUTS_API_TOKEN`) in Vercel + explicitly lifting `REFRESH_PAUSED=true`; until then, verified cached observations (`2026-12-15`) serve from Neon Postgres and uncached legs remain honestly marked `gap`.
- **ROLLBACK TAG:** `known-good-2026-12-16-live-trip-report` (prior: `known-good-2026-12-16-llm-live-fast`).

---

## 2026-12-16 — Option B Corridor Hops, Option A Live-Hop Plumbing & All 9 Dogfood Fixes (`known-good-2026-12-16-dogfood-fixes-and-hops`)

- **DONE:**
  - **Option B Official Corridor Hops (`official-corridor-hops.json` + `seed_explore110_cache_v2`):** Added 15 verified official rail & ferry corridors (bidirectional — Eurostar London↔Paris `$110`, Paris↔Amsterdam `$86`, Paris↔Brussels `$68`, Amsterdam↔Brussels `$71`; JR Shinkansen Tokyo↔Kyoto `$176`, Tokyo↔Osaka `$183`, Kyoto↔Osaka `$31`; CP Alfa Pendular Lisbon↔Porto `$76`; Trenitalia Frecciarossa Rome↔Florence `$118`, Milan `$203`, Venice `$193`; Renfe AVE Madrid↔Barcelona `$150`; Amtrak NY↔Boston `$116`; VIA Rail Toronto↔Montreal `$62`; Blue Star Ferries Athens↔Santorini `$103`). Batch-optimized `seed-explore110-cache.mjs` (`110` cities, `1,022` excursions, `1,678` cached price observations) and wired `live-trip-report-builder.ts` to read corridor hops + `flight_arc_cache`.
  - **Option A Ready-to-Activate Plumbing:** Created `city-iata.ts` (all 110 city IATAs) and `POST /api/hops/price` (`flight_arc_cache` read-first + bounded parallel `DuffelFlightsAdapter` / `TravelpayoutsFlightsAdapter` + `after()` write-through, honoring `REFRESH_PAUSED=true` with zero live spend when unkeyed/paused).
  - **Resolved all 9 `dogfood-qa` findings (`docs/dogfood/2026-12-16/report.md`):**
    - `ISSUE-001` (High) & `ISSUE-009`: Fixed `import_explore110.mjs`, `explore110-data.json`, and `explore110-details.json` region classification (`Middle East & Africa: 15`, `Oceania: 8`, `Europe: 35`, `Americas: 29`, `Asia: 23`) + `SEYCHELLES` → `Seychelles`.
    - `ISSUE-002`, `003`, `005`, `007`, `009`: Synced `startDate`/`endDate`/`nights (7–21)`, enforced `travelers` `1..6` validation, added optional `homeAirport` IATA input, disabled empty reward/card dropdowns & add buttons, styled Plan Code errors as `.feedback-alert`, padded `<select>` chevrons, styled inline checkboxes, and clarified `1 person` split wording on `/explore` (`total (1 payer)`).
    - `ISSUE-004`: Added real anchor coordinates + Haversine proximity scoring + strict `maxExtensions=0` on 2-city explicit prompts + strict Extension Scout deduplication against active stops.
    - `ISSUE-006`: Added bounded 10-minute in-memory TTL cache in `parseDreamIntent` (keyed by `model|prompt`) and lowered default LLM timeout to `8,000 ms`.
    - `ISSUE-008`: Added `src/apps/web/src/app/icon.svg` and valid 176-byte `src/apps/web/public/favicon.ico`.
- **EVIDENCE:**
  - `npm run db:seed-cache` (`seed_explore110_cache_v2`): seeded `110 cities, 1022 excursions, 1678 verified cached price observations`.
  - `npm run build:vercel`: `exit 0` (`db:migrate` + `db:seed-cache` + Next.js 15.5.29 build).
  - `npm run typecheck`: `exit 0` (6 workspaces).
  - `npm run test`: `exit 0` (`147` tests across db/solver/truth/ui/workers).
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (all 3 `[WARNING]` hardening suggestions applied and re-verified).
- **ROLLBACK TAG:** `known-good-2026-12-16-dogfood-fixes-and-hops` (prior: `known-good-2026-12-16-live-trip-report`).

---

## 2026-12-16 — Starting City/Airport Combobox, Origin Truth Rules & Live Flight-Pull Timing (`known-good-2026-12-16-starting-airport-and-flight-timing`)

- **DONE:**
  - Created shared 67-hub `STARTING_AIRPORT_CATALOG`, `searchStartingAirports`, `resolveStartingAirport`, and `formatStartingAirportLabel` in `src/packages/ui/src/airports.ts` (+ unit tests in `src/packages/ui/src/__tests__/airports.test.ts`).
  - Upgraded Dream Builder's starting airport field (`DreamFlowWizard.tsx`, `robbie.css`) into an accessible searchable combobox supporting city names (`"Chicago"`, `"New York"`, `"Washington DC"`), aliases, formatted labels, and 3-letter IATA codes, with keyboard navigation, `44px` touch targets, Plan Code lossless round-trip, and active-query/hop summary display (`RobbieTripView.tsx` renders safe outbound `Check fare ↗` / `Search live flights ↗` links on hops).
  - Enforced strict origin truth rules in `src/apps/web/src/lib/live-trip-report-builder.ts` and `src/apps/web/src/app/api/solve/route.ts`: non-IAD origins (`ORD`, `LAX`, `JFK`, etc.) only price via exact `flight_arc_cache`/live lookups or same-city `$0`, otherwise emitting honest `gap` (`fareUsd: null`) excluded from verified totals with a pre-filled outbound Google Flights search link and IAD shown only as an unsummed reference lead (never mislabeled or summed).
  - Instrumented exact server-side `timingMs` stages across `POST /api/solve` (`totalMs`, `intentParseMs`, `solverMs`, `dbCacheReadMs`, `flightLookupMs`, `liveApiMs`, `reportBuildMs`) and `POST /api/hops/price` (`corridorLookupMs`, `dbFlightCacheMs`, `liveFlightApiMs`, `totalMs`).
- **EVIDENCE:**
  - `npm run build:vercel`: `exit 0` (`db:migrate`, `db:seed-cache` 110 cities / 1022 excursions / 1678 observations, Next.js 15.5.29 build).
  - `npm run typecheck`: `exit 0` (all 6 workspaces).
  - `npm run test`: `exit 0` (`149` passing tests: 15 db, 57 solver, 15 truth, 11 ui, 51 workers).
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (3 `[WARNING]` fixes applied and re-verified).
  - **Live Vercel Production 5-Prompt Timing Benchmark (`https://trip-builder-delta.vercel.app`, deploy `dpl_FtwWzppt2tFWXF7wYdvprDG78Asu`, `45a11cd`, `REFRESH_PAUSED=true`):**
    - Prompt 1a (`IAD -> London & Paris`, cold): wall `1025ms`, server `449ms` (`intentParse 241ms`, `solver 97ms`, `dbCacheRead 73ms`, `flightLookup 25ms`, `liveApi 0ms`), gateway `IAD -> Paris $1,861 [cached]`, hop `Paris -> London $110 [cached]`, `0` gaps.
    - Prompt 1b (`IAD -> London & Paris`, repeat): wall `562ms`, server `395ms` (`intentParse 172ms`, `solver 81ms`, `dbCacheRead 98ms`, `flightLookup 35ms`, `liveApi 0ms`).
    - Prompt 2 (`Chicago -> Tokyo & Kyoto`): resolved `ORD`, wall `8151ms`, server `8088ms` (`intentParse 8004ms` Gemini timeout -> deterministic fallback, `flightLookup 26ms`), gateway `Chicago (ORD) -> Tokyo (HND) GAP [gap]` (outbound search link ok), hop `Tokyo -> Kyoto $176 [cached]`; `/api/hops/price` (`ORD->HND`) `63ms` server (`60ms` DB).
    - Prompt 3 (`LAX -> Rome & Florence`): resolved `LAX`, wall `529ms`, server `341ms` (`flightLookup 23ms`), gateway `Los Angeles (LAX) -> Rome (FCO) GAP [gap]`, hop `Rome -> Florence $118 [cached]`; `/api/hops/price` (`LAX->FCO`) `4ms` server (`3ms` DB).
    - Prompt 4 (`New York -> Lisbon & Athens`): resolved `JFK`, wall `191ms`, server `109ms` (`flightLookup 3ms`), gateway `New York JFK (JFK) -> Lisbon (LIS) GAP [gap]`; `/api/hops/price` (`JFK->LIS`) `3ms` server (`3ms` DB).
    - Prompt 5 (`from Washington DC -> Madrid & Barcelona`, field blank): prompt extracted `IAD`, wall `8155ms`, server `8095ms` (`intentParse 8004ms` Gemini timeout -> deterministic fallback, `flightLookup 29ms`), gateway `Washington Dulles (IAD) -> Madrid $2,068 [cached]`, hop `Madrid -> Barcelona $150 [cached]`; `/api/hops/price` (`MAD->BCN`) `1ms` server.
- **ROLLBACK TAG:** `known-good-2026-12-16-starting-airport-and-flight-timing` (prior: `known-good-2026-12-16-dogfood-fixes-and-hops`).

---

## 2026-12-16 — Travelpayouts Month/One-Way Fallbacks, `/api/solve` Parallel Hop Pricing & Live Verification (`known-good-2026-12-16-travelpayouts-fallbacks-and-solve-hops`)

- **DONE:**
  - **Travelpayouts Data API v3 Fallbacks (`src/packages/workers/src/adapters/flights-travelpayouts.ts`):** Added HTTP 200 empty-lead fallback ladder (`exact_date` -> `YYYY-MM` `month_window` sorted by closest departure day -> parallel `split_one_way` outbound+return with chronological `ret.departureAt >= out.departureAt` pairing and single-count parallel 429 propagation). Preserves strict `truthStatus: 'cached'`, `bookability: 'indicative_lead'`, `quarantinedFromBookableTotals: true` and fails closed on `401`/`403`/`429`.
  - **Parallel Gateway + Inter-City Flight Pricing & Neon Write-Through (`src/apps/web/src/lib/live-trip-report-builder.ts`, `src/apps/web/src/app/api/solve/route.ts`, `src/apps/web/src/lib/shared-flight-providers.ts`):** `/api/solve` now prices gateway + uncached inter-city flight hops in parallel (capped at 4 legs), persists fresh hits via Next.js `after()` to Neon `flight_arc_cache`, shares module-level `ProviderCooldownTracker` across `/api/solve` and `/api/hops/price`, filters `api.travelpayouts.com` URLs out of user click-out links, and falls back to pre-filled Google Flights search URLs.
  - **`/api/hops/price` Hardening (`src/apps/web/src/app/api/hops/price/route.ts`):** Clamps `returnDate < departDate` to `null` before Postgres batch upsert and reports accurate `0`-lead / `rate_limited` messages when `TRAVELPAYOUTS_API_TOKEN` is active (`liveEnabled: true`).
  - **RouteStack.ai (`https://routestack.ai/lp/developers/`) Evaluation:** Researched pricing/terms — viable optional Step-1/live aggregator later (CTS-backed REST + MCP API across 950+ airlines, 3M+ hotels, 40+ cars, 400K+ activities; unlimited free sandbox + 400 free prod searches where follow-ups/bookings/failures cost 0; paid ~$49/mo Nomad / $199/mo Voyager; 1,000 req/15min global limit; 2.5%–5% Stripe MoR commissions). Verify ToS caching/comparison-display terms before scaling beyond 400 free tokens.
- **EVIDENCE:**
  - `npm run build:vercel`: `exit 0` (all 6 workspaces + Next.js 15.5.29 build).
  - `npm run typecheck`: `exit 0` (all 6 workspaces).
  - `npm run test`: `exit 0` (`153` passing tests: 15 db, 57 solver, 15 truth, 11 ui, 55 workers including 4 new Travelpayouts fallback/chrono/429 tests).
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (all 4 `[WARNING]` findings fixed and re-verified before commit).
  - **Commit & Tag:** `c7cb376` (`known-good-2026-12-16-travelpayouts-fallbacks-and-solve-hops`), deployed to Vercel Production `dpl_3aCiSk5tKTPwD8dg1ipKAdmHMrBV` (`READY`, `https://trip-builder-delta.vercel.app`, `REFRESH_PAUSED=false`, `TRAVELPAYOUTS_API_TOKEN` active).
  - **Live Vercel Production Before/After Benchmark (`dpl_3aCiSk5tKTPwD8dg1ipKAdmHMrBV`):**
    - Solve 1 (`NYC -> London & Paris`, Jan 2027, 2 pax): Before `GAP` -> After **`JFK -> CDG $1,242 [cached]`** (`month_window`, `www.aviasales.com`, `liveApiMs: 192ms`) + `Paris -> London $110 [cached]` (Eurostar).
    - Warm Repeat Solve 1 (`NYC -> London & Paris`): **`$1,242 [cached]`**, `liveApiMs: 0ms`, `flightLookupMs: 32ms`, `totalServerMs: 300ms` (Neon `flight_arc_cache` write-through confirmed).
    - Solve 2 (`Chicago -> London & Paris`, Jan 2027, 2 pax): Before `GAP` -> After **`ORD -> CDG $1,424 [cached]`** (`month_window`, `www.aviasales.com`, `liveApiMs: 130ms`).
    - Solve 3 (`LAX -> Tokyo & Kyoto`, Jan 2027, 2 pax): Before `GAP` -> After **`LAX -> HND $1,814 [cached]`** (`month_window`, `www.aviasales.com`, `liveApiMs: 73ms`) + `Tokyo -> Kyoto $176 [cached]` (JR Tokai).
    - Solve 4 (`NYC -> Lisbon & Athens`, Feb 2027, 2 pax): Before `GAP` + `GAP` -> After **`JFK -> LIS $1,110 [cached]`** (`month_window`) + **`Lisbon -> Madrid $68 [cached]`** (`exact_date`, `liveApiMs: 260ms`).
    - Solve 5 (`LAX -> Rome & Florence`, Jun 2027, 2 pax): **`LAX -> FCO GAP [gap]`** (`www.google.com` click-out, `liveApiMs: 235ms` — honest gap when `0` leads exist in Aviasales 48h cache) + `Rome -> Florence $118 [cached]` (Trenitalia).
    - `/api/hops/price` (`JFK -> LIS`, Jun 2027, 2 pax): Before `GAP` -> After **`$1,522 [cached]`** (`month_window`, `www.aviasales.com`, `liveFlightApiMs: 90ms`, `totalMs: 93ms`).
- **ROLLBACK TAG:** `known-good-2026-12-16-travelpayouts-fallbacks-and-solve-hops` (prior: `known-good-2026-12-16-starting-airport-and-flight-timing`).

---

## 2026-12-16 — Travelpayouts Static Airport/Airline Catalog, Month-Window Postgres Cache & Daily Pre-Warmer (`known-good-2026-12-16-travelpayouts-static-catalog-and-prewarmer`)

- **DONE:**
  - **Static Catalog Importer (`src/scripts/import_travelpayouts_static.mjs`, `npm run data:sync-travelpayouts`):** Imported Travelpayouts free static `airlines.json`, `airports.json`, and `cities.json` into sorted TypeScript modules (`1,141` airlines, `29.8 KB`; `3,616` flightable global airports, `182.6 KB`).
  - **Airline & Global Airport Resolvers (`src/packages/ui/src/airlines.ts`, `airports.ts`):** Added `resolveAirlineName` / `formatAirlineLabel` (including `TP/DL` split-leg labels) and upgraded `airports.ts` with lazy indexing across `3,616` global airports (`international` hubs prioritized ahead of regional airfields, e.g., `Pittsburgh -> PIT`), maintaining `211 kB` First Load JS.
  - **Readable Carrier Labels (`live-trip-report-builder.ts`, `/api/hops/price`):** Hop leads display decoded airline names (`Aer Lingus (EI)`, `Condor (DE)`) and transparent `"Sampled month lead date: YYYY-MM-DD"` notes when matching within a calendar month window.
  - **Month-Window Modeled DB Reads (`readFreshModeledFlightsInWindow` in `src/packages/db/src/tiered-cache.ts`):** Strictly restricted to `money_tier = 'modeled'`, `expires_at > NOW()`, roundtrip/one-way polarity match, closest date in same calendar month, and per-pax scaling; wired into both `/api/solve` and `/api/hops/price` ahead of live API calls.
  - **Top-10 US Hub Pre-Warmer (`src/scripts/db/warm-travelpayouts-cache.mjs`, `npm run db:warm-flights`) & Daily Action (`.github/workflows/warm-flight-cache.yml`):** Respects `REFRESH_PAUSED` fail-closed, checks persisted `provider_cooldown_state`, writes strictly `money_tier = 'modeled'` with `24h` TTL, closes pool cleanly (`pool.close()`), and schedules daily `07:23 UTC` pre-warming when `DATABASE_URL_UNPOOLED` + `TRAVELPAYOUTS_API_TOKEN` GitHub secrets are set.
- **EVIDENCE:**
  - `npm run build:vercel`: `exit 0` (First Load JS `211 kB`).
  - `npm run typecheck`: `exit 0` (all 6 workspaces).
  - `npm run test`: `exit 0` (`155` passing tests including real PG16 `readFreshModeledFlightsInWindow` integration test + global airport/airline tests).
  - `node scripts/db/warm-travelpayouts-cache.mjs --dry-run`: `{"ok":true,"dryRun":true,"plannedRequests":81}`; paused default exited cleanly with `{"skipped":true,"reason":"REFRESH_PAUSED"}`.
  - `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (fixed `pool.close()`, pre-flight cooldown check + `up.failed` tracking, lazy index init, exact polarity/pax window match, quoted workflow args).
  - **Commit & Tag:** `7ba0fc0` (`known-good-2026-12-16-travelpayouts-static-catalog-and-prewarmer`), deployed on Vercel `dpl_2XesskxFi2Mbyv71w2AQ7ocvviTz` (`READY`, `https://trip-builder-delta.vercel.app`).
  - **Live Production Verification (`dpl_2XesskxFi2Mbyv71w2AQ7ocvviTz`):**
    - Probe A1 (`Albuquerque -> London & Paris`): resolved global `Albuquerque (ABQ) -> Paris (CDG)` (`liveApiMs: 162ms`, `www.google.com` honest gap).
    - Probe A2 (`Pittsburgh -> London & Paris`): resolved primary international `Pittsburgh (PIT) -> Paris (CDG)` (`liveApiMs: 157ms`, `www.google.com` honest gap).
    - Probe B (`New York -> London & Paris`, `2027-01-18` nearby date): served from Neon `flight_arc_cache` via `readFreshModeledFlightsInWindow` (`$1,242 [cached]`, **`liveApiMs: 0ms`**, **`flightLookupMs: 15ms`**, `totalServerMs: 113ms`, lead `"Condor (DE) · JFK → CDG"`, `"Sampled month lead date: 2027-01-15"`).
    - `/api/hops/price` (`JFK -> LHR`, `2027-01-18`, 2 pax): scaled `passengers=1` `2027-01-15` `$323` row cleanly to **`$646 [cached]`**, **`10ms` DB / `11ms` total server / `0ms` API**, lead `"Aer Lingus (EI) (month lead 2027-01-15)"`.
- **ROLLBACK TAG:** `known-good-2026-12-16-travelpayouts-static-catalog-and-prewarmer` (prior: `known-good-2026-12-16-travelpayouts-fallbacks-and-solve-hops`).

---

## 2026-12-16 — Fix 21-Night Solver Infeasibility (`500`) & 3+ Country Anchor Matching (`known-good-2026-12-16-fix-21-night-solver-and-multi-country`)

- **ROOT CAUSE:**
  - `buildExplore110DynamicRoute` (`src/apps/web/src/lib/explore110-route-builder.ts`) hard-capped `maxNights` at `10` per anchor (`10 + 10 = 20 < 21`) and capped country extraction / anchors at `2`, causing `computeExtensionMarginals: no feasible anchors-only baseline itinerary found` (empty-body HTTP `500`) on any `21`-night query and dropping the 3rd country in `"Spain, Italy, and Greece"`.
- **FIX:**
  - Dynamic + canonical `maxNights` / `minNights` scaling in `explore110-route-builder.ts` guarantees `sum(anchor.minNights) <= effectiveNights <= sum(anchor.maxNights)` for `7..21` nights and `2..4` anchors (without altering `LISBON_ATHENS_JUNE_CITIES` solver parity constants).
  - Country matching now matches up to `4` distinct Explore 110 countries in prompt mention order (preserving `maxExtensions: 0` on explicit 2-city `<=17n` trips).
  - `/api/solve` returns structured HTTP `422` JSON if any extreme constraint combination is infeasible (`no feasible` / empty `ranked`) instead of silent `500`.
- **EVIDENCE:**
  - `npm run build:vercel`: `exit 0`; `npm run typecheck`: `exit 0`; `npm test`: `156` passing (including new 21-night 2-anchor & 3-anchor Spain/Italy/Greece tests in `src/packages/solver/src/__tests__/marginals.test.ts`); `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `code-reviewer`: **PASS** (fixed premature `seenIds` mutation on 4+ countries and gated HTTP `422` strictly to feasibility errors).
  - **Commit & Tag:** `9e94070` (`known-good-2026-12-16-fix-21-night-solver-and-multi-country`), live on Vercel `dpl_gvxea9LXFRocxC6tfBwh4EkNMgNn` (`READY`).
  - **Live Vercel Production Verification (`dpl_gvxea9LXFRocxC6tfBwh4EkNMgNn`):**
    - Exact screenshot prompt (`21n Spain/Italy/Greece` from `IAD`): HTTP `200`, `Rome, Italy (7n) -> Madrid, Spain (5n) -> London, United Kingdom (4n) -> Athens, Greece (5n)` (`21n` total; anchors `Madrid, Rome, Athens`; `IAD->Rome $1,474`, `Rome->Madrid $90`, `Madrid->London $116`).
    - Canonical `Lisbon & Athens` (`21n`): HTTP `200`, `Lisbon (8n) -> Madrid (6n) -> Athens (7n)` (`21n` total, `329ms` wall).
    - Control `London & Paris` (`10n`): HTTP `200`, `Paris (5n) -> London (5n)` (`10n` total, `maxExtensions: 0`, `227ms` wall).
- **ROLLBACK TAG:** `known-good-2026-12-16-fix-21-night-solver-and-multi-country` (prior: `known-good-2026-12-16-travelpayouts-static-catalog-and-prewarmer`).

---

## 2026-12-16 — Fix Duplicate Hotel/Excursion Photos, Single-Country NZ Routing & `/dogfood` QA (`known-good-2026-12-16-fix-duplicate-photos-and-dogfood`)

- **ROOT CAUSE:**
  - `src/scripts/import_explore110.mjs`: `resolveExcPhoto` fell back to generic `P.hood`/`P.food`/`P.show` illustrative shots (`actual: false`) and matched generic single words (`sound`, `lagoon`, `museum`, etc.), causing repeated excursion thumbnails in 82/110 cities (e.g., Queenstown `Milford Sound` vs `Doubtful Sound`, Auckland neighborhood repeats).
  - `src/apps/web/src/lib/live-trip-report-builder.ts` & `src/packages/ui/src/components/DestinationsGridView.tsx`: Fell back to `detail.hoodPhoto` on hotel cards/gaps and lacked uniqueness tracking across rendered hotel/excursion cards; `pickThreeTierHotels` also defaulted all-gap `mid`/`luxury` presets to `value`.
  - `src/apps/web/src/lib/explore110-route-builder.ts`: Filled anchor #2 from the broader `Oceania` pool instead of `explicitCountryNames`, turning `"12 day trip to new zealand"` into `Auckland + Bora Bora` instead of `Auckland + Queenstown`.
- **FIX:**
  - Replaced `resolveExcPhoto` in `import_explore110.mjs` with a portable-root, 3-pass per-city unique allocator (`assignUniqueCityExcPhotos`) using `GENERIC_SINGLE_TOKEN` filtering and zero `actual: false` fallbacks (`688/1022` unique actual photos, `0` duplicates across all 110 cities, `0` illustrative fallbacks, `108` `hoodPhoto`s preserved, `120/120` unique manifest hashes).
  - Removed `hoodPhoto` fallbacks on hotel cards/gaps and enforced trip-wide hotel + excursion uniqueness in `live-trip-report-builder.ts` and component-level uniqueness across hotels, main excursions, and traps in `DestinationsGridView.tsx`, plus `${photo.count * 100}% auto` sprite scaling in `RobbieTripView.tsx`.
  - Fixed `defaultHotelByPreset` when all hotel tiers are gaps (`ISSUE-001`) so `Mid-Range` and `High Cost (Luxury)` select the corresponding per-stop radios cleanly.
  - Prioritized `explicitCountryNames` when selecting anchors and set `maxExtensions = 0` for single-country `<=17n` queries so `"12 day trip to new zealand"` routes to `Auckland (6n) + Queenstown (6n)`.
- **EVIDENCE:**
  - `npm run build:vercel`: `exit 0`; `npm run typecheck`: `exit 0` (6 workspaces); `npm test`: `156` passing (`ui` `explore110-details.test.ts` asserts `actual === true`, 0 per-city duplicate excursion photos, and `Doubtful Sound !== Milford Sound`); `python scripts/verify/run_all.py --quiet`: `ALL VERIFICATION GATES PASSED (8/8)`.
  - Independent `/dogfood` (`dogfood-qa`) on rebuilt `http://127.0.0.1:3000/`: **`0` Critical / `0` High / `1` Open Medium (`ISSUE-002`: `#dream-nights < 7` silent clamp) / `1` Low (`ISSUE-003`: Wikimedia Waiheke "ducks crossing" upstream tile)**; **`ISSUE-001` Resolved & Verified**. Zero repeated hotel or excursion photos (`10/10` unique NZ report excursions, `5/5` Auckland & `6/6` Queenstown Explore 110 excursions), `0` console/page/HTTP errors, `0` broken images, `390 <= 390` mobile overflow across `/`, `/explore`, `/trips/lisbon-athens-summer-2027`. Report: `docs/dogfood/2026-12-16-nz-photos/report.md`.
  - Independent `code-reviewer`: **PASS** (trap excursion & cross-stop hotel dedupe hardenings applied and re-verified).
- **ROLLBACK TAG:** `known-good-2026-12-16-fix-duplicate-photos-and-dogfood` (prior: `known-good-2026-12-16-fix-21-night-solver-and-multi-country`).

---

## 2026-12-16 — Dogfood ISSUE-002/003 Fixes, Utility v2 vs. v3 Bake-Off & Neon/Tier-1 Phases 1–5 (`known-good-2026-12-16-dogfood-v3-bakeoff-neon-tier1`)

- **TRACK A (Dogfood Fixes `ISSUE-002` & `ISSUE-003`):**
  - Quarantined `thumb:d096-s0.webp` (off-topic Wikimedia ducks-crossing road sign for Waiheke Island) in `src/scripts/import_explore110.mjs` (`687/1022` unique `actual: true` excursion photos, `0` duplicates across all 110 cities, `120/120` manifest hashes) + added regression test in `explore110-details.test.ts` (`ISSUE-003`).
  - Removed silent `#dream-nights` clamping on blur in `DreamFlowWizard.tsx`, switched to strict `/^\d+$/` validation, guarded `#dream-start` date-sync clearing when nights are invalid (`ISSUE-002`), and added `norm(hit.country)` inference in `explore110-route-builder.ts` so single-city prompts (`"7 day trip to Tokyo"`) stay in-country (`Tokyo + Kyoto`).
- **TRACK B (Utility v2 vs. v3 Bake-Off & Web Integration):**
  - Created `src/apps/web/src/lib/v3-profile-builder.ts` to populate empirical Explore 110 `foodScore`/`sightsScore`/`beachScore`/`archetype`/`cuisineFamily` profiles, and updated `POST /api/solve` to skip the redundant v2 marginals/5-day sweep when `utilityVersion === 'v3'`.
  - Built & executed `src/scripts/calibrate/benchmark_utility_v2_vs_v3.mjs --write-report` (`docs/UTILITY_V2_VS_V3_BENCHMARK.md`) comparing `v2`, `v3-exponential`, `v3-mdcev_log`, and `v3-weibull` across canonical Lisbon–Athens, China Ranks 1–5, and 6 Explore 110 scenarios (`v2` remains default until Jacob completes blind Bradley-Terry `collect` picks).
- **TRACK C (Neon Free + GCP $10/mo Gemini Tier 1 Execution Plan Phases 1–5):**
  - Added additive PG16 migrations `004_tiered_cache_v5_hardening.sql` (`refresh_inflight_lease`, `maintain_tiered_price_cache(BOOLEAN)`, role-guarded grants) and `005_multi_city_catalog.sql` (`destinations`, `airports`, `destination_airports`, `corridor_edges`, `catalog_collections`) + `.down.sql` rollbacks, verified `UP -> DOWN -> UP` on PG16 (`19` total base tables) + `seed_us_tier1_catalog.mjs` (`80` US Tier 1 cities, `100` FAA airports, `1,734` corridors <=1,200 km, `42.6 MB` DB size).
  - Implemented `acquireRefreshLeases`, `releaseRefreshLeases`, and `upsertPriceGapsBatch` `rejectFutureSkewBeyondMs` validation in `src/packages/db/src/tiered-cache.ts`.
  - Implemented `@tripbuilder/workers`: `LlmBudgetGuard` (`850c` soft ceiling, Priority 1 reserve, `4,500/mo` Search/Maps grounding caps), `resolveGeminiTaskRoute` (Truth-Gate rejection of pricing tasks), `evaluateNeonQuotaThresholds` (70%/85% alerts + modeled-row shedding), `runTwoStageSolveOrchestration` (arrival-aligned Stage 0 -> 2a -> 2b -> 2c with lease coalescing), plus `enrich_us_cities_grounding.mjs` (`--dry-run` 25 queued), `batch_score_utility_v3.mjs` (`--dry-run` PASS on landlocked US culinary hubs), and upgraded `prune_expired_cache.mjs` + `.github/workflows/prune-price-cache.yml` + names-only `.env.example`.
- **VERIFICATION EVIDENCE (ALL GREEN AFTER FINAL EDIT):**
  - `npm.cmd run build:vercel`: `exit 0` (`truth`, `solver`, `db`, `migrate`, `seed-cache`, `workers`, `ui`, `web` 13 routes).
  - `npm.cmd run typecheck`: `exit 0` (`6/6` workspaces).
  - `npm.cmd test`: `exit 0` (**`162` passing**: `db` 17, `solver` 58, `truth` 15, `ui` 12, `workers` 60).
  - `python scripts/verify/run_all.py --quiet`: **`ALL VERIFICATION GATES PASSED (8/8)`**.
  - `python scripts/calibrate/calibrate_bradley_terry.py smoke-test`: **PASS** (`n_pairs=480`, `max_relative_error=9.6%`).
  - Independent `code-reviewer` (`Model: flash`): **PASS** after fixing all 5 Critical/Warning review items (`two-stage-orchestrator.ts` slot dedup & strict alignment, `DreamFlowWizard.tsx` strict integer guard, `enrich_us_cities_grounding.mjs` budget recording, `solve/route.ts` v3 extension delta).
- **ROLLBACK TAG:** `known-good-2026-12-16-dogfood-v3-bakeoff-neon-tier1` (prior: `known-good-2026-12-16-fix-duplicate-photos-and-dogfood`).
