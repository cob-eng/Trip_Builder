# Whole-Trip Optimizer — Product Prototype Spec

**Date:** December 13, 2026  
**Status:** Prototype / MVP definition  
**Reference case:** Multi-city China trip, 2 travelers, 21 days, cash + award flights + hotel credits  
**Observed reference-case savings:** $900–$1,700 vs. naive cash booking (range depends on credit deployment, award availability, and date flexibility)  
**Proposed pricing hypothesis:** $119–$149/year

---

## 1. Product thesis

Existing travel tools optimize one leg, one hotel, or one currency at a time.

- Flight search optimizes cash fare *or* award price, rarely both against the user's actual balances.
- Hotel search optimizes nightly rate, not credit expiry, certificate value, location utility, or split-stay credit deployment.
- AI trip planners (e.g., Mindtrip, Google Travel / Gemini trip planning) optimize inspiration and itinerary narrative, not auditable total-trip cost.
- Points tools optimize a single redemption, not the portfolio constraint across travelers, dates, and expiring credits.

**Whole-Trip Optimizer** answers a different question:

> Given my actual balances, credits, certificates, dates (with flexibility), travelers, and preferences, what is the cheapest *acceptable* complete trip — and what do I give up for each $100 saved?

The unit of optimization is the **whole trip**, not a flight or hotel.

### Why now / why power users first

Premium-card holders accumulate fragmented value: transferable points, airline miles, hotel points, annual travel credits, hotel-collection credits, free-night certificates, companion benefits. Fragmentation creates the optimization problem — and the willingness to pay. A single trip can strand $500–$1,500 in expiring or mis-deployed value. At $119–$149/year, the product needs to save only a fraction of one reference-case trip ($900–$1,700) to pay for itself.

That math does **not** generalize to casual travelers with one card and fixed dates. MVP targets power users deliberately.

### Competitive position

| Competitor type | Strength | Gap we exploit |
|---|---|---|
| Mindtrip / AI itinerary planners | Inspiration, maps, narrative itineraries | No balance-aware optimization, no credit-expiry logic, no audited savings |
| Google Flights / Google Travel | Best-in-class cash fare search, date grid | No award + cash + credit joint optimization; no user balances |
| Award search tools | Award availability across programs | Single-leg; no hotel/credit/date joint optimum |
| OTA / bank travel portals | Booking, credit redemption | Optimize for portal revenue, not user total cost; hide opportunity cost |
| Spreadsheets (real incumbent) | Full control, trusted | Manual, error-prone, hours per trip, no live data |

Positioning: **not another itinerary planner. An auditable optimizer with receipts.**

---

## 2. Personas

### P1 — The Points Maximizer (primary)

- Holds 3–8 premium / travel cards; multiple transferable-point currencies.
- 1–3 complex trips/year: multi-city, international, 2+ travelers, mixed cash/award.
- Already uses award search, fare alerts, spreadsheets. Enjoys optimization as a game.
- Pain: combinatorial explosion. Date × routing × program × hotel credit × split stay. Fears stranding credits and overpaying in points.
- Willingness to pay: high if savings are proven, not promised.
- Trust requirement: show sources, timestamps, and math. Will audit us.

**Job:** "Find the global optimum across everything I hold, and prove it."

### P2 — The Busy Premium Traveler (secondary)

- Holds 1–3 premium cards; balances accumulate faster than they are spent.
- Values time over last-dollar optimization. Wants a good answer in 10 minutes.
- Pain: credits expire unused; points sit idle; booking feels like homework.
- Willingness to pay: moderate; framed as "never waste a credit again."
- Trust requirement: plain-English tradeoffs, one recommendation, no jargon wall.

**Job:** "Tell me the smart way to book this trip and what to click, in order."

### P3 — The Trip Sponsor / Multi-Traveler Coordinator

- Pays for partner, family, or friend; travelers start in different cities, join/leave at different points.
- Pain: per-person award availability, split PNRs, room occupancy (twin vs. king), who pays what.
- Willingness to pay: tied to total trip size; savings scale with travelers.

**Job:** "Optimize for the group as a system, not person-by-person."

### Explicit non-personas (MVP)

