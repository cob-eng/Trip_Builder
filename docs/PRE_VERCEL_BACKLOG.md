# TripBuilderPort — Pre-Vercel Launch Backlog (P0 / P1 / P2)

Updated: `2026-12-15` · Standing decisions: **Private GitHub repo + Free Neon Postgres + Vercel Hobby/default domain · `REFRESH_PAUSED=true` · No booking/payment/account creation/personal data.**

---

## 0. Parked Decisions — Jacob Only (Do Not Execute Without Jacob's Word)

| # | Decision Needed | Standing Default / Recommendation | Blocking? |
| :--- | :--- | :--- | :--- |
| **J1** | **GitHub private repo name & push** | e.g., `trip-builder-port` (private); local `main` branch + tags ready (`git remote add origin ... && git push -u origin main --tags`) | Blocks Vercel import |
| **J2** | **Preview vs. Production target** | Deploy **Preview first** (`ENABLE_DEV_VERIFY_ROUTES=false`, `REFRESH_PAUSED=true`, Vercel Deployment Protection enabled for friends/reviewers) before promoting to Production | Blocks deploy |
| **J3** | **Neon Postgres region & free tier confirmation** | Neon Free tier (`us-east-1` or `us-east-2`), autosuspend 5m, `0.25–0.5 CU` cap; set `DATABASE_URL` (pooled) + `DATABASE_URL_UNPOOLED` (direct migrations) | Blocks cloud DB |
| **J4** | **Free-tier API signups & keys** | See `src/docs/FREE_API_MATRIX.md` §2 (Tier A instant free: `DUFFEL_API_KEY`, `LITEAPI_API_KEY`, `TICKETMASTER_API_KEY`, `UNSPLASH_ACCESS_KEY`/`PEXELS_API_KEY`) | Optional (0-key adapters + sample data work today) |
| **J5** | **Any spend / unpausing `REFRESH_PAUSED`** | Keep `REFRESH_PAUSED=true` + Vercel Hobby `$0` Spend Management hard cap until explicitly authorized | Policy guardrail |

---

## 1. P0 — Deployment & Infrastructure Readiness

