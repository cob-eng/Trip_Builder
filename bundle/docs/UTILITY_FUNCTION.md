# Utility / value function — calibrated default

Jacob, Dec 14, 2026 23:30 EST: "do some research whenever you develop that
utility function. Don't do it naively… if there's any sort of similar
recommendation algorithms on other travel sites, try and study those."
Companion to COMBINATORICS_SOLVER.md (DP over time-expanded DAG; marginal =
total-with − total-without, both re-optimized).

## Verdict up front

No travel site publishes a trip-level utility function. OTAs rank single
properties; academia models single-destination choice and single-city POI
orienteering. Nobody public optimizes a multi-city trip's nights × extensions
× cost jointly — that gap is the product. But the pieces are well studied, and
they pin the functional form and several parameters. The rest is honest
calibration with stated ranges and falsifiers, not false precision.

## 1. What the evidence actually says

### 1.1 Discrete-choice / random-utility modeling (the academic core)
- Tourism destination choice is routinely modeled as random utility
  (Thurstone/McFadden): U = βX + ε, attributes = price, travel time/distance,
  accommodation, environment, activities; mixed logit for taste heterogeneity
  (destination-image valuation, Tourism Economics 2015; Nicolau 2010 variety-
  seeking in Spain, 26 destinations, mixed logit).
- **WTP-space parameterization beats coefficient-space** (Train & Weeks;
  Scarpa et al., Alps destination choice): estimate willingness-to-pay per
  attribute directly, because WTP = β_attr/β_price ratios blow up when the
  price coefficient is random. Design consequence: **express utility in
  dollar-equivalents with one explicit $/util exchange rate**, not abstract
  points with hidden price weight. This matches ENGINE_ARCHITECTURE's
  PreferenceVector-as-exchange-rates.
- Heterogeneity is real and large: variety-seeking vs inertial segments
  respond oppositely to distance (Nicolau 2010 — variety-seeking reduces
  distance disutility, inertia increases it). One default + slider is right;
  one fixed weight for everyone is wrong.

### 1.2 Variety-seeking / multi-destination
- 30–50% of trips are multi-destination (Lue, Crompton & Fesenmaier 1993,
  via Tussyadiah et al.); stated motives: variety/multiple-benefit seeking,
  preference heterogeneity, risk reduction, economic rationalism.
- Lancaster characteristics model: travelers consume destination
  *characteristics* (food, beach, culture), and multi-city bundles can beat
  single cities on characteristic mix — formal basis for quality exponents
  per attribute rather than a single city score.
- Satiation: utility from a destination decreases with accumulated exposure
  (Chintagunta attribute-satiation, applied by Nicolau). Within-trip analogue:
  diminishing marginal utility per additional night in one place.
- Sightseeing-choice calibration (Kyoto, 37 areas, 2022): history-dependent
  diminishing marginal utility across POI categories + fatigue, modeled with
  a gamma-CDF discount on accumulated category utility. Direct evidence for
  concave per-category returns, not linear night-counting.

### 1.3 Itinerary recommendation literature
- PersTour (Lim et al., IJCAI 2015 / Info. Systems 2018): orienteering
  formulation, POI profit = popularity × user-interest match, personalized
  visit durations, explicit user tradeoff slider between popularity and
  interest. Lessons: profit is multiplicative (quality × match), duration is
  a choice variable, and the tradeoff parameter belongs to the user.
- Tourist Trip Design Problem generally: maximize collected profit subject to
  time budget — our DP is the multi-city, priced version with cost in the
  objective instead of only time.

### 1.4 OTA ranking signals (publicly documented, weights never published)
- Airbnb (help center): quality (ratings/reviews, content, cancellations),
  popularity (engagement), price vs comparable listings, location; algorithm
  explicitly **encourages variety** in results.
- Booking.com "how we work": order rests on click-through, gross and net
  bookings — themselves driven by review scores, availability, policies,
  pricing, content quality — **plus commission level/speed and Genius/
  Preferred Partner membership**.
- Expedia sort disclosure: location, price competitiveness (vs site, own
  history, other sites), review scores + count, past bookings, availability,
  cancellation/relocation rates, **and how much Expedia is paid**.
- TripAdvisor Popularity Index: quality × quantity × recency of reviews,
  relative within destination, recalculated daily; commercial relationship
  explicitly excluded. Google Travel: dozens of relevance factors incl.
  ratings/reviews; exact weights undisclosed.
- Takeaways: (a) quality signals are review-based and recency-weighted —
  our city/hotel quality inputs should be too; (b) price is judged
  *relative to comparables*, supporting log/ratio price terms over absolute;
  (c) OTA ranking optimizes conversion × commission, **not user utility** —
  copying their weights would import their conflict of interest. Study the
  signals, reject the objective.

