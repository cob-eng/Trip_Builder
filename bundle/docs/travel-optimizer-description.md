# Travel Optimizer — detailed description

**As of:** December 15, 2026 (morning, America/New_York)
**Status:** Working prototype system built inside Muse over Dec 13–15, 2026. Not a launched product, not bookable end-to-end, nothing in it books, buys, transfers points, or sends messages on its own. Every purchase/booking decision stays with the human, who sees exact totals first.
**How to read this:** every claim is tagged implicitly by section as **implemented** (running today), **modeled** (math/research with quarantined placeholder dollars), or **planned** (designed, not built). Where a number is modeled rather than live, it says so.

---

## 1. What it is, in one paragraph

Most travel tools optimize one leg, one hotel, or one points currency at a time. AI planners draft itineraries narratively. This system optimizes the **whole trip jointly**: which stops, in what order, how many nights each, on which dates, flown/hoteled how, paid for with which mix of cash, miles, points, expiring credits and certificates — scored by an explicit dollar-denominated utility function with diminishing returns per city, a variety bonus for extra stops, travel-friction costs, and a user-facing tradeoff parameter. Every price carries a named source and fetch timestamp; anything unverified is a named gap, never an estimate folded into a total. The output is a small set of ranked/Pareto options with explicit give-ups ("adding Madrid costs $X re-optimized and takes 2 nights from Lisbon"), not one oracular answer.

The originating use case was a friend's honeymoon (St. Louis → Athens → Crete → Santorini → Paris layover, Aug 2027, long-haul already booked on points); the reference case for the payment-routing depth is Jacob's own 21-night China trip with his brother (Mar 31–Apr 21, 2027, unbooked).

## 2. Surfaces (implemented)

There are several distinct artifacts, deliberately separated into dev vs. shareable:

| Surface | What it is | Shareable? |
|---|---|---|
| **Trip Optimizer Dev** | The live interactive tool: natural-language dream-trip input, date range, rewards wallet, solver, data store, utility test panels, verification panel (dev-only by design) | No — dev/internal, contains verification and live-data machinery |
| **110 Destinations 2027** | Grid/matrix of 110 cities with summer price extraction, heatmaps, city detail | Regenerated Dec 15 from the completed data-store snapshot only (no refresh/provider calls), restricted to the six sampled summer departures Jun 1–Aug 10, 2027; city detail mirrors the Robbie/China layout exactly, with 5/7/10/14-night toggle (hotel-nightly extrapolation, labeled). Headline totals only where flight+hotel align on the same date: 17/110 cities (cheapest Medellín $1,107 on Aug 10; median best-date $1,604); the other 93 name the gap with components un-summed. Exported as HTML/assets zip for direct sharing; public link still serves the previously shared version |
| **Five Cities Summer 2027** | Grid/city template surface; its map view is the design reference for browsing | Static snapshot shared |
| **Robbie Honeymoon Trip** | Clean static single-trip report: value/luxury hotel toggles, credit split-stays, excursions, transport, breakdown, CSV/copy export, extension scout | Yes — shared with the friend; no account data, no dev controls |
| **China Trip Report** | Same report template at full depth: nine itinerary shapes, each driving its own cities/sights/hotels/hops, Edit/Select credit routing, miles shortfalls, booking calendar | Yes — published Dec 15 with Jacob's explicit approval |
| **Greek Isles / prototype / 10-city / dashboard variants** | Earlier forks and test surfaces | Various static snapshots |
| **Jacob Mission Control** (Dec 15) | Adjacent: deadlines, open decisions kanban, proof packets, data-store status | Private |

Only static snapshots can be publicly shared; the interactive/fullstack tool and its stored data stay inside Muse. Every publish/re-share requires Jacob's explicit tap; later edits do not auto-update a shared link.

## 3. The dream-trip flow (implemented in Dev)

