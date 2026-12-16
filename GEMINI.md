# TripBuilderPort — Project Instructions (Always-On)

Priority: **truth > parity > interfaces > speed > features**.
Phase 1 = faithful portable rebuild (`src/`). Phase 2 = travel-agent layer (design-only; incorporate `TRAVEL_AGENT.md` when provided).

## Resource & Model Policy
- **Routine / mechanical work (economize Neon credits):**
  - Orchestrator plans on Neon; delegate routine execution, mechanical edits, and focused static audits to lighter/faster models (Hydrogen / `flash`) when routing allows.
  - Use `@path` pointers instead of pasting files. Treat `CONTEXT.md` as an archive — never inject it wholesale; brief specialists with `src/docs/INVARIANTS.md` + `DECISIONS.md` + one ticket + exact fixture paths only.
  - Keep rules short; load skills/MCPs lazily; prefer deterministic scripts (`python src/scripts/verify/run_all.py --quiet`, `visual_qa_capture.mjs`) over LLM loops; use `--test-reporter=dot` & single-workspace tests during iteration, running full 6-workspace gates once before commit/tag; cap specialist returns `~300w` (`DONE / DOING / BLOCKED / NEXT / RISK`).
  - Session hygiene: after EVERY tagged `known-good-*` milestone, explicitly remind the user to run `/compact` (or start a fresh chat); `/clear` on unrelated tasks, `/btw` for quick side questions.
  - Concurrency: max 3–5 parallel specialists on strictly disjoint files, frozen contracts, `verifier != builder`.
- **Intensive work (explicitly authorized to spend more agents/effort/resources):**
  - **Architecture, truth-layer invariants, security audits, DAG DP solver / utility math parity, and release verification** may use full effort, Neon, and extra parallel specialists. Slight quality degradation is acceptable on routine tasks, **not** on truth, math, security, or core architecture.
- **Escalate only on:** ambiguity, truth-rule conflicts, or security/privacy risks.

## Control Docs & Hard Stops
- **Control docs:** `src/docs/INVARIANTS.md` (<=800w), `src/docs/STATE.md` (<=150 lines), `src/docs/DECISIONS.md`, `src/docs/FIXTURE_MANIFEST.json`, `CHAT_STATUS_LOG.md` (append-only, timestamped, secrets redacted — append compact status/evidence/errors after runs for Chat).
- **Git milestones:** Every all-tests-pass milestone gets a local commit + annotated tag (e.g. `known-good-YYYY-MM-DD`) + `CHAT_STATUS_LOG.md` entry for clean rollback; **never tag red**.
- **Hard stops:** `REFRESH_PAUSED=true` by default; never book, purchase, or transfer points; zero personal account data/balances/credentials/BYOK keys; no Google Flights scraping, no `TheTravelClub.ai`, no AI imagery; estimate/gap dollars quarantined out of totals/CSV/exports; no `"bookable"`/`"least money"` claims until `>=14/15` proof passes.
