# TripBuilderPort — Project Instructions (Always-On)

Priority: **truth > parity > interfaces > speed > features**.
Phase 1 = faithful portable rebuild (`src/`). Phase 2 = travel-agent layer (design-only; incorporate `TRAVEL_AGENT.md` when provided).

## Intake on model switch
Before building, read: `GEMINI.md`, `src/docs/INVARIANTS.md`, `src/docs/STATE.md`, `src/docs/DECISIONS.md`, latest entries in `CHAT_STATUS_LOG.md`. Treat `CONTEXT.md` as archive, not wholesale prompt. Continue queued work from STATE/log; do not restart completed milestones.

## Resource & Model Policy
- Routine/mechanical work: economize tokens; lighter/faster models when routing allows; `@path` pointers; brief specialists with INVARIANTS + DECISIONS + one ticket + exact fixtures; deterministic scripts over narration; specialist returns ~300w DONE/DOING/BLOCKED/NEXT/RISK; max 3–5 parallel disjoint files, frozen contracts, verifier != builder.
- Intensive work authorized more effort: architecture, truth invariants, security, solver/utility parity, release verification. Slight degradation OK routine, not truth/math/security/architecture.
- Escalate only ambiguity, truth conflicts, security/privacy.

## Control Docs & Hard Stops
- Control docs: `src/docs/INVARIANTS.md`, `src/docs/STATE.md`, `src/docs/DECISIONS.md`, `src/docs/FIXTURE_MANIFEST.json`, `CHAT_STATUS_LOG.md` append-only timestamped secrets-redacted.
- Git milestones: all-tests-pass = commit + annotated tag + log; never tag red.
- Hard stops: `REFRESH_PAUSED=true` default; never book/purchase/transfer; zero personal account data/balances/credentials/BYOK; no Google Flights scraping, no TheTravelClub.ai, no AI imagery; estimate/gap dollars quarantined out of totals/CSV/exports; no bookable/least-money claims until >=14/15 proof passes.
- Deployment decisions: private GitHub repo, Vercel Hobby, free Neon Postgres, default vercel.app domain, no payment/domain purchase without Jacob explicit approval. Preview first unless Jacob chooses production.
