# Image cache ticket — 110 city view (Jacob, 2026-12-15)

Cache images somewhere durable so they are always in the app, especially 110-city view. Antigravity portion must be able to store them and app must use cached copies directly, not hotlink fragile/expiring URLs.

Requirements:
- Store licensed real photos in repo/app public assets or object storage abstraction suitable for Vercel; local Antigravity path must work offline.
- Manifest per image: city/entity, local path, source URL, license/attribution, fetched_at, dimensions, hash, alt text. No AI imagery, no Instagram/TikTok/Wikipedia photo-page links, no repeats/wrong-city.
- App components read manifest/local paths first; remote URL only as provenance/fallback, never required for render.
- Dedupe by hash/perceptual hash; optimize/resize variants (card/detail), lazy-load, width/height to avoid CLS.
- Verify all 110 cities have cached image or named gap; broken-image test desktop+390px; gates/commit/tag only green; append CHAT_STATUS_LOG.md.
- Respect REFRESH_PAUSED: use already-available/static-example/manifest images first; any new fetching tiny, licensed, cache-first, no scraping prohibited sites.
