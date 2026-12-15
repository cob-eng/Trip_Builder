# Trip Builder — Comprehensive Context for Antigravity

Prepared 2026-12-15. This is the full project context Jacob gave Chat/Muse, distilled for a portable rebuild in Google Antigravity. Read this first, then `ANTIGRAVITY_PROMPT.md`, then the bundled docs/data/static examples.

**Hard privacy constraint:** No personal account data, balances, credentials, logins, card numbers, or private financial details belong in the rebuilt product, in code, in fixtures, or in anything shared. Payment-routing logic is generic (credits, points, eraser math as user-entered inputs), never Jacob's or Robbie's actual balances. Static examples provided as baselines may contain trip-specific prices; treat them as design/truth baselines, not as data to hard-code into the product.

**Hard action constraint:** The product prepares, verifies, and holds ready. It never books, buys, transfers points, applies, reserves, sends outreach, or cancels without explicit user approval and the exact total shown first.

---

## 1. Vision

Jacob conceived this while planning Robbie's honeymoon (STL→Athens→Crete→Santorini→Paris→IAD, Aug 2027 working dates). The product is not another itinerary organizer or LLM chat that drafts a plausible trip. It is:

> **An LLM-powered travel agent / choose-your-own-adventure trip builder that jointly chooses stops, order, nights per stop, and dates against real prices, under an explicit dollar-denominated satiation utility function, with honest truth labels on every dollar.**

Jacob's own framing (Dec 14, 2026):
- "from a compute perspective it feels like the build your own dream trip tool is probably the way to go" versus a full 110-city grid as the primary surface.
- "bring your dream trip to life… extended optionality… choose your own adventure."
- "almost like an LLM powered travel agent," guiding choices before the full query "just so that you're not wasting a bunch of steps."
- Example guided flow: "three days in Mykonos sound good? … two days in Athens, do you want to do a trip extension over to Rome?"
- Suggestion itinerary within budget; nearby/cheap additions when already in a region.
- "hand a blank slate to somebody and make their dreams come true."
- "keep that detailed deal search… we're trying to save money along the way."
- Budget/luxury adventure beyond low/middle/high tiers.
- Excursions meld forums and normal sites, emphasis on forums.
- Nearby adds via forums and flights under roughly two hours.
- Speed matters: "I don't want to reduce quality."
- Real photos everywhere, zero AI imagery, no repeated stock/trolley picture.
- Extension scout liked and prominent, except at the bottom of fixed-flight snapshots like Robbie's.
- Phone is the real test surface; desktop was not the Dec 14 priority.
- Jacob hates coding it himself (tedious); he likes directing design/product verbally. The rebuild should be agent-built, human-directed.
- Goal: an algorithm matching human intuition. Until then, not particularly useful.
- Utility functions are what make it feel like a real tech product, not a wrapper.
- Established routes from blogs/forums get extra emphasis: "expert human feel."
- City capacity from highly rated excursion count/depth, population/size only as proxy. Tokyo/New York/Hong Kong are deep.
- Cultural rating adjustment, excursion z-scores, many high-z attractions matter.
- Small cities 2–3 nights; large possibly 7–10; figure the cap out, don't assume it.
- Anchor on intuition, tune coefficients, validate against real itineraries.

Dec 15 UX principles:
- End users should not tune utility coefficients. Tradeoff questions set parameters behind the curtain; advanced mode may expose controls. "most people don't like getting freaky in the spreadsheets."
- Validation: algorithm versus travel experts; want significant overlap plus information-revealing divergences (reveals), not blind imitation.
- Strong preference for highly rated quality over cost: paying 10–15% more for somewhere awesome beats cheaper-but-boring. Quality function is about what you do, not what it costs.
- Catch-all utility function is fine; include particularly high-rated places; "past trips pretty much do always predict future utility."
- Travel friction is door-to-door travel time, not distance, including airport buffers (90 min domestic, 2 hr international). $20/hr felt low; ~$34/hr intuitive.
- Presentation: top 3–4 ranked itineraries, not one answer, especially with weak priors.
- Users must get a feel for what they're doing, not just a list of words. Photos convey the experience; that is the thesis for the whole design.
- Quality bar: keep error-checking every feature and fixing everything detected, aiming for accuracy and utility that impresses people. Builder/checker/verifier/deal-scout/price/UX/data-legal/GTM/coordinator agent system in build-check-fix-recheck loop.
- Token/compute: check computational cost, don't ridiculously overrun, but if thoroughness costs only a few percent more, be more thorough. Cache-first, stale labels, route around per-provider cooldowns. Rate limits can hit on any refresh.

## 2. Surfaces built so far (baselines in static-examples/)