- Casual once-a-year domestic traveler, fixed dates, no points. Savings too small; acquisition cost too high.
- Corporate managed travel (policy constraints, duty of care, TMC integration).
- Budget backpacker optimizing hostels / error fares.
- Travel agents (different workflow, liability, GDS needs).

---

## 3. Jobs to be done

1. **Plan:** Given destination(s), rough dates, travelers, and balances, find the best complete trip structure.
2. **Decide:** Compare a small set of Pareto-optimal options — cheapest, fastest, most comfortable, best credit use — with explicit tradeoffs.
3. **Deploy:** Sequence bookings so credits/certificates are used before expiry and transfers (irreversible) happen last.
4. **Verify:** Prove savings vs. a defined naive baseline, with sources and timestamps.
5. **Monitor:** Re-optimize when award space opens, prices move, or a credit nears expiry. (Post-MVP)
6. **Learn:** Show which balances are stranded and what card/credit to use next. (Post-MVP)

---

## 4. MVP scope

### In scope

**Trip definition**
- Multi-city itinerary: up to ~6 stops, open-jaw allowed.
- Date grid: fixed dates *or* flexible window (± days, earliest/latest, trip-length range).
- Multi-traveler: 1–4 travelers, different home airports, join/leave legs, room sharing / occupancy.
- Preferences: cabin, max stops, max travel time, hotel location priority, minimum hotel quality, refundability preference.

**Balances & credits (manual entry first)**
- Transferable points, airline miles, hotel points by program.
- Credits: amount, type (travel / hotel-collection / airline fee), expiry, booking-channel constraints, minimum stay.
- Certificates: free-night (category cap / points cap), companion, upgrade.
- Cards held (for earning rates, portal multipliers, insurance/benefit flags) — manual selection from catalog.

**Optimization**
- Joint search across: dates × flight routings (cash + award) × hotel options × credit/certificate deployment × split stays.
- Objective: minimize **effective total cost** = cash out-of-pocket + points valued at user-adjustable cents-per-point + opportunity cost of credits/certificates used − value of points earned.
- Constraints: balances cannot go negative; award seats ≥ travelers (or split-PNR flagged); credits applied only where eligible; expiry respected; hotel occupancy/bedding satisfied.
- Output: Pareto frontier, not one answer (see §6).

**Explanation & provenance**
- Every price/award figure carries source + as-of timestamp + link.
- Savings computed against a defined naive baseline (see §8).
- Booking sequence checklist with irreversible steps flagged (points transfers).

**Booking handoff**
- Deep links to airline / hotel / portal to book. No in-app checkout in MVP.

### Out of scope (MVP)

- In-app booking / payment / ticketing.
- Automatic bank/card account aggregation (Plaid-style) — manual entry first; aggregation is a trust + compliance project.
- Real-time award-space scraping at scale beyond licensed/partner data sources.
- Activities, restaurants, ground transport optimization (show as itinerary placeholders only).
- Price prediction ("book now vs. wait" ML).
- Corporate policy, expense reporting.
- Native mobile apps (responsive web first).
- Social / collaborative editing beyond shareable read-only link.
- Visa, entry-requirement, and insurance advice beyond static flags.

### Prototype vs. MVP distinction

