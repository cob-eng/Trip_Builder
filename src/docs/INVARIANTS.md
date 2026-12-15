# TripBuilderPort — Non-Negotiable Invariants

Priority: **truth > parity > interfaces > speed > features**. Phase 1 = faithful portable rebuild; conversational travel agent = Phase 2 design only.

## 1. Truth & Money Discipline
- **Money types:** Integer minor units (cents) only. `BookableMoney` and `ModeledMoney` are strictly separate types.
- **Estimate quarantine:** Items with `status: 'estimate'` or `'gap'` NEVER enter bookable totals, CSV totals, PDFs, or headline prices. Modeled solver runs carry an explicit quarantine banner.
- **Provenance:** Every non-gap price carries `{ source, fetchedAt, staleAfterHours }`. Staleness TTLs: flights 1h, hotels 24h, excursions 168h.
- **Named gaps:** Every `status: 'gap'` requires `valueCents === null` and a valid `gapReason` (`no_coverage | provider_cooldown | portal_gated | not_researched | beyond_booking_window | no_bookable_option | login_wall | unverified_date_slot | unaligned_dates`).
- **Same-date alignment (17/110 rule):** Combined flight+hotel headline total requires `flight.arrivalLocalDate === hotel.checkInDate && flight.returnDate === hotel.checkOutDate`. Otherwise headline total is `null` (`unaligned_dates`) and components stay un-summed.
- **Partial-total relabeling:** If any selected stop/shape includes an unpriced night, sticky bar, ledger, and exports relabel `"Partial total — <missing> excluded"`.
- **Claim ceiling (fail-closed):** Never emit `"bookable"` or `"least money"` claims unless `bookability_audits` passes Track A `>=14/15`, Track B `>=14/15`, `>=90%` within 2%, and `p0_defect_count === 0`. Default copy: `"Cheapest found at [source, fetchedAt]; prices will move; not checked: [list]."`.

## 2. Solver & Utility Parity
- **Algorithm:** Exact time-expanded DAG shortest-path DP (`day × city × visitedMask × stayNights`), NOT LP or greedy.
- **Directional dated arcs:** `p(u->v, d) !== p(v->u, d')`. Never price extensions by outbound hop alone.
- **Re-optimized marginals:** `marginal(ext) = total(bestWith) - total(bestWithout)`, both sides re-optimized; give-ups come from the same subtraction.
- **Tuned utility v2:** `normalized_exp` default (`A_i * (1 - exp(-n/(1.29*tau_i))) / (1 - exp(-1/(1.29*tau_i)))`); `λ=66` (`65.55`), `B=1.14/0.55/0.27/0.13` (`decay=0.48`), `μ=241` (`240.60`), `anchor=1.59`, `tauScale=1.29`, `routePrior=1.51`, `friction=34` (`34.30`/door-hr).
- **Door-to-door hours:** Ground `<=483km` (non-island): `km/72.4205 + 1.0`. Flight: `km/804.672 + (domestic ? 1.5 : 2.0) + 0.5`.
- **Pace invariance:** Pace dial (`slow/balanced/fast`) scales `B_k`, `μ`, `anchorDepth`; NEVER mutates `tau_i` or `tauScale`.
- **Elicitation:** End users answer 5 plain-English tradeoff questions; raw `λ/μ/B` sliders stay in Advanced Mode. Keep `"Time value ($/hr)"` input visible.
- **Pure TS solver:** `packages/solver/src/` has ZERO Node/DOM/framework imports.

## 3. UI, Export & Privacy Rules
- **Robbie template (single-trip):** 9 sections in order, centered display headings, left-aligned dense detail, mobile 390px zero overflow, `>=44px` touch targets, stacked mobile hotel tiers with `"Showing"` badge, 4-across nights/split controls, explicit `"no Edit credit"` on mid-range non-Edit options. Use `"Worth deciding"`, never `"question rent ledger"`.
- **Five Cities / 110 template:** Soft teal accent hairline (`#0E7C66`), zero pink/blue segmented borders; night-toggle formula `2 * flight_pp + nights * hotel_nightly` with `>5n` labeled `"hotel-nightly extrapolation"`.
- **Media & links:** Real photos only (local/inlined in offline export) or clean text card. Zero AI imagery, zero repeats, zero remote `<img>`/`<script>`/`<link>` in static HTML exports, zero Instagram/TikTok links (YouTube only), zero Wikipedia photo page links as booking links.
- **No dev leaks:** Dev verification routes gated behind `ENABLE_DEV_VERIFY_ROUTES=true`; never in shareable snapshots or offline HTML exports.

## 4. Safety, Privacy & Cost Hard Stops
- **No booking / no actions:** Never book, buy, transfer points, reserve, or cancel.
- **No personal data:** Zero personal account balances, credentials, card numbers, or private financial details in code, fixtures, or exports. No BYOK API-key UI.
- **No scraping / banned sources:** Never scrape Google Flights, never pool credentials, never revive `TheTravelClub.ai`.
- **Refresh paused:** `REFRESH_PAUSED=true` by default; cache-first fallback preserves prior truth labels during pause/429 cooldown.

## 5. Resource & Escalation Policy
- **Routine work:** Economize Neon — Neon plans/orchestrates, Hydrogen/`flash` executes mechanical work; use `@path` (never paste/inject `CONTEXT.md`); lazy skills/MCPs; deterministic scripts over LLM; cap subagent replies `~300w`; `/compact` at pauses, `/clear` unrelated, `/btw` side questions.
- **Intensive work:** Architecture, truth-layer, security, DP solver/utility math, and verification are explicitly authorized to use higher effort, Neon, and more parallel specialists (max 3–5 disjoint, `verifier != builder`). Slight degradation acceptable on routine work, never on truth/security/math.
- **Phase 2:** Incorporate `TRAVEL_AGENT.md` when provided; design-only until Phase 1 gates pass.
