# Generic Trip Optimizer Engine — Architecture Design

**Date:** December 13, 2026
**Status:** Design proposal (production-grade target; prototype is the China reference case)
**Reference case:** Multi-city China trip, 2 travelers, ~21 days, cash + award flights + Chase Edit/Select credit stacking
**Companion doc:** `PRODUCT_SPEC.md` (product, personas, UX, metrics). This doc is the engine underneath it.

---

## 0. Design stance

Five commitments drive every choice below:

1. **The unit of optimization is the whole trip**, jointly over dates × routings ×
   programs × hotels × credit/certificate deployment × split stays. Any component
   that optimizes a leg in isolation is a data provider, not the solver.
2. **Auditable, not oracular.** Every figure in a solution carries provenance
   (source, as-of timestamp, terms). The solver must be able to explain *which
   constraint binds* and what relaxing it would buy. An LLM may narrate; it never
   computes the optimum.
3. **Valuation is the user's, not ours.** Points, time, comfort, and location have
   user-owned exchange rates. Defaults exist, are labeled, and sensitivity to them
   is a first-class output. The engine returns a Pareto frontier, not a verdict.
4. **Irreversibility is sequenced last and gated.** Points transfers and
   non-refundable bookings are actions with preconditions (fresh award re-check,
   seat count ≥ travelers, net-benefit threshold), not just line items.
5. **Partial optimum, honestly labeled.** Coverage will always be incomplete
   (programs, properties, locales). The engine reports its own coverage and
   optimality gap instead of silently optimizing over what it can see.

Non-goals for the engine: inspiration/itinerary narrative, in-app ticketing,
price prediction, corporate policy. Those are layers above or beside it.

---

## 1. Core abstractions

Language-agnostic; shown as typed pseudocode. Money is always
`(amount_minor: int, currency: ISO4217)` — never floats. Points are integers.
All datetimes carry timezone; all dates that mean "a night" are local dates.

### 1.1 `TripSpec` — what the user wants (constraints, not an itinerary)

The key move: a TripSpec is a *constraint system with degrees of freedom*,
not a fixed itinerary. The solver's job is to instantiate it.

```
TripSpec {
  id, owner_id, version
  travelers: Traveler[]              // §1.2
  window: DateWindow                 // earliest_start, latest_end,
                                     // duration_range: [min_days, max_days],
                                     // preferred_start?, blackout_dates[]
  stops: StopRequirement[]           // ordered or partially ordered (§1.3)
  must_include / must_exclude: PlaceRef[]
  cabin: CabinRequirement            // per long-haul / short-haul, upgrade tolerance
  flight_limits: { max_stops, max_elapsed, min_layover, max_layover,
                   no_redeye?, arrival_window? }
  lodging: LodgingRequirement        // §1.4
  budget: { cash_cap?, points_caps_by_program?, effective_cap? }
  preferences: PreferenceVector      // §1.5 — exchange rates + weights
  flexibility: { date_shift_penalty_per_day, stop_drop_penalty,
                 stop_reorder_allowed, open_jaw_allowed }
  payer: PayerRef                    // who pays ≠ who travels
  baseline_ref?: SolutionId          // naive baseline for audited savings
}

StopRequirement {
  place: PlaceRef                    // city / region / airport cluster, locale-resolved
  nights: [min, max]                 // range, not a number — solver allocates
  required: bool                     // must-hit vs. droppable at a penalty
  anchor_dates?: [earliest, latest]  // e.g. event-anchored stop
  lodging_override?: LodgingRequirement
  activities_anchor?: ConstraintRef[] // fixed-date events pin the stop
}
```