1. **Dream-trip builder (Trip Optimizer Dev)** — interactive, backend/data-store in Muse environment, not lift-and-shift portable. Blank slate, "Describe your dream trip," date range, "Your rewards," guided choices, top-5 date ranges, extension scout, utility solver, verification panel (dev-only, never production).
2. **110 Destinations (100-destinations-2027)** — grid/matrix of 110 places, summer sampled departures Jun 1–Aug 10, 2027 (six dates: Jun 1, Jun 15, Jun 29, Jul 13, Jul 27, Aug 10), 5/7/10/14-night toggle, Robbie-mirror city detail. Headline aligned totals only where bookable flight + bookable hotel align same sampled date: 17/110. Cheapest Medellín $1,107 Aug 10 5n; median best-date $1,604. Other 93 name the gap; components un-summed. This strictness is intentional truth discipline, and also the known UX pain ("why so many no aligned total") — fix options: relax to labeled mixed-date component total (free) or targeted fill (expensive). Undecided.
3. **Five Cities Summer** — grid/city UI template; map view is best-designed element. Concise, informative, not overwhelming.
4. **Robbie honeymoon snapshot** — single-trip report template, best UI so far (Dec 14, 22:40 EST). V2 Dec 15 added three premium-but-not-exorbitant mid-range hotels per stop (not default; existing Value default unchanged), because v1 had ~1 mid-range option per location, especially Paris, and too much luxury emphasis. Premium experience without exorbitant price is the sweet spot.
5. **China trip report** — nine itinerary shapes, priors/no-priors tabs, cities/sections adapt to selected plan, Edit-credit depth, YouTube-only social-feel links (Jacob has no Instagram/TikTok).
6. **China excursions (GetYourGuide)** — Robbie-format, anchor toggles, sticky basket, exact listing links verified; anchor basket $1,277.04/2, $1,169.52 without Xi'an.
7. **Greek Isles, Lisbon/Athens test, June grid** — solver/utility test cases.
8. **Mission Control** — personal, do not rebuild as product surface.

Static reports (Robbie/China/excursions/110/Five) export as HTML and host anywhere. The interactive optimizer needs a real rebuild: frontend, API, Postgres, solver as pure TypeScript library, extraction workers as scheduled jobs, migrated price observations. UI, utility math, DP solver, truth-label rules, and research transfer; infrastructure is rebuilt.

## 3. Product rules (implemented/decided)

- "Worth deciding" replaces "question rent ledger."
- Top cluster: "Describe your dream trip," date range, "Your rewards." Blank slate, no Lisbon/Barcelona default.
- Auto-population after entering trip: basics/flights/best deals for date range. Top 5 date ranges; tapping selects and auto-populates.
- Dynamic adventure/extension pictures.
- Seats.aero only opportunistically where free coverage exists; quietly skip otherwise. No bring-your-own-key/API-key UI for end users; almost nobody has a key.
- Agent live rewards-portal checks quietly where authorized; truth labels remain. No issuer public API for Chase/Capital One/Amex/Citi portals; cash÷1¢ is estimate/manual; paste exact portal prices.
- Bags/seats/door-to-door derive from picked flight: airline, fare class, airports, times, layovers, baggage, bag fees, seat terms. Recompute on change. Unverifiable labeled, never invented.
- Checked-bag input = number of checked bags. Time-per-hour input stays ("No keep it in there").
- Verification panel dev-only. "I really don't want the verification panel in the production version… keep it in this dev version."
- Rewards input collapsible, customizable by program via searchable dropdown/typeahead (not free-typing program names), applies everywhere, belongs on main tab before city selection.
- Budget/mid-range/high-end combination button defaults whole view. Default month should be a live-priced window, not a far-future placeholder.
- Miles/points input applies everywhere. Live rewards-portal prices wanted in both surfaces if possible, prioritized in natural-language dream-trip query if agent-access-bound.
- Food-first shelf: no personal taste; non-additive utility of cuisine quality + overall cost. Museums & old towns shelf also needs proper utility function.
- Heatmap + waterfall liked. Smaller pills two-per-row liked. Stretch/Live large/Slow deep need separate representative attraction photos or none.
- Card text: trim duplicative detail. Audit all cards for wrong/repeated photos and run-together text. Geocode unpinned hotels from address for map pins; never guess coordinates.
- Each city: suggested time of year from cultural events + weather. Stay/entry/season links go to booking pages, not Wikipedia photo pages.
- Vision: background database/JSON of last price extraction powering best live deals; if scope too high, restrict to ~3 summer months. Hotels dynamic tiering (e.g. cheapest 4-star), a couple options per tier per date, assume same hotel whole stay in a city. Non-live months show cached extracted options with freshness label, not estimates only. Top-N (starting five) extracted deals near top, collapsible inside its pill.

## 4. Truth discipline (non-negotiable)