1. **Blank slate input.** Top cluster: "Describe your dream trip" (natural language), date range, "Your rewards." No default destination is pre-filled.
2. **Guided choices before a full query** — the "choose your own adventure" layer: e.g. "3 days in Mykonos sound good? 2 in Athens? Want a Rome extension?" — so compute isn't wasted on a full solve before preferences are known. (Direction set Dec 14; elicitation-question mapping to parameters is designed, implementation partial.)
3. **Auto-population** after entering a trip: basics, flights, best-deal date ranges. **Top 5 date ranges** ranked; tapping one selects it and re-populates.
4. **Objective toggles:** lowest total / price-per-night / max utility. λ (dollars per util) slider; pace control (slow/balanced/fast); time-value ($/hour) input; checked-bag count; sit-together toggle.
5. **Rewards wallet:** points/miles input collapsible, customizable by program via searchable dropdown (not free-typed program names), entered once on the main tab and applied everywhere. No bring-your-own-API-key UI — almost nobody has a key; award data is checked opportunistically where free coverage exists and quietly skipped otherwise.
6. **Extension scout:** nearby/cheap additions (forums + flights under ~2h, rail/ferry under ~3h door-to-door), each with re-optimized marginal cost and the give-up stated. Prominent in the dream tool; at the bottom in fixed-flight snapshots like Robbie's.
7. **Excursions with checkmarks** and dynamic re-pricing; food-first and museums/old-towns shelves (utility forms researched; food shelf is a non-additive function of cuisine quality and overall cost, no personal taste baked in).
8. **Verification panel — dev only.** Jacob's explicit rule: it never ships in production.
9. **Exports:** PDF and CSV full-trip-plan export, copy-summary, ICS. Truth ledger reconciles across headline, breakdown, PDF, CSV.

## 4. Solver / combinatorics (implemented)

- The problem is **not an LP** (an LP buys 0.4 nights in Madrid). It is a **shortest-path DP on a time-expanded DAG**: state = day × city × floors-satisfied mask, with directional, dated hop arcs. A small MILP layer is the design for fixed-skeleton credit/split-stay/offer assignment (HiGHS WASM candidate; not yet needed).
- Anchors + ≤2–3 prefiltered extensions make it exact; unbounded orienteering is NP-hard and the subset-DP wall is ~20 candidates (~944M states), so corridor prefiltering (hop ≤5h door / ≤2.5h flight, no backtracking, cap ~8 candidates/pair) is load-bearing, not an optimization nicety.
- Scale in practice: a June-departures grid ran **9,690 combos**; multi-city DP runs were 154,980 states (from 343,380 naive) with an invariant check of **41,200 itineraries, zero violations** (14n total, floors, ≤3 extensions, unique stops, hop validity). The 66-pair Europe matrix + 10 trips re-solve in ~1.7s headless. Custom DP is ~200 lines of TypeScript — exact and auditable.
- **Marginals are always re-optimized:** `marginal = total(best with) − total(best without)`. Never the price of a hop alone — that was a real early bug (return hops priced as if outbound). Give-ups use the same subtraction.
- Exactness is over fetched/modeled arcs, not over the live market. Fetching, not solving, is the bottleneck. Greedy search was tested and rejected (cheap outbound, misses expensive return).

## 5. Utility model (implemented in test panels; tuned coefficients not yet applied to the planner solver)

### 5.1 Form

$$V(n,S) = \lambda\left[\sum_i A_i\,(1.29\tau_i)\left(1-e^{-n_i/(1.29\tau_i)}\right) + \sum_k B_k + 1.51\,R(S) + 1.59\,D(S)\right] - C - 34H - 241\cdot\text{hops}$$

- $A_i$ = city quality level; $\tau_i$ = city depth/capacity (how many nights before satiation); $n_i$ = nights.
- $B_k$ = diminishing variety bonus for the k-th extra stop: **1.14 / 0.55 / 0.27 / 0.13**.
- $R(S)$ = established-route prior (routes blogs/forums/experts actually run get extra weight — "expert human feel").
- $D(S)$ = anchor-depth term (reward for giving anchor cities real depth beyond ~3n).
- $C$ = modeled trip cost; $H$ = door-to-door travel hours at **$34/hr** friction; **μ = $241/hop** fixed penalty; **λ = $66/util**.

Exponential satiation was chosen over power/Cobb–Douglas-across-cities on principle: finite marginal utility at zero nights makes stop *exclusion* endogenous, whereas Inada conditions (infinite marginal at zero) force floors/caps to do utility's job — empirically, anchor floors bound 97% of the time under the power form. Cobb–Douglas belongs in quality-over-characteristics (food/beach/sights, CES-testable), not across cities. Linear utility was rejected 5/5 in testing (it parks 8–11 nights in the cheapest city).

### 5.2 City quality and capacity (design + hand priors; measurement planned)

