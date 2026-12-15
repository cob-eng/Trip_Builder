# Combinatorics / solver design — extension & hopper pricing

Jacob, Dec 14, 2026 23:24 EST: adding trip extensions makes pricing combinatorial;
the return hop can be far pricier than the outbound hop and the initial pricing
algorithm may miss it; "almost starts feeling like a linear programming problem."
Question: can an agent solve this easily?

## Verdict up front

**Yes — easily, for the search itself. No — for exact global optimality over live
prices.** The skeleton search (dates × order × nights × extension) is a small
shortest-path problem solvable exactly in milliseconds once leg prices are known.
The real bottleneck is the one already measured in ROBBIE_CASE_STUDY.md: fetching
live prices (rate limits, portal gating), plus a few genuinely non-additive price
couplings (open-jaw/roundtrip fares, credits) that no solver can decompose away —
those must be priced jointly per surviving skeleton, exactly as
ENGINE_ARCHITECTURE.md §3 already prescribes (beam over skeletons + exact
assignment inside a skeleton). This note formalizes why, and gives the concrete
DP that replaces marginal-hop extension pricing.

## 1. Formalization

Variables
- `d` — departure date (June 2027 test: 30 values)
- `σ` — ordered stop sequence (anchors Lisbon, Athens; ≤1–2 extension cities from
  candidate set C, prefiltered <2h flight / ≤3h rail-ferry, forum co-occurrence)
- `n_i` — nights per stop, integer
- `h_i` — hotel tier/property per stop (incl. split-stay shapes)
- `m_j` — transport mode/offer per leg (flight/rail/ferry, fare class)
- credit/points assignment per component (wallet layer, ENGINE_ARCHITECTURE §3.4)

Constraints
- Σ n_i = total nights (14); floors n_Lisbon ≥ 4, n_Athens ≥ 3, extension ≥ 2
  (below 2 the hop rarely pays); budget ceiling; max stops; anchor dates;
  location floor per hotel; credit eligibility (min nights, channel, expiry);
  balances ≥ 0.

Objective (multi-objective first, ENGINE_ARCHITECTURE §2)
- minimize effective cost = cash + points×cpp + credit opportunity cost − earn
- Pareto vs travel time, hotel utility (location-first), refundability, risk;
  scalarize only for ranking, weights shown.

## 2. Classification: not LP; DP on a DAG, MILP inside, orienteering at the limit

- **Not LP.** Decisions are discrete (city in/out, order, integer nights, fare
  class). LP relaxation would happily buy 0.4 of Madrid. Jacob's intuition is
  right that it is an optimization with constraints; the integer structure is
  what makes it combinatorial rather than linear.
- **Core = shortest path in a time-expanded DAG.** State = (day, city, anchor
  mask / extension-used, nights-in-current-stop capped at floor). Edges: stay
  one night (hotel nightly cost), or travel to next city on that date (leg
  price). Day strictly increases ⇒ acyclic ⇒ exact DP, no solver needed, as
  long as edge prices are known and additive.
- **Inside a fixed skeleton = MILP/CP assignment** (offer per slot, credit
  deployment, split stays, point sources). Small: slots ≤ ~20, offers/slot ≤ 30
  after dominance pruning. This is where a real solver earns its keep.
- **Unbounded version = orienteering / prize-collecting TSP** (choose any subset
  of 110 cities, maximize utility under time/budget) — NP-hard, and the reason
  candidate prefiltering is load-bearing. With anchors fixed and ≤2 extensions
  from a prefiltered C, it collapses back to the DAG DP.
- TSP proper only appears if stop order is fully free with many stops; at ≤6
  stops (PRODUCT_SPEC) even permutation enumeration is trivial.

## 3. Why flight prices break linearity (and naive marginal pricing)

1. **Date-dependence:** leg price is a function p(from, to, date, mode), not a
   constant coefficient. A June grid multiplies every arc by 30 dates.
2. **Directional asymmetry:** p(A→B, d) ≠ p(B→A, d′) — Jacob's return-hop point.
   Any algorithm that prices an extension by its outbound hop, or by a
   symmetric/average hop, systematically understates extensions whose return
   leg lands on a peak date. This is a modeling bug, not a solver limitation:
   in the DAG both hops are separate dated arcs and the asymmetry is automatic.
3. **Open-jaw / roundtrip coupling:** WAS→LIS + ATH→WAS priced jointly can beat
   or lose to sum of one-ways; adding an extension can change which gateway
   pairing is cheapest. Arc prices are then not independent — the DAG optimum
   is exact only w.r.t. the arc prices fed in. Fix: price the long-haul pair
   jointly per skeleton (few surviving skeletons), or add gateway-pair as a
   DP state dimension.
4. **Fare-class inventory:** cheapest bucket sells out; price is a step function
   of remaining seats and travelers, and can vanish between search and booking.
   Truth-only labeling (source + fetched-at) is the mitigation, not math.
5. **Credit coupling:** a $250 Edit credit needs 2+ prepaid nights at one
   property; split 2+2 can double it. Value depends on allocation shape, so
   hotel cost is not separable per night. Handled in the MILP layer, or by
   pre-generating split variants as distinct stay offers.

## 4. Combinatorics bound (June test, computed)

Allocations of 14 nights: Lisbon≥4 + Athens≥3 → 8; + extension≥2 → 21.
Skeletons = 30 departures × (8 + C × slots × 21):

