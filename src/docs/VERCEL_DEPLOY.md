# Vercel Deployment & Operations Guide (Monorepo `src/apps/web`)

Status: **Repo-ready only — no deployment, account, or billing actions executed.** `REFRESH_PAUSED=true` remains locked.

---

## 1. Vercel Project Settings (Monorepo)

| Setting | Value | Notes |
| :--- | :--- | :--- |
| **Root Directory** | `src/apps/web` | Points directly to `@tripbuilder/web` while `vercel.json` installs/builds workspaces from `src/`. |
| **Framework Preset** | `Next.js` | Matches `src/apps/web/vercel.json`. |
| **Node.js Version** | `22.x` | Pinned in `src/package.json` (`engines.node: "22.x"`). |
| **Install Command** | `cd ../.. && npm ci --no-audit --no-fund` | Defined in `src/apps/web/vercel.json` using `src/package-lock.json`. |
| **Build Command** | `cd ../.. && npm run build:vercel` | Topological build: `truth` → `solver` → `db` → `workers` → `ui` → `web`. |
| **Output Directory** | `.next` | Relative to Root Directory `src/apps/web`. |
| **API Function Limits** | `maxDuration: 15s`, `memory: 1024 MB` | Bounded in `vercel.json`; DAG DP solves in `<1s`, preventing runaway compute bills. |

---

## 2. Environment Variables (Names Only — See `src/.env.example`)

| Variable Name | Preview | Production | Purpose |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Pooled Neon branch URL | Pooled Neon prod URL | Runtime app/API queries (`-pooler` host, `?sslmode=require`). `createPgPool()` caps `max: 3` on `VERCEL=1`. |
| `DATABASE_URL_UNPOOLED` | Direct Neon branch URL | Direct Neon prod URL | `psql` / CI migrations (`001_core_schema.sql`, `002_validation_tables.sql`) only. Never used by serverless HTTP handlers. |
| `REFRESH_PAUSED` | `true` | `true` | Hard safety gate blocking live provider spend until explicitly authorized. |
| `MAX_CONCURRENT_LANES` | `4` | `4` | Bounded extraction lane cap (3 general + 1 flight top-up) for separate worker host. |
| `ENABLE_DEV_VERIFY_ROUTES` | `false` *(or `true` private preview only)* | **`false` (mandatory)** | Gates `/dev/verify` (`404` when `false`). Never enable on shareable or prod deployments. |
| `DUFFEL_API_KEY` | *(blank while paused)* | *(blank while paused)* | Official read-only Duffel Offer Requests key (separate worker only). |
| `HOTEL_EXPEDIA_API_KEY` | *(blank while paused)* | *(blank while paused)* | Official partner hotel adapter key (separate worker only). |
| `HOTEL_AGODA_API_KEY` | *(blank while paused)* | *(blank while paused)* | Official partner hotel adapter key (separate worker only). |
| `HOTEL_RADISSON_API_KEY` | *(blank while paused)* | *(blank while paused)* | Official partner hotel adapter key (separate worker only). |

### Neon Postgres Pooled vs. Direct Notes
- **Runtime (`DATABASE_URL`):** Always use the Neon **pooled** hostname (`*-pooler.*.neon.tech` with `?sslmode=require`). `@tripbuilder/db` automatically drops `max` connections to `3` and `idleTimeoutMillis` to `10s` when `process.env.VERCEL` is set so serverless bursts do not exhaust PgBouncer connections.
- **Migrations (`DATABASE_URL_UNPOOLED`):** Always run `psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f ...` from CI or a controlled shell against the **direct** (non-pooler) Neon endpoint; PgBouncer transaction pooling can break session-scoped DDL/advisory locks.
- **Branching:** Pair Vercel Preview deployments with isolated Neon preview branches so preview tests never touch production observations.

---

## 3. Vercel Cron Limits & Separate Extraction Worker Plan