Prototype (this spec's build target): seeded reference trip, manual balances, mocked-but-plausible data layer with provenance labels, heatmap + Pareto + detail UX, audited-savings calculation. Goal: test whether users trust and act on joint optimization.

MVP: same UX on live data for a constrained set of programs/routes, accounts, saved trips, payment.

---

## 5. User flows

### Flow A — First trip (activation)

1. **Landing → value proof:** reference-case style example: "Naive booking $X. Optimized $Y. Here's every source." No signup wall before seeing the math.
2. **Create trip:** destinations, date window + flexibility, travelers + home airports.
3. **Add balances/credits:** guided manual entry (§7). Skippable — but show degraded-output warning: "Without balances, we can only optimize cash."
4. **Set preferences:** 5 sliders/toggles max (price vs. time vs. comfort; location priority; refundability). Sensible defaults.
5. **Optimize:** progress state that narrates search ("Checking 14 date combos × 6 routings × 9 credit deployments…") — builds trust, sets expectation of compute time.
6. **Results:** heatmap → Pareto set → detail (§6).
7. **Save / share / export booking checklist.**

Activation event: user reaches a Pareto result with at least one balance or credit deployed. Target time-to-first-result: < 10 minutes including balance entry.

### Flow B — Compare and decide

1. User pins 2–3 Pareto options.
2. Side-by-side diff: cash, points by program, credits used/left stranded, travel time, stops, hotel location score, refundability, risks.
3. "Why not cheaper?" explainer: names the binding constraint (e.g., "2 award seats unavailable on Mar 30; Mar 31 saves $412").
4. User selects an option → booking sequence.

### Flow C — Book in sequence

1. Ordered checklist: (1) hold/book refundable hotels, (2) confirm award space, (3) transfer points (irreversible — double-confirm), (4) book award, (5) book cash legs, (6) apply credits in required channel.
2. Each step: deep link, exact amount, source timestamp, "price changed?" re-check button.
3. User marks steps done; remaining balances/credits update.

### Flow D — Re-optimize (post-MVP)

Saved trip re-runs on price/award change or credit-expiry approach; diff notification: "New optimum saves $238; changes: return date +1, different hotel credit."

---

## 6. UX spec

### 6.1 Date heatmap

Purpose: make date flexibility legible as money.

- Grid: departure date (x) × return date or trip length (y). Cell = effective total trip cost for best feasible option on those dates.
- Color scale: green (near optimum) → red (expensive), with dollar delta vs. optimum printed in cell on hover/tap (and always on selected cell).
- Infeasible cells (no award space, credit ineligible): hatched/grey with reason on hover — never silently blank.
- Annotations: credit-expiry cliff, award-space cliff, weekend premium.
- Interaction: click cell → Pareto set for those dates; drag to set window; toggle "cash only / cash+points / points-max" re-colors grid.
- Accessibility: color never sole carrier — delta labels + pattern for infeasible.

Key insight to surface: *"Shifting departure 2 days saves $612 — award space opens and both hotel credits become usable."* The heatmap must explain cliffs, not just color them.

### 6.2 Pareto frontier view

Purpose: replace false precision ("the best trip") with honest tradeoffs.

- Scatter: x = effective total cost, y = total travel time (or comfort score toggle). Each point = a complete feasible trip.
- Only non-dominated options plotted prominently; dominated options available under "show all" (greyed) for auditability.
- Labeled archetypes: **Cheapest**, **Fastest**, **Best credit use**, **Most comfortable**, **Recommended** (balanced, with stated weighting).
- Hover/tap: summary card — cash, points, credits, time, stops, key hotels.
- Sliders for point valuation (¢/point per currency) and time value ($/hour) re-rank frontier live. This is the core power-user control: the optimum depends on *their* valuation, and we must show that.
- Falsifier copy where relevant: "Cheapest option assumes points at 1.0¢. At 1.5¢, option B wins."

### 6.3 Trip detail

- Timeline itinerary: legs, hotels, transfers, layovers, terminal changes, arrival times.
- Cost ledger: line-by-line cash, points, credits, certificates, points earned, effective total. Every line: source + timestamp + link.
- Balance impact: before/after per program; stranded credits flagged with expiry countdown.
- Risks & assumptions box: award space not held, prices as of [time], split PNR, non-refundable segments, bedding/occupancy confirmed or not.
- Booking sequence checklist (Flow C).
- Baseline comparison: naive booking ledger next to optimized ledger; savings = difference, itemized by lever (dates / award vs. cash / credit deployment / split stay / hotel choice).

### 6.4 Design principles

- Numbers first, narrative second. Every claim traceable.
- One recommendation, with alternatives visible — not an options dump.
- Show the binding constraint whenever the answer is surprising.
- Never hide a tradeoff in a default. Defaults are labeled and adjustable.

---

## 7. Onboarding: balances & credits (manual entry)

Manual entry is a feature, not a compromise: no credential sharing, no aggregation liability, works day one.

### Entry design

- **Program catalog:** searchable list (transferable currencies, airlines, hotels). User picks program → enters balance. Optional expiry.
- **Credit templates:** pre-filled common premium-card credits (amount, cadence, channel constraints, minimum stay, expiry rule) — user confirms/edits rather than typing from scratch. Template must be labeled "verify against your account" with last-verified date.
- **Certificates:** type, cap (category/points), expiry, brand constraints.
- **Cards held:** checklist; drives earning rates and benefit flags. No card numbers, ever.
- **Progressive disclosure:** minimum viable entry = 1 points balance + 1 credit. Everything else optional, addable later. Show marginal value: "Adding your hotel credits could unlock up to $X on this trip."
- **Import helpers (post-prototype):** paste/CSV, screenshot OCR with user confirmation. Never silent import.
- **Staleness handling:** each balance shows "entered [date]"; re-confirm prompt if > 90 days or before a transfer step.
- **Privacy copy, plain:** "Balances are numbers you type. We never ask for bank logins or card numbers." Data export + delete in settings.

### Valuation defaults

Default ¢/point per currency from a published table (source + date shown), user-overridable per currency. Sensitivity is a first-class UI element (§6.2), because valuation assumptions drive conclusions.

---

## 8. Trust & provenance

Trust is the product. A wrong optimum that strands points or burns a credit destroys retention.

1. **Provenance on every figure:** source name, retrieval timestamp, deep link, fare/room conditions (refundable, bedding, taxes included or not).
2. **Defined naive baseline:** same trip, fixed originally-requested dates, cash booking via standard channels, no credits/certificates, mid-range hotel of same class/location tier. Baseline definition published in-product; savings never computed against a strawman (e.g., rack rate nobody pays).
3. **Audited savings:** savings claim = baseline ledger − optimized ledger, both itemized, both timestamped. Post-booking, user can confirm actuals; variance tracked (§9).
4. **Uncertainty flags:** award space "seen at [time], not held"; prices "may change"; template credit terms "verify."
5. **Irreversibility warnings:** points transfers and non-refundable bookings require explicit confirmation showing consequence ("Transfer is irreversible; award space was seen 12 min ago").
6. **No dark patterns:** no affiliate-ranking disguised as optimization. If a booking link earns affiliate revenue, disclose it; ranking must be provably independent of commission. Publish ranking inputs.
7. **Error honesty:** when data is missing (program not covered, hotel not in catalog), say so and show partial optimum labeled as partial.

---

## 9. Metrics

### North star: Audited savings per active trip

**Definition:** For trips where user completes booking checklist (or confirms actuals), audited savings = naive-baseline effective cost − actual booked effective cost, using consistent point valuations, itemized by lever.

Why this metric: it is the value proposition, it is falsifiable, and it resists gaming better than clicks or searches. Guardrails below prevent inflating it via strawman baselines.

### Supporting metrics

| Category | Metric | Notes |
|---|---|---|
| Activation | % new users reaching Pareto result with ≥1 balance/credit deployed; time-to-first-result | Target < 10 min |
| Activation | Balance-entry completion rate; median balances entered | Friction detector |
| Engagement | Trips created / user / quarter; re-optimizations per trip | Power users plan in bursts |
| Value | Median audited savings per booked trip; % trips saving > $250 | $250 ≈ 2× annual price |
| Value | Credit utilization: $ credits deployed before expiry / $ credits entered | Stranded-value reduction |
| Trust | Post-booking variance: quoted vs. actual cost; % options still bookable at click | Data-quality SLA |
| Retention | 12-month renewal; trips in year 2; saved-trip return rate | Annual product, seasonal use |
| Revenue | Trial→paid conversion; ARPU; refund rate with reason | $119–$149/yr hypothesis |
| Guardrail | Baseline-inflation audit: sampled baselines vs. independent cash search | Anti-gaming |
| Guardrail | Complaints: stranded points, expired-credit misses, wrong eligibility | Trust incidents, severity-weighted |

### Pricing evidence & test

$119–$149/year hypothesis rests on: reference-case savings $900–$1,700 on one trip; premium-card holders already pay $95–$895 card annual fees and for adjacent tools; annual cadence matches credit-expiry cycles. Test: two price points ($119 vs. $149), annual only at launch, 14-day trial gated on first optimization (value before paywall), money-back if first booked trip saves < subscription price (audited definition). That guarantee is both marketing and a forcing function for honest baselines.

---

## 10. Activation & retention

### Activation

- Show the math before signup (reference example, fully itemized).
- First-trip concierge defaults: pre-filled credit templates for cards selected.
- "Aha" moment defined: first Pareto result showing a non-obvious lever (date shift, split stay, credit deployment) with dollar value. Instrument which lever triggers conversion.
- Empty-state honesty: cash-only mode labeled as limited, with quantified upside of adding balances.

### Retention

Annual, bursty usage is expected; retention ≠ weekly actives.

- **Credit-expiry radar:** alerts 90/30/7 days before entered credits/certificates expire, with suggested deployment. This alone can justify renewal.
- **Saved-trip monitoring:** price/award-change diffs (post-MVP).
- **Balance health report:** quarterly stranded-value summary.
- **Renewal moment:** annual audited-savings statement ("You saved $1,240 across 2 trips; $0 credits expired") before renewal charge.
- **Seasonal prompts:** tied to user's trip cadence, not generic blasts. Unanswered nudge = dead; do not re-send.

---

## 11. Roadmap: prototype → production

### Phase 0 — Prototype (now)

- Seeded reference trip (China case), manual balances/credits, heatmap + Pareto + detail, audited-savings ledger, booking checklist.
- Data: curated/mocked with provenance labels; no live booking.
- Test with 8–12 power users (premium-card holders with a real upcoming complex trip).
- **Kill criteria:** < 50% of testers say they'd trust the recommendation enough to book from it; or median perceived savings < $250/trip; or balance entry takes > 15 min median. Any one → redesign or stop before live-data spend.

### Phase 1 — MVP (live data, constrained)

- Live cash fares + hotel rates via licensed APIs; award data for top programs only; credit-template catalog for major premium cards.
- Accounts, saved trips, shareable links, payment ($119–$149 test), expiry alerts.
- Geography/program scope deliberately narrow; partial-optimum labeling where coverage ends.
- **Kill criteria:** quoted-vs-actual variance > 10% median; < 15% trial→paid; median audited savings < 2× price; support/trust incidents > 2% of booked trips. 

### Phase 2 — Coverage & monitoring

- More award programs, hotel collections, certificate types; saved-trip re-optimization and diff alerts; screenshot/CSV balance import with confirmation.
- Multi-traveler split-PNR handling matured; group cost-splitting view.
- **Kill criteria:** data-licensing cost per active user > 40% of ARPU with no path down; monitoring alerts drive < 10% incremental re-optimization; renewal < 50%.

### Phase 3 — Production scale

- Optional account aggregation (only with clear user demand + security review); partner booking integrations where ranking independence is contractually preserved.
- Ground transport + activities as constraints (not full optimization); price-change prediction as advisory layer with accuracy published.
- Team/family plans.
- **Kill / pivot criteria:** affiliate/partner revenue pressure compromises ranking independence (existential — refuse or pivot); CAC payback > 18 months at $149; audited savings compress below $250 median as competitors copy joint optimization (differentiate on trust/audit or exit).

### Standing kill rule

If audited savings cannot be honestly shown to exceed subscription price for the median paying user, the product should not charge. The money-back guarantee (§9) operationalizes this.

---

## 12. Risks & open questions

- **Data access:** award availability is the scarcest input; licensing/scraping terms and rate limits may cap coverage. Mitigation: narrow program set, partial-optimum honesty, user-confirmed availability step before transfers.
- **Eligibility complexity:** credit terms (channel, minimum stay, property lists, split-stay rules) change; templates need verification cadence and versioning.
- **Valuation subjectivity:** ¢/point assumptions swing optima. Mitigation: user controls + sensitivity display, never a hidden constant.
- **Liability:** wrong eligibility advice can strand real money. Mitigation: verify-before-transfer flow, plain-language disclaimers, no booking execution in MVP.
- **Competitor response:** Google/Mindtrip could add balance-aware features; moat is auditability, credit-expiry system of record, and power-user trust — not search breadth.
- **Open:** Which 5 award programs + which hotel collections cover 80% of target users' trips? What is median balance-entry time with templates? Does the guarantee attract gaming (fake baselines by users)?

---

## 13. Prototype success definition

Prototype succeeds if, in moderated tests with power users planning a real trip:

1. ≥ 70% reach a Pareto result unaided in < 10 minutes.
2. ≥ 50% identify a savings lever they had not considered.
3. Median stated willingness to pay ≥ $119/year after seeing their own audited ledger.
4. Zero trust-critical misunderstandings (users correctly state what is held vs. seen, what is irreversible, and what the baseline is).

Anything less is a redesign signal, not a launch signal.