| ID | Item | Owner Agent | Verifier (≠ Builder) | Acceptance Test | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-D1** | Git init, clean status, commit, annotated tags & rollback | Orchestrator | `code-reviewer` | `git status -sb` clean, tags `known-good-2026-12-15*` present, no remote/push | `main` tags `known-good-2026-12-15`, `-ux`, `-free-apis`, `-pre-vercel` | **DONE** |
| **P0-D2** | Secret & personal-data scan + `.gitignore` | `security-auditor` | Deterministic Python scanner | `0` secret/PII hits across all tracked files; `.dev/`, `.env*`, `*.key`, `*.zip`, `*.db`, `src/packages/*/dist/` ignored | `163+` files scanned, `0` hits; `git check-ignore` verified | **DONE** |
| **P0-D3** | `src/package-lock.json` tracked + clean install | `devops-engineer` | Deterministic npm check | `src/package-lock.json` tracked; `npm ci` compatible | `40,747 B` lockfile tracked; `49` packages installed | **DONE** |
| **P0-D4** | Full `typecheck`, `test`, `build:vercel`, `run_all.py` | `tdd-engineer` | Independent CI run | Exit `0` across 6 workspaces, all Node tests, and 8 Python gates | `6/6` build+typecheck, `67/67` Node tests, `8/8` Python gates PASS | **DONE** |
| **P0-D5** | Monorepo root `src/apps/web` + `vercel.json` | `devops-engineer` | Local Vercel build simulation | `vercel.json` valid (`framework: nextjs`, `buildCommand: cd ../.. && npm run build:vercel`, `maxDuration: 15`, `0` crons) | `src/apps/web/vercel.json`, `build:vercel` exit `0` | **DONE** |
| **P0-D6** | `.env.example` names only + Neon pooled/direct notes | `devops-engineer` | `security-auditor` | Zero credentials/URLs in `.env.example`; `createMigrationPool()` uses `DATABASE_URL_UNPOOLED`; `max: 3` on `VERCEL` | `src/.env.example` (21 keys, 0 secrets), `pool.ts`, `VERCEL_DEPLOY.md` | **DONE** |
| **P0-D7** | Migrations from empty DB + seed + rollback proof | `devops-engineer` | Live Postgres 16.11 scratch DB | Fresh DB → `001`+`002` up → `seed_sample.sql` (2× idempotent) → aligned view returns only `medellin` → `chk_gap_vs_value` rejects bad gap → `002.down`+`001.down` leaves `0` tables | Live `psql` proof on `tripbuilder_mig_test` (`EXIT=0`, `0` rows after rollback) | **DONE** |
| **P0-D8** | Health (`/api/health`), custom `404` & `500` pages | `tdd-engineer` | `code-reviewer` + `security-auditor` | `GET /api/health` returns `200` JSON (`Cache-Control: no-store`, zero secrets); `not-found.tsx` & `error.tsx` render cleanly without stack traces | `apps/web/src/app/{api/health/route.ts,not-found.tsx,error.tsx}` | **DONE** |
| **P0-D9** | Global security headers + CSP + API rate limiting | `tdd-engineer` | `security-auditor` | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy` in `next.config.ts`; sliding-window `429` + `Retry-After` on `/api/{solve,snapshots,destinations}` | `next.config.ts`, `apps/web/src/lib/rate-limit.ts` | **DONE** |
| **P0-D10** | Preview protection / friend access, logging/error reporting, backup/restore & cost caps | `docs-technical-writer` | `security-auditor` | Documented operational runbooks with exact Hobby/Neon caps & PITR/pg_dump steps | `src/docs/VERCEL_DEPLOY.md`, `src/docs/LEGAL_PRIVACY_A11Y.md` | **DONE** |
| **P0-D11** | GitHub push, Neon DB provisioning & Vercel import | **Jacob** | Preview checklist (`VERCEL_DEPLOY.md` §5) | Live Preview URL passes §5 checklist with `REFRESH_PAUSED=true`, `ENABLE_DEV_VERIFY_ROUTES=false` | Parked (`J1`–`J3`, `J5`) | **PARKED: JACOB** |

---

## 2. P0 — Truth & Data Integrity

| ID | Item | Owner Agent | Verifier (≠ Builder) | Acceptance Test | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-T1** | Provenance (`source`, `fetched_at`, TTL) on every price + estimate/gap quarantine | `tdd-engineer` | `code-reviewer` + `security-auditor` | Branded `BookableMoney` vs `ModeledMoney`; estimates/gaps never enter totals, CSV, or HTML headlines | `@tripbuilder/truth` (10/10 PASS), `@tripbuilder/ui` (6/6 PASS) | **DONE** |
| **P0-T2** | Same-date arrival alignment (`17/110` rule) + named gaps | `tdd-engineer` + `devops-engineer` | Live Postgres view + Python gate | `flight.arrivalLocalDate === hotel.checkInDate && returnDate === checkOutDate`; misaligned excluded | `v_aligned_summer_destinations` live proof + `verify_bookability_gate.py` PASS | **DONE** |
| **P0-T3** | Bookability claim ceiling (`>=14/15` within 2%, `0` P0) | `tdd-engineer` | `verify_bookability_gate.py` | Fail-closed blocks `"bookable"`/`"least money"` at `0/15`; allows only at `>=14/15` + `>=90%` + `0` P0 | `claim-ceiling.ts` + `002_validation_tables.sql` + gate PASS | **DONE** |
| **P0-T4** | Taxes/fees, bags/seats, cancellation, currency/FX, timezone & stale/duplicate rows | `tdd-engineer` + `travel-data-scout` | `code-reviewer` | `at_property_cents`, `is_refundable`, checked-bag stepper, `Sit together`, Frankfurter ECB FX, canonical query hash + stale fallback | `001_core_schema.sql`, `fx-frankfurter.ts`, `travel-governor.ts` | **DONE** |
| **P0-T5** | Provider 429 cooldowns, cache-first, API licensing/commercial/storage rights, real photos & exact outbound links | `travel-data-scout` + `tdd-engineer` | `security-auditor` | 429 circuit breaker, Open-Meteo NC gate, Unsplash hotlink+UTM, Wikimedia CC-only + `neverUseAsBookingUrl`, exact URLs (no Wikipedia booking links, no Instagram/TikTok, no AI images) | `FREE_API_MATRIX.md`, `workers` 25/25 PASS, 4/4 live smoke test PASS | **DONE** |
| **P0-T6** | Live `>=14/15` bookability checkout audit (before lifting claim ceiling) | **Jacob + `travel-data-scout`** | Independent audit | 15 live checkout verifications on Track A & B within 2% | Requires unpausing refresh & provider keys (`J4`, `J5`) | **PARKED: JACOB** |

---

## 3. P0 — Product & Visual QA

| ID | Item | Owner Agent | Verifier (≠ Builder) | Acceptance Test | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-Q1** | Visual-QA screenshot loop (`1280x800` + `390x844`) for `/`, `/explore`, `/trips/lisbon-athens-summer-2027` + key states | `visual-qa-inspector` + `ui-ux-designer` | `visual-qa-inspector` (`verifier != builder`) | `0` overflow, `0` console errors, `0` broken images, sticky clearance & stacked mobile ledger verified in PNGs | `docs/visual-qa/2026-12-15/REPORT.md` (**PASS**, 10 captures, `0` defects) | **DONE** |
| **P0-Q2** | WCAG 2.2 AA contrast, keyboard/focus, skip link, `scroll-padding`, reduced motion, `>=44px` targets | `ui-ux-designer` | `ux-accessibility-checker` | Contrast `>=4.5:1` text / `>=3:1` borders light & dark; skip-link, `:focus-visible`, `Escape` dialog close, `prefers-reduced-motion` | `ux-accessibility-checker` **PASS** (`0 CRITICAL`) | **DONE** |
| **P0-Q3** | CSV (formula-safe), Print/PDF, Offline HTML & lossless `TBP1.` Plan Code round-trip | `tdd-engineer` + `ui-ux-designer` | `security-auditor` + `verify_static_html.py` | RFC-4180 CSV injection-safe; offline HTML `0` remote assets; `TBP1.` round-trip lossless | `exporters.test.ts` (6/6 PASS), `verify_static_html.py` PASS (`robbie-demo.html` 77 KB, `destinations-110-demo.html` 98 KB) | **DONE** |
| **P0-Q4** | Performance / bundle size / broken links / browser matrix | `ui-ux-designer` | Next.js build + CDP capture | Shared First Load JS `103–139 kB`, static prerender `/` & `/explore`, `0` broken images/links; Chromium/Edge verified (Safari iOS physical device check post-Preview) | `next build` route table + `docs/visual-qa/2026-12-15/report.json` | **DONE** *(iOS Safari post-Preview)* |

---

## 4. P1 — APIs, Workers & Solver Verification

| ID | Item | Owner Agent | Verifier (≠ Builder) | Acceptance Test | Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P1-W1** | Free API matrix, 8 adapters, `http-safety.ts` (SSRF/timeout/rate-limiter), 6-tool `TravelDataGovernor` | `travel-data-scout` + `tdd-engineer` | `code-reviewer` + `security-auditor` | 25/25 unit tests + 4/4 live read-only smoke test; all 10 audit findings fixed | `FREE_API_MATRIX.md`, `workers` 25/25 PASS, `smoke_free_apis.mjs` 4/4 `200 ok` | **DONE** |
| **P1-W2** | Off-Vercel worker/cron architecture, cache TTLs, retries, observability, feature flags (`REFRESH_PAUSED`, `ENABLE_DEV_VERIFY_ROUTES`) | `devops-engineer` | `security-auditor` | Zero active Vercel crons; GitHub Actions / Fly.io worker plan documented; `REFRESH_PAUSED` fail-closed | `VERCEL_DEPLOY.md` §3, `lane-scheduler.ts`, `runtime-guard.ts` | **DONE** |
| **P1-W3** | SEO/meta/OG tags, privacy/analytics posture, accessibility/terms/privacy drafts | `tdd-engineer` + `docs-technical-writer` | `code-reviewer` | Clean OpenGraph/Twitter tags in `layout.tsx`; zero third-party ad trackers; policy drafts saved | `apps/web/src/app/layout.tsx`, `src/docs/LEGAL_PRIVACY_A11Y.md` | **DONE** |
| **P1-S1** | Tuned utility v2 (`λ=66`, `normalized_exp`), door-to-door friction (`$34/hr`), pace invariance, expert corpus (`244` routes) & Europe 66-pair validation | `tdd-engineer` | Python parity harness | China Ranks 1–5 `<=0.03` util; 172 tuning pools `3.69` stops / `4.13n` anchors; 66-pair Europe & 244-route Expert stats reproduced | `scripts/verify/run_all.py` **8/8 PASS** | **DONE** |
| **P1-S2** | DAG DP brute-force exactness parity, asymmetric return-hop marginals, edge cases & performance | `tdd-engineer` | `code-reviewer` + `node --test` | Exhaustive brute-force enumeration on 4-city asymmetric-arc + open-jaw graph matches `solveDagDp` within `1e-6`; 30-day June grid `<250ms`, `0` violations | `packages/solver` **26/26 PASS** | **DONE** |

---

## 5. P2 — Post-Launch / Phase 2 Backlog (Deferred Until After Preview Greenlight)

| ID | Item | Notes | Status |
| :--- | :--- | :--- | :--- |
| **P2-1** | Phase 2 Travel-Information MCP Server (`TRAVEL_AGENT.md` / `ADR-006`) | Build 6-tool read-only MCP wrapper over `TravelDataGovernor`; pilot external search-only MCPs only if beating internal adapter on 10-city golden set | **DESIGN ONLY** |
| **P2-2** | Live `pg` repository integration test suite & seeded Neon preview branch | Seed Neon preview branch and run `observations.repo` / `snapshots.repo` integration queries | **QUEUED** |
| **P2-3** | Europe-30 / 435-pair matrix, Asia measured `A/τ` excursion ratings, & `τ` vs `ln(pop)` empirical falsifier | Requires authorized excursion ratings pull (`J4`, `J5`) | **QUEUED** |
| **P2-4** | iOS Safari physical-device touch/dark-mode pass & interactive map pins | Run against Vercel Preview URL (`J1`, `J2`) | **QUEUED** |