- Every price/photo/claim traces to named source + fetched-at. Cached/stale labeled. No estimate/placeholder dollars in totals, PDF, or CSV. Unverified = named gap / manual-verify.
- Photos real and depicting the place/experience. No AI imagery anywhere, no repeats, no Wikipedia/illustrative/caption text. Clean no-photo card beats wrong photo. Local assets, no expiring remote URLs.
- Claim ceiling: "cheapest found [named source, live time], manual portals contingent, named not-checked." Never "least/bookable/every API" until bookability retest ≥14/15 within 2% at named guest checkout, n≥90. Current bookability proof: FAIL 0/15 strict, 7/10 in-band, median error 12.63%, max 73.03%. Do not overclaim.
- Offer-specific terms must be seen before any verdict. General program terms never settle an offer-specific question. (Serta 62x and Klook 39X lessons: targeted one-day offers, tile terms govern, click-through tracking, promo codes can invalidate.)
- Totals name live vs cached vs estimate, what's missing, which priors/credits included. Sections adapt to selected plan; never static cities under a changed plan.
- Modeled dollars quarantined and labeled; never mixed into truth-only totals/exports.
- Refresh resilience: cache-first, fetched-at/stale, per-provider 429 cooldowns, route around blocked, partial refresh preserves labels, viewing/export never blocks.
- Exact listing identity matters: search-page links are not booking links. Verify title/ID/price/cancellation on the exact listing before publishing (China excursions link fix, Dec 15).

## 5. Solver / combinatorics

Research file: `COMBINATORICS_SOLVER.md`. Verdict: easily solved as search, not exact against global live prices.

- Not LP. Shortest path on time-expanded DAG, state = day × city × floors mask. Small MILP only for fixed-skeleton credits/splits/offers. LP would buy 0.4 of Madrid; this is a discrete game.
- Unbounded orienteering is NP-hard; anchors + ≤2 prefiltered extensions exact DP is tractable. Subset-DP wall ~20 candidates (944M states); <2h-flight/≤3h-rail-ferry prefilter is load-bearing.
- Directional dated arcs. Return-hop modeling bug lesson: outbound and return are separate arcs with separate prices/dates. Greedy rejected: cheap outbound misses expensive return.
- Never marginal hop alone: `marginal = total(best with) − total(best without)`, re-optimized. Give-up is the same subtraction.
- June grid: 30 departures × allocations = 23k–76k skeletons; DP ~1.2M labels, instant in JS. 9,690-combo June Lisbon/Athens grid; cheapest Thu Jun 3, $1,236/person; Tuesday sampling bias proven — sample all weekdays.
- Additivity breakers: open-jaw/roundtrip coupling, fare inventory steps, credit minimum-night rules (e.g. Edit 2+ night, 2+2 split).
- Beam search on modeled prices, live-fetch top-K, gateway pairs jointly, MILP on skeleton.
- Custom DP ~200 lines TypeScript, exact and auditable. HiGHS WASM later for MILP; javascript-lp-solver fallback; OR-Tools CP-SAT overkill/heavy.
- Exactness is over fetched/modeled arcs, not the live market. Fetching is the bottleneck.
- Floors are solver constraints (e.g. Lisbon ≥4, Athens ≥3), honored in give-up math.

## 6. Utility function — evolution and tuned form

### V1 (rejected parts)
`Value = λ[Σ A_i n_i^0.55 + 1.2·extra stops] − cost − $20·door hrs − $40·hops`, `A_i = 10·Food^.35·Beach^.25·Sights^.40`, λ=$80 slider $40–160.
Failures across five European trips + 66-pair matrix: linear form 18/70 (rejected 5/5, Lisbon 11n), power 38/70, exponential-capacity 46/70. Concave forms over-extended to 5 stops/14n at every λ≥40 (human 3–4), anchors pinned at floor 97% of matrix stays, cheap-city gravity (Prague 9n, longest-cheapest ≥6n in 20% of pairs), Bratislava/Malmö overnighted instead of day-tripped, inland beach-score crush (Budapest A 5.92 > Berlin 5.76 via baths-as-beach), λ breakpoints too low, missing route prior.