- Raw star ratings compress (a 4.4–4.7 band) and are culturally biased (extreme vs. midpoint responding; Tabelog 3.5 ≈ top 3% vs. Google 4.5 compression). Naive within-city z-scores erase between-city level (Tokyo ≡ mediocre city). The design is **two-level**: excursion quality z-scored against a platform × reviewer-origin × category pool, Bayesian-shrunk by review count; the city's **tail depth** (soft count of high-z excursions, diversity-deduped) feeds capacity $\tau = \tau_{min} + \beta\log(1+N_{eff})$, and level feeds $A$.
- No single "Asia effect" — Chinese extreme responding, Japanese midpoint, Indian level-up are different cells, calibrated from data/overlap, never stereotype priors.
- Today $A/\tau$ are **hand-set calibration priors**, not measured ratings. Falsifier on record: if τ-from-excursion-tail doesn't beat τ-from-log-population at predicting published itinerary nights, drop it.
- Stay-length findings: small cities 2–3n, mid 3–5n, deep cities 4n in a 14n trip / 6n in 21n / 8n in 28n at λ80; 7–10n is basecamp/slow pace, a separate control — never inflate τ to get it. Pace scales variety/stop-cap, never τ (identification).

### 5.3 Tuning (Dec 15, simulated method of moments)