**Do NOT run 110-city or multi-provider extraction sweeps inside Vercel HTTP functions or Vercel Cron:**
- **Vercel Cron Limits:** Hobby tier allows max 2 cron jobs, once-per-day frequency, and short function timeouts (10s–60s); Pro increases limits but still bills per GB-hour and lacks long-lived HTTP 429 cooldown state across cold starts.
- **No Active Crons Shipped:** `src/apps/web/vercel.json` intentionally defines **zero `crons`** while `REFRESH_PAUSED=true`.
- **Separate Worker Plan (when explicitly unpaused later):**
  1. Run `@tripbuilder/workers` (`BoundedLaneScheduler`) outside Vercel on **GitHub Actions scheduled workflows** (free/low-cost, explicit manual `workflow_dispatch` + concurrency group) or a small single-instance worker (**Fly.io / Railway / Cloud Run Jobs**).
  2. Worker connects to Neon Postgres (`DATABASE_URL`), checks `REFRESH_PAUSED` and `provider_refresh_runs` cooldowns first, writes validated rows + named gaps into `price_observations`, and exits cleanly.
  3. Vercel web/API routes remain **100% read-only against cache/Postgres** and pure-TS solver compute (zero outbound provider API latency or spend on user page loads).

---

## 4. GitHub Import Steps (When You Choose to Deploy)

1. Push repository to a private GitHub repo (confirm `.gitignore` excludes `.dev/`, `.env*`, `node_modules/`, `.next/`).
2. In Vercel Dashboard: **Add New → Project → Import Git Repository**.
3. Set **Root Directory** to `src/apps/web`. Confirm Vercel auto-detects `Next.js` and picks up `src/apps/web/vercel.json`.
4. Add environment variables from Section 2 (`REFRESH_PAUSED=true`, `ENABLE_DEV_VERIFY_ROUTES=false`, Neon `DATABASE_URL`).
5. Run schema migrations once against Neon direct endpoint (`DATABASE_URL_UNPOOLED`):
   - `001_core_schema.sql`
   - `002_validation_tables.sql`
6. Trigger first **Preview** deployment on a feature branch before promoting to Production.

---

## 5. Preview vs. Production Checklist

### Preview Checklist
- [ ] `REFRESH_PAUSED=true` verified via `GET /api/refresh/status`.
- [ ] Connected to isolated Neon preview branch (or sample-data mode if DB unset).
- [ ] `GET /`, `GET /trips/demo`, `GET /explore`, `POST /api/solve`, `GET /api/destinations`, `GET /api/snapshots?id=demo&format=html` return `200`.
- [ ] `GET /dev/verify` returns `404` when `ENABLE_DEV_VERIFY_ROUTES=false`.
- [ ] Mobile `390px` smoke check: zero horizontal overflow, sticky total recalculates live, estimate quarantine & named gaps visible.
- [ ] Zero personal account data, credentials, or booking buttons anywhere in DOM or HTML export.

### Production Checklist
- [ ] `ENABLE_DEV_VERIFY_ROUTES=false` locked in Production env vars.
- [ ] `REFRESH_PAUSED=true` locked until explicit budget approval.
- [ ] Security headers confirmed (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, plus CSP on `/api/snapshots?format=html`).
- [ ] Bookability claim ceiling respected: no `"bookable"` or `"least money"` copy until `bookability_audits` passes `>=14/15` within 2% with `0` P0 defects.
- [ ] Vercel Spend Management hard cap + Neon compute cap enabled before sharing URL.

---

## 6. Spend & Budget Guardrails

1. **Vercel Spend Management:** Set a monthly hard spending cap (e.g., `$0` on Hobby or explicit `$10–$20` cap with pause-on-limit on Pro) and email alerts at 50% / 75% / 100%.
2. **Serverless Compute Cap:** `vercel.json` caps `/api/**` at `maxDuration: 15s`, `memory: 1024 MB`. Static routes (`/`, `/explore`) prerender at build time (`○ Static`).
3. **Neon Postgres Cap:** Enable **autosuspend** (default 5 min idle), cap autoscaling compute units (e.g., `0.25–0.5 CU`), and set storage/egress alerts.
4. **Provider & Token Cap:** `REFRESH_PAUSED=true` enforces `$0` provider spend by default; Phase 2 governor (`ADR-006`) enforces hard per-run call/token caps (`0/≤2k` cache, `≤12/≤8k` 1-city, `≤60/≤25k` 5-city) and `429` hard-stop backoff (`15m → 30m → 1h → 4h`).