Departure × duration grid search (the prototype's outer loop) is just the
special case where `window` and `duration_range` are enumerated and stop
night-ranges are allocated by the inner solver. Nothing in TripSpec assumes
round-trip, single origin, or fixed length.

### 1.2 `Traveler` — positioning is per-person

```
Traveler {
  id, display_name
  home: PlaceRef                     // origin airport cluster
  return_to: PlaceRef                // may differ from home (brother → STL, Jacob → WAS)
  join_at?: StopRef | date           // late join / early leave
  leave_at?: StopRef | date
  documents: { passport_expiry, visas_held[], residency }  // entry-rule inputs
  loyalty: { program_id -> member_tier, member_number? }   // pricing/benefit flags
  room_share_group: GroupId          // who shares a room with whom
  bedding_need?: enum                // twin / king / either — a constraint, not a wish
  accessibility_needs[]
}
```

Multi-traveler positioning falls out of this: each traveler generates their own
positioning legs (home → join point, leave point → return_to), rooms are
allocated per `room_share_group` with occupancy/bedding constraints, and award
inventory must satisfy *seats ≥ travelers on that leg* or explicitly produce a
split-PNR solution flagged as such. Cost allocation (who owes whom) is a
reporting view over the Solution ledger, parameterized by `payer` and split
rules — never baked into optimization.

### 1.3 Itinerary skeleton

A **skeleton** is one concrete instantiation of the TripSpec's discrete choices:
start date, duration, stop order, nights per stop, gateway airports. Skeletons
are cheap to generate and score coarsely; offers are fetched only for skeletons
that survive pruning (§3). This separation is what keeps the search tractable.

### 1.4 `LodgingRequirement` + dynamic hotel utility (location-first)

Jacob's standing rule — location is the biggest hotel feature, weighted above
price and amenities — generalizes to a **lexicographic-ish utility**: location
acts as a near-hard floor with steep marginal utility, price/amenities trade
off only above that floor. Formally, hotel utility is a vector, not a scalar:

```
LodgingRequirement {
  min_quality_tier, brand_constraints?, refundability: required|preferred|any
  occupancy: derived from room_share_group + bedding_need
  location: {
    anchors: [{ place, weight, max_walk_min? }]   // sights, transit, event venue
    neighborhood_allowlist? / denylist?
    transit_access_min?: score floor
  }
  utility_weights: { location, price, quality, amenities, refundability }
  location_floor: score              // below this, property is infeasible
                                     // unless user explicitly relaxes
}
```

Hotel scoring is **dynamic** in three senses:

- **Context-dependent anchors:** the right neighborhood depends on which sights
  are planned that stop, arrival station/airport, and next departure point.
  Anchors are computed per skeleton, not stored per property.
- **Diminishing returns:** utility curves are concave (e.g. walk-time utility
  decays smoothly; the 5th amenity is worth ~nothing). Linear weights produce
  absurd optima (a palace 90 minutes out beating a good hotel in the center).
- **Stay-shape interaction:** a split stay (2+2 nights to deploy two credits)
  incurs a move penalty (packing, check-in friction, lost morning) priced in
  the preference vector, so credit stacking only wins when it actually pays.

The locale pack supplies location priors (neighborhood desirability, transit
quality, safety flags); the engine supplies the utility math. Neither hardcodes
the other.

### 1.5 `PreferenceVector` — exchange rates

```
PreferenceVector {
  point_values: { program_id -> cents_per_point }   // user-overridable, dated defaults
  time_value_cents_per_hour
  comfort: { stop_penalty, redeye_penalty, layover_curve, cabin_upgrade_value }
  risk_aversion: { nonrefundable_penalty_pct, split_pnr_penalty,
                   tight_connection_penalty, award_unheld_penalty }
  move_penalty_per_hotel_change
  date_shift_penalty_per_day
}
```

Every Solution is scored under a PreferenceVector; re-scoring under a changed
vector must be cheap (no re-fetch), because the Pareto UI re-ranks live as the
user drags valuation sliders.

### 1.6 `Wallet` and instruments — balances, credits, certificates

```
Wallet {
  balances: Balance[]        // { program_id, amount, expiry?, as_of, source: manual|import }
  credits: Credit[]          // §1.7
  certificates: Certificate[]// { type: free_night|companion|upgrade, cap, expiry,
                             //   brand/program scope, terms_ref }
  cards_held: CardRef[]      // earning rates, portal multipliers, benefit flags
  transfer_edges: TransferEdge[]   // §1.8, usually from catalog, user-filtered
}
```

### 1.7 `Credit` — the stacking unit

Credits are where naive tools lose the most money, so Credit is a first-class
object with an eligibility predicate, not a dollar amount:

```
Credit {
  id, template_id?, template_version   // catalog template it was instantiated from
  kind: travel_statement | hotel_collection | airline_fee | dining | other
  amount: Money
  cadence: annual | semiannual | monthly | one_time
  period: { opens, expires }           // charge-by vs. stay-by distinguished:
  expiry_semantics: charge_by | stay_by | book_by
  eligibility: EligibilityPredicate    // §1.9
  combinable_with: CreditId[] | none | same_booking_group
  min_spend?, min_nights?
  channel: portal_only | direct_only | any   // e.g. Chase Edit/Select via Chase Travel
  partial_use: bool                    // does unused remainder survive?
  status: available | deployed | expired | unknown_verify
  alternative_use_value: Money         // shadow price if NOT used here (§4.3)
}
```

Chase Edit/Select in the prototype is then just data: two $250 Edit credits
(2+ night minimum, Edit-collection properties, Chase Travel channel, cannot
combine on one booking, split-stay 2+2 to deploy both) plus a $250 Select
credit with its own property set and Dec 31 charge-by expiry. The solver
discovers split stays because the move penalty (§1.4) is smaller than the
second credit — no Chase-specific code anywhere.

### 1.8 `TransferEdge` — the guardrail graph

```
TransferEdge {
  from_program, to_program
  ratio: rational                    // 1:1, 4:3, 3:1 — exact, not float
  min_increment, increment_step      // e.g. 1,000-point blocks
  transfer_time: instant | hours | days   // distribution, not a point estimate
  bonus_windows?: [{ ratio_multiplier, valid_period }]  // transfer bonuses
  reversible: false                  // almost always; field exists to force the check
  eligibility: requires_card_tier?   // e.g. CSP pre-Jun-2026 4:3 vs. CSR 1:1
}
```

### 1.9 `EligibilityPredicate` — a small declarative DSL

Credit/certificate/offer eligibility is expressed as data so templates can be
versioned without code deploys:

```
Predicate = All(Predicate[]) | Any(Predicate[]) | Not(Predicate)
          | ChannelIs(channel) | PropertyInCollection(id)
          | NightsAtLeast(n) | SpendAtLeast(Money) | BrandIs(id)
          | BookedBy(date) | StayWithin(period) | PaidWith(card_ref)
          | CabinIs(cabin) | ProgramIs(id) | TravelerCountAtLeast(n)
```

Predicates are evaluated against a candidate booking component and must return
**why** (which clause failed) — the explanation layer (§3.6) depends on it
("Select credit unusable: property not in Select collection").

### 1.10 `Offer` — a priced, sourced, expiring claim

An Offer is not a price; it is a *claim* about a bookable thing, with terms
and a freshness envelope. This is the single most important modeling decision
for trust.

```
Offer {
  id, provider_id, fetched_at, valid_until_estimate
  kind: flight | lodging | ground | activity
  covers: RequirementRef             // which leg/stop/travelers it satisfies
  itinerary: Segment[] | Stay        // times, airports/stations, property, room
  price: PriceBreakdown              // §1.11 — cash, points, taxes, fees, separately
  terms: { refundable, changeable, cancellation_deadline, bedding_confirmed,
           occupancy, fare_class / rate_plan, baggage_included }
  inventory: { seats_or_rooms_seen, confidence: held|seen|estimated|modeled,
               pax_count_checked }
  earning: [{ program_id, amount }]  // points/miles earned if booked this way
  channel: direct | portal(id) | ota(id)
  deep_link, source_label            // provenance, shown to user verbatim
  eligibility_flags: { credit_eligible: CreditId[] (evaluated), ... }
}
```

`inventory.confidence` distinguishes **live-observed** from **modeled/estimated**
(the prototype's "LIVE vs. est." distinction). Modeled offers may guide search
but a Solution containing them is labeled provisional and cannot pass the
transfer guardrail (§4.2).

### 1.11 `PriceBreakdown` and the ledger

```
PriceBreakdown {
  cash: Money                        // out-of-pocket, taxes/fees itemized below
  taxes_fees: Money                  // subset of cash, shown separately
  points: [{ program_id, amount }]   // award cost, per program
  credits_applied: [{ credit_id, amount }]
  certificates_applied: [certificate_id]
  earning: [{ program_id, amount }]
}
```

### 1.12 `Solution` — a complete, feasible, explained trip

```
Solution {
  id, spec_id, spec_version, skeleton
  components: Component[]            // chosen Offer + role (leg/stay) + travelers
  booking_actions: BookingAction[]   // ordered DAG (§3.7), incl. transfers
  ledger: Ledger                     // §1.13
  score: ScoreVector                 // §2 — multi-objective, not a scalar
  feasibility: { hard_constraints_met: bool, violations: [] }
  risks: RiskFlag[]                  // split PNR, unheld award, bedding unconfirmed,
                                     // tight connection, modeled prices, expiry cliff
  explanation: Explanation           // binding constraints, lever attribution
  coverage: { programs_checked[], programs_missing[], optimality_gap_estimate }
  generated_at, preference_vector_version
}
```

### 1.13 `Ledger` — effective cost, itemized

```
Ledger {
  cash_total, points_by_program, credits_deployed, certificates_deployed
  points_earned_by_program
  effective_cost = cash_total
                 + Σ points_spent × point_value(program)
                 + Σ opportunity_cost(credit/cert deployed)     // §4.3
                 − Σ points_earned × point_value(program)
  balance_after: { program_id -> amount }   // never negative (hard constraint)
  stranded: Instrument[]                     // expiring soon, unused by this solution
}
```

The ledger is recomputed from components by a pure function — never stored as
authoritative numbers that can drift from the components. Audited savings =
baseline ledger − solution ledger under the *same* PreferenceVector, itemized
by lever (dates / award-vs-cash / credit deployment / split stay / hotel
choice / routing) via counterfactual re-scoring.

---

## 2. Objective: multi-objective first, scalar second

The solver optimizes a **ScoreVector**, and only scalarizes for ranking within
the frontier:

```
ScoreVector {
  effective_cost, cash_out_of_pocket,
  total_travel_time, worst_leg_elapsed, stops_total,
  comfort_score, hotel_utility_min, hotel_utility_mean,  // min matters: one bad
                                                         // hotel ruins a stop
  refundability_share,           // fraction of spend refundable
  credit_utilization,            // $ deployed before expiry / $ at risk
  risk_score                     // aggregated RiskFlags under risk_aversion
}
```

- **Pareto frontier** over (effective_cost, travel_time, comfort/hotel utility,
  risk) via ε-constraint sweeps: fix bounds on all-but-one objective, minimize
  the remaining one, vary bounds. This produces the labeled archetypes
  (Cheapest / Fastest / Best credit use / Most comfortable / Recommended).
- **Recommended** = scalarization under the user's PreferenceVector, with the
  weights printed next to it. Falsifier copy is generated, not written:
  "Cheapest assumes United miles at 1.0¢; at ≥1.4¢ option B wins" — computed
  by finding the valuation at which the ranking flips.
- **Hard constraints are never traded off silently.** Balance ≥ 0, award
  seats ≥ travelers (or flagged split), credit eligibility, expiry semantics,
  occupancy/bedding, entry-rule feasibility, location floor. Relaxing one
  requires an explicit user action, recorded in the spec version.

---

## 3. Solver architecture

### 3.1 Pipeline

```
TripSpec + Wallet
      │
  [1] Normalize & validate ── resolve places via locale packs, expand travelers
      │                        into leg/room requirements, load constraint calendar
  [2] Skeleton generation ─── date grid (departure × duration) × stop orderings
      │                        × night allocations × gateway choices; coarse scoring
      │                        with modeled prices; prune to beam width B
  [3] Offer acquisition ───── per surviving skeleton, fetch cash + award + lodging
      │                        offers via providers; cache with TTL by offer kind;
      │                        record coverage (what was NOT checked)
  [4] Component pruning ───── dominance pruning within each requirement slot
      │                        (an offer worse on price, time, terms, utility dies)
  [5] Composition ─────────── choose one offer per slot + assign credits/certs
      │                        + choose point sources (balance vs. transfer)
      │                        subject to all hard constraints  → candidate Solutions
  [6] Pareto filter & rank ── frontier, archetypes, sensitivity breakpoints
  [7] Explanation ─────────── binding constraints, lever attribution vs. baseline,
      │                        "why not cheaper?" counterfactuals
  [8] Booking plan ────────── action DAG with guardrail gates (§3.7, §4.2)
      ▼
  Solutions + frontier + heatmap aggregates
```

The date heatmap is a by-product: best feasible effective cost per
(departure, duration) cell from stage 5, with infeasible cells carrying their
reason (no award space / credit ineligible / entry-rule), never blank.

### 3.2 Why this decomposition (and not one big ILP, and not an LLM)

- **Monolithic ILP/CP over everything** fails on offer acquisition: you cannot
  fetch live offers for every cell of a 30×10 date grid × routings × hotels.
  Fetching is the scarce resource (rate limits, latency, licensing), so search
  must be *fetch-aware*: coarse modeled scoring decides where to spend fetches.
- **Pure greedy/beam** fails on credit stacking: deploying credit A on hotel 1
  vs. hotel 2, split-stay shapes, and transfer-source choice are assignment
  problems where greedy visibly strands value.
- **LLM-as-solver** fails auditability: no optimality claim, no constraint
  guarantee, no reproducible ledger. LLMs belong in narration and in
  unstructured-input parsing (paste an itinerary → TripSpec draft), behind
  validation.

So: **beam search over skeletons (fetch economy) + exact assignment inside a
skeleton (credit/points optimality) + Pareto sweep outside.** The engine
reports an optimality-gap estimate: best found vs. a relaxation bound
(e.g. per-slot minima ignoring shared constraints). "Optimal within searched
space; gap ≤ $X vs. relaxation" is an honest, checkable claim.

### 3.3 Stage 2 — skeleton generation & coarse scoring

- Enumerate departure dates × durations within window (the prototype grid),
  stop orderings if `reorder_allowed` (bounded; must-hit anchors pin order),
  night allocations via DP over stops (min/max nights, anchor dates,
  constraint-calendar multipliers per stop-night).
- Coarse score uses **modeled prices**: seasonal/holiday multipliers from the
  constraint calendar, historical award-tier tables, hotel rate priors from
  locale packs. Modeled ≠ invented: each prior carries source + date, and
  stage 5 replaces them with live offers before any Solution is shown as
  bookable.
- Beam width adapts to fetch budget and user patience (anytime property:
  best-so-far frontier is always available; search deepens until time/fetch
  budget exhausts).

### 3.4 Stage 5 — composition as constrained assignment

Within a skeleton, slots are: each flight leg (per traveler group), each
stay (possibly split into sub-stays), each ground leg. Decision variables:
offer choice per slot, credit/certificate assignment to components, point
source per award (existing balance vs. each inbound TransferEdge).

This is solved exactly with CP-SAT / ILP at prototype scale (slots ≤ ~20,
offers/slot ≤ ~30 after pruning, credits ≤ ~12) — milliseconds to seconds.
Constraints encoded directly from §1: eligibility predicates, combinability,
min-nights/spend, balance floors, seat counts, bedding/occupancy, expiry
semantics against booking date vs. stay date. Split stays are modeled by
pre-generating sub-stay offer variants (e.g. 4n → 2+2, 3+1) only where a
credit's min-nights makes splitting potentially profitable — bounded
combinatorics, discovered by the solver, not hardcoded per card.

Fallback if ILP is unavailable (edge deploy, huge instance): min-cost flow for
credit assignment + local search over offer choices, with the optimality gap
reported larger. The interface is `compose(skeleton, offers, wallet, prefs)
→ Solution[]`; the algorithm behind it can evolve.

### 3.5 Incremental re-optimization

Saved trips re-run on triggers: price/award change, credit expiry approach,
balance change, spec edit. Requirements:

- Offer cache keyed by (requirement signature, provider) with per-kind TTL
  (award space: minutes; hotel rates: hours; modeled priors: days).
- Diff output, not just new optimum: "return +1 day, Select credit now
  deployable, saves $238" — computed by ledger/component diff.
- Spec versioning: every Solution cites the spec + wallet + preference
  versions it was computed under. Stale solutions are labeled, never silently
  presented as current.

### 3.6 Explanation layer

For each frontier Solution, generate:

- **Binding constraints:** constraints at their bound whose relaxation would
  improve the score (from ILP duals / counterfactual re-solves: +1 award seat,
  +$100 balance, credit combinable, ±1 day). Ranked by dollar value.
- **Lever attribution vs. baseline:** sequential counterfactuals (baseline →
  date shift only → + award-vs-cash → + credits → + split stay → full
  solution). Order-dependence is disclosed; attribution sums to total savings.
- **Why-not-cheaper:** the cheapest *infeasible* neighbor and the single
  constraint that kills it. This is the trust feature power users audit first.

### 3.7 Booking plan as an action DAG

```
BookingAction {
  kind: hold | book_cash | book_award | transfer_points | apply_credit
        | confirm_availability | verify_terms
  depends_on: ActionId[]
  irreversibility: reversible | costly | irreversible
  gate: GateCondition[]        // e.g. award re-checked < 15 min ago,
                               // seats ≥ travelers, user confirmed residual
  deep_link, exact_amounts, expected_ledger_delta
  status: pending | done | failed | skipped   // user-marked; balances update
}
```

Canonical ordering: refundable holds first → confirm award space → transfer
points (gated, §4.2) → book award → book cash legs → apply channel credits.
The DAG, not a list, because independent legs can proceed in parallel and a
failed step must invalidate only its dependents.

---

## 4. Cross-cutting mechanisms

### 4.1 Constraint calendar

A unified temporal layer every stage consults:

```
CalendarEvent {
  kind: public_holiday | festival | mega_event | school_break
      | credit_expiry | certificate_expiry | blackout | visa_lead_time
      | pto_window | award_tier_cliff | transfer_bonus_window
  scope: place | program | instrument | traveler
  period, effect: price_multiplier | availability_risk | hard_block
                  | lead_time_requirement | value_cliff
  source, as_of, confidence
}
```

Effects: skeleton coarse scoring (holiday hotel multipliers), feasibility
(visa lead time vs. departure; charge-by expiry vs. booking date), heatmap
annotations (expiry cliff, award cliff), and expiry radar alerts. Calendar
data comes from locale packs (holidays/events) and the wallet (instrument
expiries) — the engine merges them; neither side knows the other's contents.

### 4.2 Transfer guardrail

A transfer is recommended only when **all** hold:

1. Target award offer is `confidence: seen` (live) and re-checked within a
   freshness window (default 15 min) at action time — modeled availability
   never justifies a transfer.
2. Seats seen ≥ travelers on every leg the transferred points will fund
   (or split-PNR explicitly accepted by user).
3. Net benefit vs. best non-transfer alternative (cash, existing balance,
   other program) exceeds a threshold (default: > $50 and > 5% of leg cost),
   *after* counting stranded residual: points transferred in increments that
   strand a remainder are charged the remainder's value at the destination
   program's rate, discounted for stranding risk.
4. Transfer time distribution fits the booking window (a 2-day transfer into
   unheld award space is flagged as speculation, priced with
   `award_unheld_penalty`, and requires explicit user override).
5. Post-transfer balances still satisfy all other legs in the Solution
   (no robbing the return leg to fund the outbound).

The guardrail is a gate on the BookingAction, re-evaluated at execution time,
not a one-time solver opinion — award space seen at solve time may be gone at
click time, and the UI must say so.

### 4.3 Expiring instruments & shadow pricing

A credit's cost in the ledger is its **opportunity cost**, not its face value:

- If the credit would otherwise expire unused (no plausible alternative trip
  before expiry, per calendar + user trip cadence), opportunity cost → ~0:
  deploying it is nearly pure gain, and the solver should prefer it over cash
  even at a worse property — within the location floor.
- If it has a likely alternative use, opportunity cost = expected value of
  that use (face × probability × haircut).
- Certificates likewise: a free-night cert expiring in 30 days with a
  category cap is worth its best feasible deployment on *this* trip vs.
  ~0 if stranded; the same cert with 11 months left is worth close to its
  typical redemption value.

`alternative_use_value` (§1.7) is computed by a shadow-pricing module from
expiry distance, user trip cadence, and historical deployment rates; it is
shown to the user ("using this $250 credit here costs you ~$40 in expected
alternative value — it expires Dec 31") and is user-overridable. Expiry
cliffs also feed skeleton generation: departing/booking before a charge-by
date can dominate a nominally cheaper date after it, and the heatmap must
show that cliff explicitly.

### 4.4 Award + cash joint solving

Cash and award offers compete in the same slot under the same ledger; there is
no "points mode" vs. "cash mode" in the engine (UI toggles are preference
presets). Award offers carry taxes/fees in cash, seat-count inventory, and
program-specific terms (change/cancel, routing rules, married-segment
availability where known). Mixed solutions — award outbound, cash return,
different programs per traveler where inventory forces it — are normal
outputs, with split-PNR and separate-ticket risks flagged and priced.

### 4.5 Earning as a first-class term

Booking channel and payment card change points earned (portal multipliers,
card category bonuses, elite qualifying). Earning enters the ledger (§1.13)
so "book direct at 4x vs. portal at 8x but credit-eligible" is arithmetic,
not folklore. Earning never justifies a worse trip on its own unless the
user's point valuation says it does — the sensitivity breakpoint shows where.

---

## 5. Destination-agnostic vs. China-specific

### 5.1 Destination-agnostic (engine core — build once)

| Capability | Why it's generic |
|---|---|
| Date × duration grid, night allocation DP | Any flexible trip |
| Award + cash joint composition | Any program with both offer kinds |
| Credit/certificate assignment, split stays | Any collection-credit card (Edit/Select, FHR-style, etc. as templates) |
| Transfer graph + guardrail | Any transferable currency |
| Expiring-instrument shadow pricing | Any wallet |
| Pareto frontier, valuation sensitivity | Any preference structure |
| Dynamic hotel utility (location-first) | Anchors/priors vary; math doesn't |
| Multi-traveler positioning, split PNR, occupancy/bedding | Any group trip |
| Constraint calendar mechanics | Events vary; effect types don't |
| Provenance, freshness, coverage, optimality gap | Trust layer, universal |
| Booking-action DAG, irreversibility gates | Universal |
| Baseline + lever attribution | Universal |

### 5.2 China-specific (must NOT be in the core — locale pack + data)

| China-case element | Generic home |
|---|---|
| Qingming / May Day / Canton Fair multipliers, train sell-outs | Constraint calendar events (locale pack) |
| Visa requirement, lead time, passport-validity rule | Entry-rules module (locale pack) |
| Hong Kong as separate entry/customs point; open-jaw HKG exit | Place graph + entry rules (locale pack) |
| HSR (12306) as primary intercity mode; booking-window rules | Ground-transport provider + locale rules |
| Twin-bedding scarcity in some properties; bedding confirmation norms | Lodging terms + locale priors |
| Domestic flight quirks (e.g. DYG–PVG pricing), airport clusters | Providers + place graph |
| Neighborhood/transit priors (Wangfujing, Jing'an, etc.) | Locale hotel-utility priors |
| Payment/channel quirks, portal property coverage gaps | Provider metadata |
| Weather seasonality (south hot/wet in May) | Calendar soft effects (locale pack) |
| United/AA saver-tier behavior on these routes | Award provider data + modeled priors |

**Test of the boundary:** adding Japan, Europe-rail, or a domestic-US road
trip must require *zero* core code changes — only a locale pack, providers,
and templates. If a China fact is found in core code, it's a bug against this
design. Conversely, the China case remains the golden regression test (§7):
the generic engine must reproduce the prototype's conclusions (date cliffs,
credit deployment, award choices) from data alone.

---

## 6. Locale pack interface

A locale pack is versioned data + provider bindings, conformance-tested,
independently updatable (holiday calendars and entry rules change yearly;
the engine must not redeploy for them).

```
LocalePack {
  id, version, coverage: PlaceRef[]        // countries/regions/cities
  place_graph: { places, aliases, airport/station clusters,
                 transfer_times between gateways }
  calendar_events: CalendarEvent[]          // holidays, festivals, mega-events,
                                            // school breaks, seasonal multipliers
  entry_rules: EntryRule[]                  // per nationality/residency:
                                            // visa, lead time, passport validity,
                                            // transit-without-visa, separate-entry zones
  transport: { modes[], providers[], booking_window_rules,
               sellout_risk_priors }        // e.g. HSR release windows
  lodging_priors: { neighborhood_scores, transit_access,
                    bedding_norms, quality_tier_mapping,
                    typical_rate_bands_by_season }
  money: { currency, tax_display_norms, tipping_norms }
  channel_quirks: [{ provider, note, effect }]  // portal coverage, payment limits
  risk_flags: [{ kind, scope, note, source }]   // advisories, disruption patterns
  language: { place_name_variants, booking_language_notes }
}
```

Interface rules:

- **Pure data + declarative rules.** No executable code in a pack; effects are
  expressed in the calendar/predicate vocabularies (§1.9, §4.1). This keeps
  packs auditable and safe to update frequently.
- **Every fact carries source + as_of.** Entry rules and multipliers without
  provenance are rejected by pack validation.
- **Versioned and pinned per Solution.** A solution cites pack versions, so a
  calendar correction doesn't retroactively falsify an old ledger.
- **Graceful absence.** No pack for a destination → engine still runs
  (flights/hotels/credits) with coverage labeled "no locale pack: entry
  rules, holidays, ground transport unverified." Partial optimum honesty
  applies to geography too.
- **Provider interface (separate from packs):**
  `search(requirement, travelers, dates) → Offer[] + coverage_report`,
  with rate-limit, cache-TTL, and confidence semantics declared per provider.
  Cash fares, award space, lodging, and ground transport are provider kinds;
  a locale pack *binds* which providers serve its places.

Credit/certificate/card **templates** are the wallet-side analogue: versioned
catalog data (amount, cadence, eligibility predicate, channel, min-nights)
with `last_verified` dates, instantiated into a user's Wallet on confirmation.
Template changes never silently mutate a user's existing instruments.

---

## 7. Data model extensions beyond the prototype

The prototype can hardcode what production must model. Required extensions,
roughly in dependency order:

1. **Provenance & freshness everywhere:** `source, fetched_at, valid_until,
   confidence` on offers, priors, templates, calendar events, balances.
   Staleness is displayed and gates irreversible actions.
2. **Offer snapshots:** immutable record of what was seen when a Solution was
   generated / booked; enables quoted-vs-actual variance tracking (the trust
   SLA) and post-booking audit.
3. **Price componentization:** base, taxes, fees, resort/destination fees,
   baggage, seat selection — "taxes included or not" is where comparisons lie.
4. **Terms as structured data:** refundability, change/cancel deadlines and
   penalties, bedding/occupancy confirmation state, fare/rate class,
   elite-benefit eligibility by channel.
5. **Inventory semantics:** seats/rooms seen, pax count checked, held vs. seen
   vs. modeled, married-segment and split-PNR indicators.
6. **Instrument lifecycle:** credit periods (open/expire, charge-by vs.
   stay-by), certificate caps and brand scope, balance expiries, template
   versioning, deployment status reconciled after booking.
7. **Transfer graph as catalog data:** ratios, increments, timing
   distributions, bonus windows, card-tier-dependent ratios.
8. **Earning model:** per-channel, per-card, per-program earning rates;
   elite-qualifying flags.
9. **Traveler documents & entry feasibility:** passport expiry, visas held,
   residency — inputs to entry rules, stored minimally, never shared with
   providers beyond need.
10. **Preference & valuation history:** dated point valuations (defaults
    table + user overrides), so old ledgers remain interpretable.
11. **Solution lineage:** spec/wallet/preference/pack versions, solver
    version, coverage report, optimality gap, baseline reference.
12. **Actuals & variance:** user-confirmed booked amounts vs. quoted;
    feeds audited-savings metric and provider quality scoring.
13. **Coverage registry:** which programs/properties/locales are searchable,
    via which provider, with what freshness — the engine's self-knowledge,
    surfaced to users as partial-optimum labels.

Privacy posture: balances are user-typed numbers; no bank credentials, no card
numbers, ever (per product spec). Documents data is the most sensitive field
set — encrypt at rest, minimize retention, exclude from analytics.

---

## 8. Correctness, testing, and failure modes

- **Golden cases:** the China reference trip is regression test #1 — engine
  output (frontier shape, credit deployment, date cliffs) must match the
  prototype's hand-verified conclusions within stated tolerance, from data
  alone. Add one case per new locale pack and per new credit template family.
- **Property tests:** balances never negative; credits only where predicate
  holds; seats ≥ travelers or split flagged; ledger recomputation equals
  stored ledger; Pareto set contains no dominated solution; savings
  attribution sums to total.
- **Solver honesty tests:** optimality gap computation validated on small
  instances against brute force.
- **Failure modes & required behavior:**
  - *Award space vanishes between solve and book* → guardrail re-check fails,
    transfer blocked, re-optimize offered. Never "transfer anyway."
  - *Provider outage / rate limit* → degraded coverage label, cached offers
    with age shown, no silent substitution of modeled for live.
  - *Template terms changed* → user instruments unchanged; "verify terms"
    prompt before deployment; version diff shown.
  - *Infeasible spec* → nearest-feasible relaxations ranked by cost
    (drop a stop, shift dates, relax location floor), each labeled with what
    it gives up. Never an empty result with no path forward.
  - *Valuation flip* → breakpoint disclosed (§2), not hidden in a default.

---

## 9. Build order (prototype → production engine)

1. **Core types + ledger + predicates** (§1) with the China case as data.
   Exit test: hand-built China Solution validates and ledgers correctly.
2. **Composition solver** (CP-SAT/ILP) + credit assignment + split stays.
   Exit test: reproduces prototype credit deployment (Edit/Select) unaided.
3. **Skeleton grid + modeled priors + heatmap aggregates.**
   Exit test: reproduces prototype date-cliff structure.
4. **Pareto + explanation + baseline attribution.**
   Exit test: why-not-cheaper answers match hand analysis on golden case.
5. **Provider abstraction + offer cache + coverage reporting**, live cash
   fares/hotels first, award data for top programs.
6. **Locale pack format + China pack extraction** (move every China fact out
   of code), then a second pack (e.g. Japan or Western Europe) as the
   boundary proof.
7. **Booking DAG + transfer guardrail + re-optimization triggers.**
8. **Actuals/variance loop** feeding audited savings.

Each step keeps the golden case green. The engine is "generic" when step 6's
second locale ships with zero core changes — that, not the type system, is
the falsifiable claim of this design.

---

## 10. Open decisions

1. **Solver runtime:** CP-SAT (OR-Tools) vs. ILP (HiGHS) vs. custom
   branch-and-bound — decide on licensing, latency, and explanation needs
   (duals/counterfactuals). Prototype both on the China instance size.
2. **Award data sourcing:** licensed aggregator vs. per-program providers vs.
   user-confirmed availability. This caps coverage more than any solver
   choice; partial-optimum labeling is the mitigation either way.
3. **Shadow-pricing defaults:** how aggressively to assume expiring credits
   strand. Too aggressive → solver burns credits on bad properties; too
   conservative → credits expire. Needs deployment-rate data from real users;
   ship conservative + user override.
4. **Location utility elicitation:** anchors + floor + weights is expressive
   but heavy onboarding. Test whether 2–3 presets (location-first / balanced /
   price-first) capture most users, with full controls for power users.
5. **Fetch budget policy:** how much live searching per optimization run
   (cost, rate limits, latency) vs. modeled-prior reliance — and how to show
   the user the tradeoff ("searched 14 of 40 date cells live; rest modeled").