### Functional form (`FUNCTIONAL_FORM.md`)
- Exponential satiation preferred: finite marginal utility at zero nights makes stop exclusion endogenous. Power/Cobb–Douglas-across-cities Inada conditions (g′(0)=∞) force floors/caps to do utility's job.
- Cobb–Douglas belongs in quality over characteristics, CES-testable: `U=(w1 x1^ρ + w2 x2^ρ)^(1/ρ)`, `σ=1/(1−ρ)`; ρ→0 CD, ρ→1 substitutes, ρ→−∞ Leontief. Food/beach/sights σ estimable.
- Decay ratio exponential constant e^(−1/τ) = .67/.78/.85 for τ=2.5/4/6; power ratio rises to 1, satiates early yet barely, hence gravity.
- `n* = τ ln(λA/(p+ν))`; elasticities λ/A 1.2–1.4; τ error passes ~1:1 into optimal nights (highest stakes); price −.55 to −.83; μ weak (μ40→100 moves breakpoint λ* ~$3); B shape/ν drives stop count. Over-extension: cut B3/B4 before raising μ.
- Only λA identified without anchoring z; τ curvature weak for long stays; A/τ separate only at n≥4–5. Pace scales B/stop-cap, never τ.
- Separable concave → diagonal Hessian, submodular; greedy near-optimal absent directional arcs, DP exact anyway. Alternatives: CES σ, Stone–Geary γ≈1, nested fatigue (v3, B redundant), MDCEV translated-log, gamma S-curve.

