# TripBuilderPort — Legal, Privacy, Accessibility, Logging & Backup Drafts

> **Status:** Draft operational policies for Preview / Hobby launch (review before commercial public launch). No personal account data, no booking/payment processing, `REFRESH_PAUSED=true`.

---

## 1. Privacy Policy (Draft)
- **Zero Personal Financial Data:** TripBuilderPort does not connect to bank accounts, credit cards, loyalty accounts, or booking portals. Any rewards program names or preferences entered in Dream Flow remain strictly in your browser session unless you explicitly copy a Plan Code or save an anonymized snapshot.
- **No Third-Party Ad Trackers:** No cross-site ad pixels, no Instagram/TikTok embeds, no personal profiling.
- **Server Logs & Rate Limiting:** API routes (`/api/solve`, `/api/destinations`, `/api/snapshots`) use ephemeral in-memory rate-limit counters (first-hop IP hash/prefix) that automatically expire in 60 seconds and are never persisted to Postgres.
- **Offline HTML Exports:** Exported single-file HTML snapshots contain zero external scripts, zero remote image requests, and zero tracking beacons.

## 2. Terms of Use & Non-Booking Disclaimer (Draft)
- **Decision-Support Only — Not a Travel Agency or Booking Engine:** TripBuilderPort prepares, compares, and structures trip options. It never books flights, hotels, or excursions, never charges payment methods, and never transfers loyalty points.
- **Truth & Price Freshness:** Every price carries a named source and `fetched_at` timestamp. Fares and room availability change rapidly. Modeled/estimated solver outputs are quarantined and labeled `"estimate"` and are never checkout quotes.
- **Claim Ceiling:** Until a live bookability audit passes `>=14/15` within 2% at checkout with `0` P0 defects, TripBuilderPort displays `"Cheapest found at [named source, fetched-at]; prices will move; not checked: [list]"` and never guarantees lowest market price or live bookability.
- **Outbound Links:** Users click through to official airlines, hotels, or licensed partners to verify exact listing terms, taxes, baggage, and cancellation policies before purchasing.

## 3. Accessibility Statement (WCAG 2.2 AA Draft)
- **Target Standard:** WCAG 2.2 Level AA across Desktop (`1280x800`) and Mobile (`390x844`).
- **Implemented Controls:**
  - Color contrast `>=4.5:1` for normal text and `>=3:1` for interactive control boundaries across both light and dark modes (`prefers-color-scheme`).
  - Skip-to-main-content link (`#main-content`), `3px` `:focus-visible` outlines, `scroll-margin-top`/`scroll-padding` for Focus Not Obscured (`SC 2.4.11`), and `Escape` + focus return on dialogs.
  - `>=44px` minimum touch targets (`SC 2.5.8`), responsive zero-overflow stacked breakdown ledger at `390px`, `aria-live="polite"` on dynamic totals and filter counts, `aria-invalid` + `aria-describedby` + non-color error cues, and full `@media (prefers-reduced-motion: reduce)` support.
- **Known Limitations / Feedback:** Interactive maps (Phase 2) and third-party outbound booking sites are outside our control; accessibility issues can be logged via repository Issues.

## 4. Logging, Error Reporting & Observability Plan
- **Vercel Runtime Logs:** Structured JSON error logs on `5xx` API failures only (never logging request bodies containing user text, headers with `Authorization`/`Cookie`, or env secrets).
- **Health Endpoint:** `GET /api/health` (`Cache-Control: no-store`) reports `{ status: "ok", version, refreshPaused, devVerifyEnabled, timestamp }` for uptime probes.
- **Optional Future Error Tracking (Phase 2):** Sentry Free tier (5k errors/mo) with `beforeSend` PII scrubber stripping cookies, IPs, and query strings.

## 5. Database Backup & Restore Plan (Neon Free Tier)
- **Point-in-Time Restore (PITR):** Neon Free tier includes built-in history retention (up to 24h / branch restore). Before any schema migration, create a named Neon branch snapshot (`pre-mig-YYYY-MM-DD`).
- **Logical Export (`pg_dump`):** Run weekly or pre-migration `pg_dump "$DATABASE_URL_UNPOOLED" --format=custom --no-owner --no-acl -f backup.dump` (kept out of git via `.gitignore`).
- **Tested Rollback:** Both `002_validation_tables.down.sql` and `001_core_schema.down.sql` are verified end-to-end against Postgres 16.11 (`0` leftover objects in `public` schema).