### 1.5 Travel-time valuation & price sensitivity (hard numbers)
- USDOT value of travel time: ~$19.6/hr all-purpose, ~$32.3/hr business
  (2022$); personal/leisure conventionally 35–60% of wage. Revealed-preference
  studies land higher: ~$19.38/hr rideshare wait (UChicago), median breakeven
  ~$34/hr TNC-vs-transit Chicago (IQR $21–60). Vacation time is scarcer than
  commute time; door-to-door hop hours also burn a vacation day fraction.
- Hotel demand elasticity: aggregate roughly −0.5 to −1.5; leisure-OTA
  segment −1.0 to −1.5 (elastic, comparison shoppers), occasion/honeymoon
  −0.2 to −0.4 (inelastic). Large-sample lodging estimates are far more
  inelastic (−0.07 to −0.17, Singh & Corsun 2023) — but that's market-level
  demand, not choice among comparable options, where substitution is high.
  For ranking *among* itineraries, the elastic end is the relevant one:
  users trade destinations for price readily.

## 2. Calibrated default

Score itineraries in dollar-equivalents (WTP space, §1.1):

```
Value(itinerary) = λ · [ Σ_i A_i · n_i^α  +  B · max(0, stops − 1) ]
                   − effective_cost
                   − φ · door_to_door_hours
                   − μ · hops
A_i = 10 · Food_i^0.35 · Beach_i^0.25 · Sights_i^0.40   (each 0–1 normalized)
```

| Parameter | Default | Range | Basis |
|---|---|---|---|
| α (night diminishing returns) | 0.55 | 0.40–0.70 | Satiation/Kyoto concavity (form: evidence; value: calibrated guess) |
| Quality exponents food/beach/sights | .35/.25/.40 | shelf presets shift ±.15 | Lancaster characteristics (form: evidence; split: guess, user shelf overrides) |
| B variety bonus / extra stop | 1.2 util | 0.5–2.5 | Variety-seeking segment exists (evidence); magnitude guess |
| λ $/util tradeoff (slider) | $80 | $40–$160 | Calibrated so 2 marginal Lisbon nights ≈ $250–300, extension city 3n ≈ $900–1,100 gross — vs typical hop+hotel deltas |
| φ friction $/door-to-door hour | $20 | $14–$35 | USDOT all-purpose $19.6; revealed $19–34 (evidence) |
| μ fixed hop penalty | $40/hop | $0–$100 | Packing/check-in/move friction (ENGINE_ARCHITECTURE move penalty; guess) |

Sanity check (Lisbon/Athens/Madrid, A≈8/8.5/7.5): Lisbon 6→4n loses
8·(6^.55−4^.55)=8·0.54≈4.3 util ≈ $345 at λ=80 — the give-up an extension
must beat. Madrid 3n adds 7.5·3^.55≈13.7 util + B 1.2 ≈ $1,190 gross, minus
hop friction (~5h·$20+$40=$140) and its hotel/flight cost delta inside
effective_cost. Extension wins only if its full re-optimized cost delta
(COMBINATORICS_SOLVER §5) stays under ~$1,050 — plausible, not automatic.
At λ=40 (price-first) threshold halves; at λ=160 (exploration-first) most
reasonable extensions win. That spread is the sensitivity story to show.

Toggles: lowest total (λ→0), lowest $/night (cost/nights, utility ignored),
max utility (λ default, slider). Pareto frontier always available; scalar
ranking only under stated λ.

## 3. Evidence vs guess, plainly

Evidence: concave returns form; WTP/dollar-equivalent parameterization;
variety-seeking heterogeneity; friction $14–35/hr; quality = recency-weighted
reviews/popularity; price judged relative to comparables; OTA objective ≠
user utility.
Guess: α=0.55, exponent split, B=1.2, λ=80 center, μ=40. These are starting
calibrations chosen for sane marginal tradeoffs, not estimates. Anyone
claiming estimated values here without choice data is fabricating.

## 4. Falsifiers & calibration path

1. **Choice-data falsifier:** log which itinerary users pick from shown
   Pareto sets; fit mixed logit in WTP space. If fitted α outside 0.4–0.7
   or B≈0, default is wrong — update.
2. **Extension take-up:** if users systematically reject extensions the
   default recommends (or accept ones it rejects), λ/B miscalibrated.
3. **Slider distribution:** if most users drag λ to an extreme, default
   center is wrong.
4. **Sensitivity display:** every recommendation shows λ breakpoint where
   ranking flips ("Madrid wins above $55/util; below that, stay Lisbon") —
   generated falsifier copy per ENGINE_ARCHITECTURE §2.
5. **A/B:** utility-ranked vs cheapest-ranked default; measure booking
   completion and post-trip satisfaction, not clicks (OTA lesson).

## 5. Implementation notes

- DP labels carry (cost, hours, utility) Pareto triples (COMBINATORICS_SOLVER
  §6); scalarize at ranking time under user λ — never bake λ into search.
- Quality inputs A_i from recency-weighted review/popularity signals +
  forum co-occurrence; missing quality = gap label, not invented score.
- Shelf presets (food-first, beach, museums) = exponent vectors, per earlier
  Cobb–Douglas shelf decision; no personal-taste defaults.