- 172 pools (10 trips: 5 Europe + 5 Asia; 162 Europe anchor pairs, corridor-constrained ≤1200km), 14n, same DP. 6,000 parameter sets (random + local refinement), MAP-regularized toward hand priors (unregularized search runs to box bounds — moments don't identify overall scale). ~3.5 min local CPU, zero model tokens for the search. Split-sample CV; train-Europe/test-Asia holdout.
- **Before/after:** moment loss **8.38 → 0.87**; stops **4.99 → 3.69** (3×54, 4×118); anchors 3.56n → **4.13n** (79% in 4–5n); expert stop-set **F1 0.75 → 0.90** (recall 1.00, precision 0.82); pace dial goes from dead (5/5/5) to live (3.4/3.7/4.4); chained-vs-two-city cost median −3.1%, range −17.1%…+4.6% (no cost explosion — chained trips are often *cheaper* because extension-city hotels undercut anchor hotels).
- Asia holdout: F1 0.84, stops 4.20, gravity 0% — direction transfers, exact coefficients shouldn't be over-read (5 trips).
- Identification: λ/μ direction stable across prior weights, exact point is not; τ-scale and λ are the high-stakes parameters (±25% moves loss most); route prior is flat (only 10 pools see it). λ basin ~$55–90; below ~$40 moments can't be hit at any other coefficients.
- **All tuning dollars are quarantined model priors** (2 travelers, fare-band long-haul, catalog hotels), not live/bookable. Tuning calibrates to stated pacing intuition + expert overlap; it does not estimate demand.
- End users will not tune coefficients: tradeoff questions set parameters behind the curtain; sliders are advanced mode. ("Most people don't like getting freaky in the spreadsheets.")

### 5.4 Expert validation corpus

- **244 published routes** scraped/collected Dec 15 (Europe 119, Asia 125; Intrepid, G Adventures, Contiki, EF, Lonely Planet, Rick Steves, Wikivoyage, ~40 blogs), 237 with complete nights, effective n ≈ 223–231 after near-duplicate family adjustment. Powered to detect ΔJaccard ≈ 0.045 pooled.
- Experts run fast: mean 10.0 nights, median 4 segments, 2.05n/stop; 12–15n routes ~5.5 segments at 2.38n/stop vs. Jacob's preferred 3–4 stops / 4–5n anchors. Tuning explicitly decides how much expert pace to chase rather than copying it.
- Geography (958 hops): median hop **107 miles**, 68.4% ≤150mi, 89.4% ≤300mi, 75.8% single-country; nights rise with hop distance. Conclusion: flat hop penalty is the wrong shape — μ should be μ₀ + friction×door-hours with airport buffers (90 min domestic, 2h international), scored hop-conditionally. Distance doesn't matter; door-to-door time does.
- Initial overlap before tuning: mean Jaccard 0.52 at λ40 (Asia 0.65, Europe 0.40), nights MAE 1.12. Worst case (Athens+Istanbul, J 0.22) was a catalog/corridor gap (missing Meteora/Delphi/Cappadocia etc.), fixed by catalog expansion (+23 hand priors), not by coefficient tuning — a standing rule: don't tune coefficients to fix pool gaps.

## 6. Data store and extraction (implemented; refresh paused Dec 15)

- **110-destination summer extraction**: June–August 2027, 6 sample dates per city, 28 batches of 4 places, up to **4 parallel bounded lanes** (3 main + 1 flight-only top-up for gap cities), rotating provider primaries.
- Status Dec 15: **110/110 cities completed, 94 with prices, 1,526 priced rows** (882 flight + 644 hotel), 3,927 total summer rows, flight gaps 0. The Muscat/Maui flight top-up landed Dec 15 at 8:48 AM EST, completing the run; a later force-restart reset the progress counter, so a restore path was added that reinstates the completed epoch and drops the superseded lanes — no re-extraction needed.
- Providers: **Duffel** for flights (bookable total, airline/flight/airports/times/stops/duration/cabin/fare class/bags/change-refund terms; excludes what it can't sell), official airline pages as alternate primary; **Expedia / Agoda / Radisson / official hotel sites** rotating for hotels; Ticketmaster (events), FlightAware (status), Places (price level), Car Rental Brain. TheTravelClub.ai was removed Dec 14 at Jacob's direction (manual approval per pull, opaque provenance); historical rows remain labeled.
- **Resilience rules:** cache-first, fetched-at + stale labels on everything, per-provider 429 cooldowns (Duffel/Agoda hit them repeatedly), route around blocked providers, partial refresh preserves labels, viewing/export never blocks on refresh. Background extraction pauses during foreground test runs and resumes after. A 20-minute watchdog kept lanes alive overnight. On Dec 15, after 110/110 completed, all refresh jobs (20-minute watchdog, weekly summer extraction, 6-hour price refresh) were paused because extraction was very expensive token-wise; reports now regenerate from the existing snapshot with cached/stale labels.
- Storage is not the bottleneck (~4.8MB for the first 1,421 rows; 142GB free). Provider rate limits and exact-night coverage are.
- Award/rewards portals have **no issuer public API** (Chase/Capital One/Amex/Citi). Portal prices are pulled only in Jacob's own approved browser session, or estimated as cash÷1¢ and labeled manual-verify, or pasted exactly by the user. No credential pooling, no scraping other people's accounts. Seats.aero only where free coverage exists. Viator affiliate API is gated behind an identity verification that failed Dec 14 (retry pending) — excursion pricing uses official/OTA pages meanwhile.

## 7. Truth rules (implemented, load-bearing)

This is the product stance, learned from failures:

- Every price/photo/claim traces to a **named source + fetched-at timestamp**. Cached/stale is labeled with age.
- **No estimate or placeholder dollars in totals, PDFs, or CSVs.** Unverified items are named, reason-coded gaps (no coverage / cooldown / portal-gated / not researched / beyond booking window / no bookable option) and excluded from totals; partial totals relabel themselves.
- Claim ceiling: "cheapest found at [named source, time]; manual-verify portals; contingent items named; not checked: [list]." Never "least money" or "bookable" until the retest gate passes (§10).
- Contingent value (e.g. credit stacking that may not combine) is flagged contingent, never presented settled.
- Real photos depicting the actual place/experience only, 16:10, no repeats, **zero AI imagery**, no Wikipedia/illustrative/caption-text images; a clean no-photo card beats a wrong photo. Locally stored assets, no expiring URLs.
- Bags/seats/door-to-door derive from the *picked* flight (airline, fare class, airports, times, layovers, bag fees, seat terms) and recompute on change; unverifiable fields are labeled, never invented.
- Hotel location is the biggest feature, weighted above price and amenities; unpinned hotels get geocoded from address for map pins, never guessed.

## 8. Payment routing / rewards depth (implemented in reports)

The China and Robbie reports carry full payment routing, e.g.:

- **Chase Sapphire Reserve Edit credits:** two $250/yr, prepaid "Pay Now," 2+ nights, Edit property, charged to CSR; one credit per booking; 4-night stays split 2+2 to deploy both; 2026 credits must charge by Dec 31, 2026 11:59pm ET even for 2027 stays; cancellation can reverse the credit. Terms verified in Jacob's portal Dec 14. Select/IHG $250 credit stacking with Edit is **contingent/unverified**, labeled as such.
- Robbie allocation: cheapest Edit hotels Athens $1,088 / Chania $2,787 / Santorini $2,059 gross; net $4,934 across four credits (2026+2027); luxury tier $8,911 net; Dec/Jan booking timing sequenced so non-refundable Chania books last. Capital One points as eraser floor at 1¢ for one-night stops credits can't touch.
- China: nine shapes each recut hotel/value-luxury/credit capture ($1,100 current plan vs $850/$600 alternatives, stranded-credit warnings), miles shortfalls named (United short 16,555; AA second return short 25,133 at Dec 15 balances), booking calendar (Dec 15/23/28/31, Jan Mondrian), all-in winner ~$4,737–5,983 cash + miles vs current ~$5,253–6,527 — modeled saving ~$500, explicitly not the ~$2,000 a subtotal suggested. That correction is the truth discipline working as intended.
- Booking sequence design: refundable holds first, award space confirmed, **irreversible points transfers last and gated**, exact totals shown before any human click.

## 9. Excursions, photos, feel (implemented)

- Excursion research is forum-first for discovery (Reddit/forums/blogs), official sources for identity, official/OTA (Viator/GYG/Klook/Tiqets/Headout/Musement/passes) for price. A candidate needs forum signal + official identity + a priced source to enter totals.
- Reports group excursions by stop with a couple of anchor excursions default-on across the trip and the full browsable list available; luxury/unusual add-ons default off. Robbie: 23 excursions, 20 with large real photos, 3 honest text cards.
- "Feel" layer: YouTube walkthrough links per city/sight (Jacob has no Instagram/TikTok; YouTube only), real photos everywhere, dynamic adventure/extension pictures — users must get a feel for what they're doing, not a list of words.
- Seasonality: each city gets a suggested time of year from cultural events + weather; stay/entry/season links go to booking pages, not Wikipedia.

## 10. Validation and honest limits

- **Bookability proof (Dec 14, pre-registered): FAIL.** 5 cities × 3 line items (flight/hotel/excursion for 2), blind quotes vs live verification. Artifact bookable **0/15** (bands only, no named selectable option); strict market-bookable 0/15 headline, 7/15 generous; in-band 7/10 (flights 5/5, hotels 2/5 — hotel bands miscalibrated high, cheapest spec hotels 53–73% below quote in 3 cities); median |price error| 12.63%, max 73.03%. Recompute checks 15/15 passed. Fix brief: fail-closed labeling, selectable named options with checkout totals, arrival-coherent hotel nights, recalibrated hotel bands with a defined quality floor, frozen product spec (Basic vs Main, max duration), date-specific excursion availability. **Retest gate: ≥14/15 guest-checkout-verified within 2% before any "bookable" claim.** The Dec 14–15 live extraction (named Duffel offers, exact-night Expedia/Agoda hotels) is the response to this failure, not yet re-proven.
- Verification panel history: 57/60 checks at one point; known failures were plan-code round-trip, full-roster summer ranking, live-store outliers. Not claimed passing.
- Utility inputs ($A/\tau$, hotel priors, hop fares in tuning) are hand-set; coefficients are calibrated to intuition + expert overlap, not estimated demand. China/Robbie modeled dollars are quarantined from live-priced ledgers.
- Award space, portal prices, and exact-night hotel inventory move; freshness banners say when prices were checked and that they will move. August 2027 excursion slots mostly aren't on sale yet — from-prices labeled.
- Compute/token cost is a real constraint Jacob tracks: thoroughness is worth a few percent more, not a multiple. Extraction lanes and watchdog cadence are budgeted accordingly.

## 11. Uniqueness / competitive position (research, Dec 15)

No consumer product found jointly chooses stops, order, nights, and dates against live prices under an explicit dollar satiation utility with a user tradeoff parameter. Components are commodity: orienteering/MDCEV satiation in academia (decades old), cheapest-order at Kiwi Nomad, joint order×dates×flights+hotels cost minimization at **Fortrip** (closest threat — if it adds stop/nights choice under a quality model, the remaining delta is explicit utility + z-quality + truth labels), LLM drafting at Layla/Mindtrip/Google, commission×conversion ranking at OTAs (disclosed). Genuinely uncommon combination: joint extensive+intensive margin with re-optimized marginals; explicit λ with breakpoints ("Madrid wins above $X/util"); excursion tail-depth → city capacity if validated; truth-only pricing discipline. Moat today: none technical (solver ~200 lines). Moat if executed: calibrated parameters + choice data + trust + distribution. Incumbents' commission/LLM incentives are the temporary shield.

## 12. Architecture and portability

- Built as Muse artifacts: Dev is fullstack (stored observations/settings/snapshots in the Muse environment, declared connector actions for Duffel/Expedia/Agoda/etc., background extraction lanes + watchdog cron); reports are static.
- **Static reports are portable**: export single HTML, host anywhere, run locally.
- **The interactive optimizer is not lift-and-shift portable**: backend/database/extraction live in Muse. A real port is a rebuild — frontend, API, Postgres, solver as a pure TypeScript library (the DP and utility math transfer directly), extraction workers as scheduled jobs, migrated price observations. UI templates, truth-label rules, tuned coefficients, expert corpus, and research transfer; infrastructure doesn't.
- Agent system around it: builder / checker-verifier / deal scout / price agent / UX agent / data-legal agent / GTM agent / coordinator in a build-check-fix-recheck loop, ~4 agents in parallel, phase-timed with a bottleneck case study (Robbie: data acquisition was the clock; UI passes were 1–3 min once data existed; serial builder queue and provider rate limits were the bottlenecks). Jacob directs verbally/product-side and does not code it himself; a coding-LLM manager workflow (Antigravity first, API later) is being set up for the portable rebuild.
- Pricing hypothesis from the Dec 13 spec: $119–149/yr for points-maximizer power users, justified if it saves a fraction of one reference trip ($900–1,700 observed range vs naive booking). Not validated with paying users.

## 13. Backlog / next steps (planned, in rough order)

1. Extraction finished 110/110 on Dec 15 and refresh jobs were paused (token cost); decide if/when a cheaper refresh cadence is worth it. Merge dev data/features to shared surfaces one at a time with re-verification (never merge + share in one step).
2. Apply tuned coefficients to the planner solver; re-anchor λ; hop penalty as μ₀ + friction×door-hours with buffers; hop-conditional expert scoring.
3. Elicitation questions → parameters (λ/pace/variety/quality/hop) behind the curtain; advanced mode exposes controls.
4. Europe-30 / 435-pair matrix (today: 12-city/66-pair + expansion anchors); Asia corridor inputs; measured $A/\tau$ from excursion tail depth; τ-z vs log-population falsifier test.
5. Expert corpus targeted 12–15n expansion toward 400+ routes; publisher-clustered errors.
6. Bookability retest to the ≥14/15 gate; fix plan-code round-trip, summer ranking, live-store outliers.
7. Excursion photo licensing audit completion; geocode remaining hotels; dynamic hotel tiering (cheapest 4-star per date, couple options per tier, same hotel whole stay) instead of static picks; non-live months show cached extracted options with freshness, not estimates.
8. ML utility plan archived (mixed/rank logit on published itineraries, route-prior graph, in-product Pareto-choice logging) — explicitly after labels exist; synthetic/LLM pairs as bootstrap, never truth.
9. Portable repo scaffold (schema, solver spec, extraction workers, acceptance tests) for the coding-LLM rebuild; Viator verification retry; Travelpayouts/API keys only with Jacob's explicit signup approval.

## 14. What it deliberately does not do

- No in-app checkout, payment, ticketing, points transfers, or applications — deep links and checklists; human clicks.
- No account aggregation (manual balances first; aggregation is a trust/compliance project).
- No price-prediction ML, no corporate travel, no native apps yet.
- No scraping Google Flights, no credential pooling, no other people's accounts, no unofficial scraper APIs with ToS/breakage risk as a foundation.
- No AI imagery, no estimate dollars in totals, no "bookable/least-money" claims ahead of proof.

---

*Sources: PRODUCT_SPEC.md and ENGINE_ARCHITECTURE.md (Dec 13), BOOKABILITY_PROOF.md (Dec 14), UTILITY_TUNING_STATS.md / EXPERT_CORPUS.md / EXPERT_GEOGRAPHY.md / UNIQUENESS.md (Dec 15), UI_TEMPLATE_ROBBIE.md / UI_TEMPLATE_FIVE_CITIES.md, ROBBIE_EDIT_PULL.md, CHINA_UTILITY.md, and the Dec 14–15 build record. Companion: 6-page math-forward utility PDF (`utility-function-optimization-summary.pdf`, Dec 15) and CSVs (utility-tuning.csv 172 pools, expert-corpus.csv 244 routes, europe-matrix.csv, china-rankings.csv/xlsx) for anyone who wants to analyze the data directly.*