| Extension candidates C | Slots (anchor order fixed / free) | Skeletons total |
|---|---|---|
| 6 | 3 / 6 | 11,580 / 22,920 |
| 12 | 3 / 6 | 22,920 / 45,600 |
| 20 | 3 / 6 | 38,040 / 75,840 |

Naive hotel-tier (3³) × mode (2⁴) multiplier ×432 → up to ~33M leaf combos:
fine for a computer, impossible to *fetch* live. Hence the two-stage design:
modeled/cached prices prune to a beam; live fetch only survivors.

DP state counts (exact, additive arcs): days ~45 × cities × 2^anchors.
Anchors+extension mask ≤ 2³ ⇒ trivial. Full subset DP over C cities:
C=8 → 92k states; C=12 → 2.2M (ok); C=20 → 944M (not ok) — the prefilter
wall, quantified. Beam search B=200, depth ≤4, branch 12, 30 departures
≈ 288k expansions — milliseconds-to-seconds in JS with cached arc prices.

## 5. The design rule (Jacob's flaw, fixed)

> **Never price an extension by its marginal hop. Price complete itineraries,
> and define marginal cost only as a difference of totals:**
> `marginal(ext) = total(best with ext) − total(best without ext)`,
> both sides re-optimized (dates, allocations, gateways may all shift).

Consequences:
- Give-up accounting falls out of the same subtraction (nights taken from
  Lisbon 6→4 etc. are inside the totals, not narrated separately).
- Extension ranking can flip by departure date — report per-date, not one
  global "Madrid adds $X".
- Any cached/modeled arc price used in pruning must be a true lower bound
  (incl. fees floor) or pruning can kill the optimum (SEARCH_SPEED_TRICKS §7).

## 6. Prototype solver (custom DP + Pareto labels)

```ts
// State: (day, city, mask)  mask bits: lisbonDone(>=4n), athensDone(>=3n), extUsed
// Label: {cost, travelMin, utility, path} — keep Pareto-nondominated labels/state
for day in departure..departure+14:
  for each state, label:
    stay:  day+1, same city, cost += hotelNight(city, day, tier), nightsHere+1
    hop:   for next in candidates(city):        // prefiltered <2h, dated arcs
             price = legPrice(city, next, day, mode)   // BOTH directions priced
             if price is gap: label.gaps.push(...)      // truth-only, no dollars
             day+travelDays, next, cost += price, mask updated on floors met
    prune labels dominated on (cost, travelMin, -utility); beam cap B per state
answer: labels at (endDay, home) with mask full -> Pareto frontier
marginal(ext) = bestCost(mask with ext) - bestCost(mask without)  // §5
// Then: top-K skeletons -> live fetch -> MILP assignment (credits/offers) -> re-rank
```

Complexity: O(days × cities × mask × labels × branch). At June scale
(45 × ~14 × 8 × ≤20 × 12 ≈ 1.2M label expansions) — instant in browser/Node.
Exact w.r.t. input arc prices; optimality gap vs live truth is a data
coverage statement, reported as such.

## 7. Solver options (browser/Node)

| Option | License | Size / runtime | Fit |
|---|---|---|---|
| Custom DP (above) | ours | ~200 lines TS | **Recommended for skeleton search.** Exact, auditable, no dependency. |
| HiGHS via highs-js (WASM) | MIT | WASM asset, single-threaded, Worker-able | **Recommended for MILP assignment layer** (credits/offers/splits). Real branch-and-cut; runs Node + browser locally. |
| javascript-lp-solver | Unlicense/MIT (metadata varies) | pure JS, ~90KB prod | Fine fallback for tiny MILPs; weaker numerics/presolve than HiGHS, no need if HiGHS loads. |
| OR-Tools CP-SAT | Apache-2.0 (upstream); community or-tools-wasm ~1.85MB Brotli, multithread needs COOP/COEP | heaviest; iOS Safari coverage unproven | Overkill now; revisit if constraint logic (entry rules, bedding, award seats) outgrows MILP. Native/server only is also viable later. |

Sources checked Dec 14, 2026: highs-js GitHub/npm (MIT, LP/MILP/QP in Node +
browser, single-threaded WASM); jsLPSolver GitHub/npm (pure JS MIP branch-and-cut);
or-tools-wasm GitHub (community packaging, CP-SAT WASM, COOP/COEP for threads).

## 8. Recommendation & limits

1. **Ship custom DP over time-expanded DAG** for departure × allocation ×
   extension search, with dated directional arcs and Pareto labels. This alone
   fixes the return-hop flaw: both hops priced, marginal = difference of totals.
2. **Beam + lower-bound pruning on modeled/cached prices; live-fetch top-K
   skeletons only; price long-haul gateway pairs jointly per skeleton.**
3. **HiGHS WASM for the assignment layer** inside a skeleton (credits, splits,
   point sources) when that layer is built; DP needs no solver today.
4. Limits, honestly: exactness is w.r.t. fetched/modeled arc prices, not the
   live market; open-jaw coupling and credit shapes break pure additivity
   (handled jointly, at fetch cost); candidate prefilter C≤~12 keeps subset
   state sane — beyond that beam search is heuristic and must say so;
   fare inventory moves, so every total carries source + fetched-at and gaps
   stay named, per truth-only rules.

Bottom line for Jacob: it feels like LP because it is constrained optimization,
but the discrete structure makes it a shortest-path/MILP hybrid — and at our
scale that hybrid is easy. The hard part was never the combinatorics; it is
fetching trustworthy dated prices for the arcs, which matches tonight's
timing logs.