### V2
`Value = λ[Σ A_i(1−e^(−n/τ_i))/(1−e^(−1/τ_i)) + Σ B_k + route + anchor-depth] − cost − $20/hr − μ·hops`
Anchor-depth `0.9·log2(n/3)` beyond 3n. B = 1.2/0.8/0.45/0.2. μ=$100. Pace: slow variety×0.45/μ140/anchor×1.7; fast ×1.5/μ60/anchor×0.6.
Results: gravity 20%→0, stays 2–6n, anchors 3–5n, 7–10n never optimal in 14n, extension identity/route correct, chained vs two-city −13% to +15% (no cost explosion; Jacob's 20–25% four-city fear not borne out — cheaper extension hotels offset hops, long-haul dilutes). Z-adjustment flipped Hong Kong/Beijing/Tokyo up, killed Macau. λ mis-anchored for A≈9: λ80 → five stops 61/66, slider/pace dead. Working λ30–50; re-anchor $20–80 default $40 pre-tuning. λ40: 3.6 stops, anchors 4.1. Pace at λ40: slow 3.6 / balanced 3.9 / fast 4.4 stops; inert at λ80.

### City quality (`CITY_QUALITY_ZSCORE.md`)
- Naive within-city z erases between-city level (Tokyo ≡ mediocre city). Two-level: excursion latent quality z-scored within platform × reviewer-origin × category pool, Bayesian-shrunk by review count; city tail = soft count/depth above s≈+1, diversity-deduped.
- Level = A; tail depth → τ = τmin + β·log(1+Neff). Excursion depth, not population.
- No single "Asia effect": Chinese extreme responding, Japan midpoint, India level-up. Calibrate cells from data/overlap, never stereotype priors. Reviewer origin is the culture variable; language is proxy. Tabelog 3.5 ≈ top 3% vs Google 4.5 compression. J-shaped selection: tail + volume, not means.
- Falsifier: τ from excursion tail must beat log-population at predicting published nights, or drop it. MVP: aggregate platform × category.

### Stay cap (`STAY_CAP.md`)
- Small-city 2–3n holds. Deep-city 7–10n is basecamp/slow/repeat length, mostly not optimal in 14n multi-city at λ80: deep 4n/14n, 6n/21n, 8n/28n; λ160: 5/7/9. Cheap deep city (Hong Kong $180) 5–6n/14n.
- Revealed stays 2–3.5n; EU hotel 2.43n, rental median 3.3n. Tokyo 3–4 trade, 5 first-timer, 5–6 proper, 7–10 day-trips/slow.
- Marginal night: `λA e^(−(n−1)/τ) − hotel`. Deep A9.5 τ6 $220: n5 +$170, n6 +$110, n7 +$60, n8 +$17, n10 −$50.
- Slow pace is its own control, not τ inflation.

### Tuned coefficients (Dec 15, SMM)
Method: simulated method of moments, θ=(λ,B,μ,anchor-depth,τ scale,route,friction), DP moments, weighted squared targets + MAP priors, random/local/grid search over piecewise-constant winners, split-sample CV. Pools: 10 trips (5 Europe + 5 Asia) + 162 Europe pairs (66 + 96 catalog-expansion), corridor ≤1200km, 14n, same DP. ~3.5 min local CPU, zero model tokens. Dollars quarantined model priors, not live/bookable. A/τ/hotel/hop inputs hand priors, unvalidated. **Tuned defaults not yet applied to planner solver — do this in rebuild.**

Tuned: **λ $66, B 1.14/0.55/0.27/0.13 (B2 decay .48), μ0 $241, anchor-depth 1.59, τ×1.29, route prior 1.51, friction $34/hr.**

Tuned form:
```
V(n,S) = 66 · [ Σ_i A_i(1.29τ_i)(1 − e^(−n_i/(1.29τ_i))) + Σ_k B_k + 1.51·R(S) + 1.59·D(S) ]
         − C − 34·H − 241·hops
```

Before/after: moment loss 8.38→0.87, stops 4.99→3.69 (3×54, 4×118 of 172), anchors 3.56→4.13 (79% 4–5n), small-city stays 94%→78% in 2–3n, deep 30%→69% ≥4n, gravity 0%→9% (watch), expert recall 1.00, precision .60→.82, F1 .75→.90, pace slow/balanced/fast 3.4/3.7/4.4 stops, dead-slider 50%→0%, Δcost median −3.1% range −17.1 to +4.6. Asia out-of-sample: total 2.006, stops 4.20, anchors 3.90, F1 .84, gravity 0.
Identification: λ basin 55–90, prior-sensitive (weak prior λ88/μ202/anchor2.60/τ1.60/friction41; strong prior λ41/μ150/anchor1.11/τ1.08/friction26). Correlations λ~μ .52, λ~anchor .43. Pareto λ78–91, μ223–260. Exact coefficients not stable; shape and stop-count calibration are the result. Re-anchor λ on any form/normalization change.

Jacob reads math better than words: present actual mathematical examples, LaTeX rendered as on paper, not verbal description alone. For data results, present the CSV itself plus summary and outliers.

## 7. Expert corpus and geography

- Corpus: 244 published routes, Europe 119 / Asia 125, 237/244 complete nights, ~40 sources (Intrepid 42, G Adventures 27, Cooee 25, Contiki 21, europeantourism 19, EF 18, Lonely Planet 15, Rick Steves 7, Wikivoyage 5, blogs). URLs verbatim, accessed Dec 15, 2026. Families (same region, J≥0.75, nights within 4): 205 families, n_eff 223–231 pooled. Publisher dependence: top 7 = 167/244; use clustered SE.
- Expert pace fast: mean 10.0 nights, median 4 segments, 2.05n/stop; 1n 31.5%, 2n 42.3%, 3n 17.5%, ≥4n 8.6%. Major cities 2.35n, secondary 2.02, small 1.71. 12–15n routes ~5.5 segments at 2.38n/stop vs Jacob 3–4 stops / 4–5n anchors. Algorithm +0.94n/stop vs experts is structural. Pace is a product decision: don't chase 5.5 segments on flight-based trips.
- Power: α.05, 80% power, ΔJ=0.10 paired needs n=32/50/71 (SD .20/.25/.30); Δnights 0.5 paired n=32/46/71. n_eff 223–231 gives SE(J) .013–.020, MDE ΔJ .045 paired. 12–15n subsets (25–39) underpowered; targeted additions toward 400+ routes.
- Initial 10-trip overlap: Jaccard 0.52 at λ40 (Asia 0.65, Europe 0.40), nights MAE 1.12, order |τ| 0.53. Reveals: Marrakech for Lisbon+Madrid, Guangzhou for Hong Kong+Taipei, Chongqing. Errors: Prague in Athens+Istanbul (pool gap + missing corridor, J 0.22 — don't tune coefficients to fix pool gaps), Barcelona+Rome detour, Istanbul 5n hijack, Shanghai backtrack, Nara/Ayutthaya overnighted. Targets J≥0.60, precision ≥80%, ≥1 reveal/3 trips.
- Catalog expansion: 23 hand priors (Vienna 8.8/τ4.8/$120, Budapest 8.6/4.5/$85, Copenhagen 8.7/4.2/$210, Stockholm 8.7/4.5/$200, Dublin 8.3/3.8/$180, Edinburgh 8.6/4.0/$170, Florence 8.9/4.2/$180, Porto 8.4/3.5/$120; extensions Meteora/Delphi/Nafplio/Cappadocia/Selçuk/Pamukkale/Kanazawa/Takayama/Kawaguchiko/Haeinsa/Bruges/Dresden/Lagos/Suzhou/Hualien, corridor-restricted). Cappadocia logistics anchor A8.8/τ3.5. Day-trip credit needed: Delphi/Haeinsa/Suzhou. Gravity watch: Budapest/Dresden/Pamukkale/Selçuk/Haeinsa. Summer priors; z-offsets already inside A, don't double-add.
- Geography (958 hops): median hop 107mi, mean 150, 68.4% ≤150mi, 89.4% ≤300mi, 3.9% >500mi. Europe median 116mi; Asia 90mi, p90 377mi. 75.8% single-country. Nights rise with inbound distance: 1n←90mi, 2n←98, 3n←157, ≥4n←190; bands 1.67n (0–75mi) → 3.25n (>1000mi); nights ≈ .40 + .33·ln(mi+1), r=.30. Median hop by trip length 77mi (1–7n) → 145mi (16+n); extra nights buy corridor density, not jumps. Operators 1.71n/stop vs guide/blog 2.52.
- Implications: flat μ wrong shape — μ(d) = μ0 + friction·door-hours with regime change ~300mi; $/hr on honest door time, μ0 fixed moving cost. Score overlap hop-conditionally. Corridor dense ≤150mi, sparse 150–300, anchor >300. Day-trip radius ~75mi. Jacob's hypothesis confirmed: 2n short hops, same country, 100–150mi.

## 8. ML plan (archive, future)

`ML_UTILITY_PLAN.md`: revealed-preference mixed/rank logit over DP candidate sets from published itineraries; route-prior graph (nights/order edges: Rome→Florence, Kyoto→Hiroshima, Tokyo→Hakone, Delhi→Agra, Tokyo→Kyoto ×7); excursion capacity; in-product Pareto/toggle/slider/pin/export/take-up/breakpoint logging → mixed logit with privacy; synthetic/LLM pairs bootstrap only, never truth; booking partnerships later, legal review. Evaluation: holdout nights/extension prediction, beat baseline + ablations, intuition tests (Lisbon ≤5, Madrid, Robbie, China), calibration. Sequence: route graph + capacity → corpus 200–500 hand-checked → choice logging with users beyond Jacob/Robbie → ML only when labels exist. Until then hand-built guesses, labeled.

Elicitation design (implementation pending): tradeoff questions mapping to λ/pace/B/quality/hop parameters behind the curtain; advanced mode exposes coefficients.

## 9. Data store and extraction — PAUSED

- Final state Dec 15, 2026: **110/110 places completed, 94 priced, 1,526 priced rows, 3,927 summer rows, flight gaps 0.** Six sampled summer departures only. 16 unpriced places named. 99 DCA/IAD/BWI origin-mismatch flight leads held out as leads, disclosed, not re-priced bookable.
- **Refresh is paused at Jacob's direction Dec 15: "very expensive token wise."** Watchdog (20-min), weekly extraction, and 6-hour price-refresh jobs paused. Do not refresh/extract without explicit new authorization. Token cost is a binding constraint.
- Providers: hotels Expedia/Agoda/Radisson/official; flights Duffel/official; Ticketmaster events; FlightAware status; Places price level; Agoda activities lead; Car Rental Brain. Excursions/deals forum-first, verified official/Viator/GetYourGuide/Klook/Tiqets/Headout/Musement/passes/OTAs. Booking/Google Flights outbound links only; Google never scraped.
- Duffel flight lane: bookable total/airline/flight/airports/times/stops/duration/cabin/fare/bags/change/refund; excludes what it cannot sell; shared rate cooldown. Hotels/cars via Duffel not used.
- TheTravelClub.ai removed from extraction Dec 14 at Jacob's direction (manual approval, opaque provenance); historical rows labeled; do not revive lanes or refresh approvals.
- Viator Partner verification did not pass Dec 14 (retry prompted, no reason); Affiliate API/link/commission gated until it passes. Travelpayouts account exists, program setup incomplete. Skyscanner commercial requires ≥100K MAU. RapidAPI unofficial scrapers: ToS/breakage risk, indicative only.
- Storage is not the bottleneck (full store ~4.8MB); provider coverage/exact-night identity is.
- Case-study bottlenecks: serial builder queue; provider rate limits (Duffel/Expedia/Agoda) competing with extraction; portal-gated sessions; handoff loss; truth-only exact-night evidence limit. When data exists, UI pass is 1–3 min; data acquisition is the clock. Pause background extraction during foreground tests, resume after; time phase-by-phase; log bottlenecks.
- Excursion research: Thorn Tree closed Sep 2021, archive deleted — no build. Official > OSM/Wikidata/Wikivoyage > forums (discovery) > local blogs > OTA (bookability). Candidate = forum + official identity + official/OTA price for dollars. Extension candidates <2h flight / ≤3h rail-ferry door-to-door, marginal + give-up stated.

## 10. UI templates

### Robbie (single-trip report; best UI so far)
Cormorant Garamond / Public Sans, pink accent text, soft single accent (no pink/blue segmented border), sea nav pills, warn/freshness banner. Centered eyebrow hero, route pills (stop · nights), section nav in hero, sticky live total bar. Centered display/headings, body left for scanning. Mobile-first full-width cards, no overflow, 44px targets, date pills stacked.
Section order: 1 Hero/nav/freshness/sticky total. 2 Stops + hotels (value/mid-range/luxury presets, per-stop picks, split toggles e.g. 2+2, gross/credit/net, perks, cancellation). 3 Ways to shape it (Stretch / Live large / Slow & deep modes with give-ups; shape alternatives; unpriced out of total, partial-total relabel). 4 Payment routing (credits capped, contingent stacking flagged, eraser/points toggles). 5 Excursions & sights (prominent, grouped by stop, couple anchors default-on across trip, luxury/unusual add-ons off, full browsable list, 16:10 real photos two-across desktop/full phone). 6 Getting between stops (verified fare or named gap + leads). 7 Breakdown + CSV/copy/PDF export, one truth ledger. 8 Extension scout at bottom for fixed-flight snapshots (swaps/day trips vs flight-change, give-up each). 9 Named gaps, reason-coded, estimates quarantined.
Hotel tiers: budget/mid-range/high-end must not be three narrow tall columns on mobile — stack full-width compact rows, name+price inline, midpoint/short copy below, "Showing" badge. Desktop 3 columns OK. Close button own sticky bar, never overlapping pills. Nights/split controls 4-across, no 3+1 wrap. Stay label dynamic with nights/extrapolation note. Sticky total never clips or overlaps controls; scroll padding.
Mid-range lesson (Robbie v2): several premium-but-not-exorbitant options per stop, location-first, Edit and non-Edit labeled (mid-range non-Edit earns no credit, stated on card/payment/gaps), after-credit savings vs luxury. Added as option, not default, unless user chooses.

### Five Cities (grid/city template)
Concise, informative, not overwhelming; map view best element. Centered headings/short display, body left. 110 city detail should look like a Five Cities city inside Robbie mirror. Center card name/price block; cheapest card exact date range + quote; Details & sources back-to-top. Centered text inside city accordion cells including warning line-breaks.

### General
- Location is the biggest hotel feature, above price and amenities; multilingual/English-speaker quality next.
- No repeated/missing photos; larger excursion containers; photos convey experience, no caption text.
- Date/bags layout: date pills full-width phones, rewards padding aligned, two columns ≥640px, iOS date override; bags aligned grid, 44px steppers, "Sit together" own row.
- Audit desktop + 390px mobile every build; no horizontal scrollers; probe toggles recalculate.

## 11. Baselines: Robbie, China, 110

### Robbie honeymoon (working interpretation, confirm year/dates with Robbie)
Aug 2027 inferred from Aug 7, 2027 St. Louis wedding. Athens Aug 9–12 (3n), Chania Aug 12–16 (4n), Heraklion Aug 16–17 (1n), Santorini Aug 17–21 (4n), Paris Aug 21–22 (1n); 13 hotel nights, 2 travelers. Long-haul booked on points: fixed/sunk, never re-price cash or count payable. Crete split unsettled; alternatives visible. Luxury emphasis originally, rebalanced v2 with mid-range options (Athens $473–796, Chania $733–1,101, Heraklion $156–194, Santorini/Fira $1,081–1,600, Paris/Louvre $237–353, exact-date Expedia Dec 15). Value default total $6,127.41 unchanged in v2; mid-range preset hotels $2,503.08 + excursions $1,116.90 = $3,619.98 probe. Edit-credit mechanics generic: $250/booking, max $500/calendar year, prepaid Pay Now 2+ nights, one credit per booking not per night, 2+2 split can use two credits, cancellation can reverse/lose credit, credited portion earns no points, points payment no credit. Select/IHG stacking contingent, never present settled without reverify. Capital One eraser floor 1¢/mile generic. No account/balance data in anything sent to Robbie; share tap is Jacob's.

### China (Jacob + brother, Jacob pays both, nothing booked)
Working window Mar 31–Apr 23, 2027 (23n) after Apr 7 check; base 21n Mar 31–Apr 21. Must-hits Chongqing + Zhangjiajie. Utility priors winner Beijing5/Chengdu5/Chongqing4/Zhangjiajie3/Hong Kong4; balanced Beijing4/Xi'an3/Chengdu4/Chongqing4/Zhangjiajie3/Hong Kong3; Guilin variant; current 8-stop lowest utility, only full Edit/Select capture. Date grid Mar 15–Jun: modeled argmin cash Mar 15, argmax utility Apr 7, award-optimal known Mar 29–31→Apr 21–23, weather-optimal Apr 6–9, avoid Apr 19–26 departures and Labour Day scenic stops, June heat/monsoon. Apr 7 outbound ties Mar 31 on miles; Apr 28 return ~9h worse routing (~$306 friction at $34/hr) wipes +$122 utility/weather gain; Mar 31→Apr 23 remains working optimum. Excursions anchor basket $1,277.04 (Forbidden $70, Mutianyu $49.82, Beijing food $150, Terracotta $107.52, Panda+Leshan $183.74 alternate-days, Chongqing night $134 food excluded, Zhangjiajie park $170 + Tianmen $105.60 Route C caveat, HK food $114.88 + Lantau $191.48), all free-cancellation 24h date-checked Dec 15. Qingming Apr 5, Forbidden City closed Mondays. Passport details required for major tickets. Generic payment routing only in product; Jacob's actual miles/credits/deadlines stay out of shared/product code.

### 110 destinations
See §2. Aligned-total strictness, sampled dates, night toggle formula `2 × sampled flight pp + nights × cached hotel nightly`, beyond-5n labeled hotel-nightly extrapolation. Old-vs-new comparisons not like-for-like must say so.

## 12. Uniqueness / competitive position

`UNIQUENESS.md`: no consumer product found jointly choosing stops/order/nights/dates against live prices under explicit dollar satiation utility with user tradeoff parameter. Components commodity: orienteering, MDCEV/Kuhn–Tucker, OTA conversion×commission ranking, Google/Gemini draft, Rome2rio legs, Wanderlog/TripIt organize, Layla/Mindtrip LLM booking, Kiwi Nomad cheapest order with user-fixed cities/nights. Closest falsifier Fortrip (prices ordering/date, cities/nights user-fixed, cost heuristics, no quality/utility); if it adds stop/nights choice with quality delta and explicit utility/z/truth, uniqueness claim dies. Most original: excursion tail-depth → city capacity, if validated. Moat: idea weak (solver ~200 lines, weeks for Fortrip/Kiwi/Google), calibration/choice data medium compounding, trust medium, distribution negative. Incumbent commission/LLM shield temporary. Not "nobody thought of it"; shipping honest joint optimization is what nobody ships. Speed/calibration is the defense.

## 13. Architecture for rebuild

- Frontend: mobile-first web app, Robbie/Five templates, real photos local/CDN with licenses, sticky totals, toggles recalc client-side where possible.
- API: trip query, solver, pricing, excursions, payment routing, exports (PDF/CSV/ICS/print), plan-code round-trip (known bug to fix), choice logging (privacy-first).
- Solver: pure TypeScript library, DP exact, tuned coefficients default, elicitation mapping, hop-conditional μ(d), day-trip arcs, corridor prefilter, route prior graph.
- Data: Postgres price observations with source/fetched-at/truth label; extraction workers scheduled, cache-first, per-provider cooldowns; data-store refresh only with explicit authorization and token budget.
- Quality inputs: A/τ catalog with provenance (hand prior vs measured), z-score pipeline, catalog expansion corridors.
- Validation harness: expert corpus scoring (hop-conditional, publisher-clustered), bookability retest, five-trip/Asia/China/Robbie regression, mobile audit, link/title verification.
- Agent system: builder, checker/verifier, deal scout, price agent, UX/user agent, data/legal agent, GTM/demand agent, coordinator; build-check-fix-recheck loop; pause background extraction during foreground tests.

## 14. Backlog / next steps

1. Apply tuned coefficients to planner solver; re-anchor λ; travel-time μ0+friction·hours with buffers; hop-conditional moments.
2. Elicitation questions → parameters; advanced mode only for coefficients.
3. Europe-30/435-pair matrix; Asia measured A/τ; corridor inputs.
4. Expert corpus 12–15n toward 400+; publisher-clustered/hop-conditional scoring.
5. τ-from-excursion-tail vs log-population falsifier; drop if loses.
6. Fix plan-code round-trip, full-roster summer ranking, live-store outliers.
7. 110 aligned-total decision: labeled mixed-date relax vs targeted fill.
8. Bookability retest to ≥14/15 before any "bookable/cheapest" claim.
9. Excursion photos licensed real or withheld; geocode hotels from address.
10. Robbie verified Aug 2027 hops/forum extensions; re-share only on Jacob's tap.
11. China decision Mar 31–Apr 23 working optimum; nothing booked/transferred without explicit approval.
12. Portable repo scaffold/schema/solver spec/extraction workers/acceptance tests — this Antigravity rebuild.
13. Data-store refresh remains paused (token cost) until Jacob explicitly reauthorizes.

## 15. Working style Jacob wants from agents

- Terse briefs: fill context from memory/files, don't ask clarifying questions that don't change the answer. One consolidated answer, one recommendation per thread unless options requested.
- Steelman counter-case first, falsifiers before case, do not validate by default. "Be objective" is standing modifier. Show math visibly, own errors plainly and fast, push back on unreasonable assumptions as hard as the other side.
- Verification: decision numbers source + as-of; unverified flagged; recompute totals second route; independent second-pass for consequential money/booking/application decisions; why-this-could-be-wrong paragraph over $500 or irreversible.
- Drafts/carts/checklists/messages held unsent until explicit word; exact total before anything moves.
- Answer what was asked plus at most one short directly-useful line; no extra offers/closing pitches. Unanswered nudge dead; decision made stays made. No voice-call summaries.
- Keep praise grounded/specific; report snags plainly. Status flowing during long builds; batch approvals.
- Internally expand briefs: goal, context, constraints, deliverable, verification, stop conditions. Show expanded version only when scope/decision changes.
- Shopping/product: check Slickdeals + Capital One Shopping; full itemized total; never silently substitute size/color/brand. Hotel location biggest feature. No Instagram/TikTok; YouTube for social-feel links.
