# Uniqueness assessment — trip optimizer utility approach

Dec 15, 2026. Question: how unique is joint nights×extensions×cost DP with
satiation utility, z-adjusted city quality, tail-depth capacity, pace dial,
established-route prior, truth-only pricing?

## Blunt verdict

**The line of thinking is genuinely uncommon in products, and almost entirely
commodity in components.** No consumer product found does the joint problem:
choose stops, order, nights per stop, and dates against live prices under an
explicit dollar-denominated satiation utility with a user-facing tradeoff
parameter. Every ingredient, however, exists somewhere: orienteering/MDCEV in
academia, cheapest-order search at Kiwi/Fortrip, pace dials and nights rules
of thumb in small tools, LLM itinerary drafting everywhere, commission ranking
at OTAs. Novelty is the *combination and the objective function*, not any
mechanism. Moat today: none technical. Moat if executed: calibrated
parameters + choice data + trust (truth-only) + distribution. That is a
data/execution moat, not an idea moat, and it is contestable by anyone with
traffic (Google, Booking, Kiwi) in one product cycle if they cared. They
mostly don't care, for incentive reasons below — that indifference is the
real opening.

## What competitors actually do

| Player | Optimizes | Nights/stops choice | Utility explicit? | Prices |
|---|---|---|---|---|
| Google Travel/Flights/Hotels, Gemini itineraries | Single leg/property relevance; LLM day-by-day draft | User/LLM picks | No | Live, per component |
| Rome2rio | Leg routing A→B, mode comparison; trip planner organizes user stops | User picks, drag-reorder | No | Estimates per leg |
| Kiwi Nomad / Smart Multi-City | **Cheapest order** of user-chosen cities, nights as user-set range | Order only; cities/nights user-set | No (cost only) | Live flights, one booking |
| Fortrip (closest) | **Joint order×dates×flights+hotels total cost**, validator, pace/budget checks | Order/dates; cities & nights largely user-fixed in case studies | No — cost minimization + heuristics | Live |
| Wanderlog | Organizer: map, shared plan, day route reorder | User | No | Imported bookings |
| TripIt | Post-booking organizer/alerts | n/a | No | Fare/seat tracking |
| Layla / Mindtrip | LLM draft + booking links; Layla human advisor check | LLM proposes | No (opaque) | Live via partners |
| MonkeyTravel / AIFlyTrip / small calculators | LLM split or rules of thumb (big city 4d, small 2d, pace ±1) | Heuristic | No | Mostly none/estimates |
| OTAs (Booking/Expedia) | Property ranking: conversion × commission (disclosed), content, reviews | n/a | Platform's, not traveler's | Live |

Sources: competitor reviews/product pages Nov–Dec 2026 (Mindtrip/Layla/
Wanderlog category split; Rome2rio trip planner docs; Kiwi Nomad docs;
Fortrip optimization case studies pricing all 24 orderings, flights+hotels
jointly, 5–15% order effect; OTA ranking disclosures — Expedia admits
commission input, Booking names conversion/ADR/cancellation/page score/review).

**Fortrip is the falsifier-in-progress.** It already prices every ordering
and date slot jointly and markets exactly "sequence and dates change total
cost." If Fortrip adds stop/nights choice under any quality model, the
remaining delta is the explicit utility + z-quality + truth labels. Watch it.
Kiwi Nomad similarly owns cheapest-order with nights ranges; adding hotels
and a quality term is an extension, not a research project, for them.

## Academic prior art (the thinking is not new there)

- **Orienteering / tourist trip design**: max score tour under time budget,
  team orienteering with time windows (Souffriau 2008, Gavalas 2012/14);
  Google WSDM 2018 multi-day orienteering maximizing worst-day quality on
  visit/check-in data. POI-level, usually single city, no live prices, no
  nights allocation across cities, no dollar tradeoff parameter.
- **MDCEV / Kuhn–Tucker demand**: discrete-continuous destination choice with
  satiation — baseline marginal utility at zero time + diminishing marginal
  utility allocating vacation time across destinations (Van Nostrand 2011
  thesis and Bhat MDCEV lineage). This *is* our functional form family,
  estimated, decades old. Our FUNCTIONAL_FORM.md already queues MDCEV as
  estimation form; uniqueness claim must never touch satiation itself.
- **Discrete choice / length-of-stay**: WTP for trip characteristics incl.
  length of stay (Boto-García et al. 2022: €760 for 10d vs 3d), LOS duration
  models, latent classes. Estimation literature, not productized optimization.
- **Cross-cultural rating bias**: response-style literature (Harzing 2006;
  extreme/middle responding), cultural distance effects on hotel/airline
  ratings (715k reviews, 100+ nationalities; TripAdvisor airline study).
  Z-normalization across markets is standard advice in NPS/review analytics.
  Applying it to excursion tail-depth → city capacity is, as far as found,
  not in literature or products — the most original single piece, and still
  an application, not a discovery.
- **Established-route prior**: recommender systems mining itinerary
  co-occurrence / popularity is standard (POI recommendation, PersTour).
  Forum-route prior is a data choice, not a method invention.

## Commodity vs genuinely novel

Commodity (do not claim): DP/shortest path, orienteering framing, satiation/
concavity, variety bonus, pace slider (small tools have pace ±1 day rules),
cheapest order, joint flights+hotels pricing (Fortrip), LLM drafting,
route co-occurrence priors, z-normalizing ratings, truth labels as UX copy.

Genuinely uncommon combination:
1. **Joint extensive+intensive margin**: stops, order, nights, dates chosen
   together against priced arcs, marginal = re-optimized total-with minus
   total-without. Products fix at least two of these; academia fixes prices.
2. **Explicit dollar utility with user tradeoff λ and breakpoints**
   ("Madrid wins above $55/util"). Nobody exposes the objective; LLM planners
   hide it, OTAs optimize commission. Falsifiable recommendations are a
   product stance competitors' incentives oppose.
3. **Quality/capacity from culturally-adjusted excursion tail depth**
   (A level + τ from high-z count), if validated vs log-population.
4. **Truth-only pricing discipline**: named source + fetched-at, gaps named,
   no estimate dollars in totals. Anti-OTA/anti-LLM positioning; costly to
   copy for commission-funded or hallucination-tolerant rivals.
5. Pace as preference parameter separate from city depth (identified in
   FUNCTIONAL_FORM §5) — subtle, probably unique in product, minor alone.

## Moat defensibility

- **Idea**: weak. Publishable in a blog post; Fortrip/Kiwi/Google could
  replicate the solver in weeks. DP is ~200 lines by our own estimate.
- **Calibration data**: medium, compounding. τ/A/B/λ fitted on logged
  Pareto choices + published-itinerary corpus is not copyable without
  traffic or the corpus work. This is the only durable technical moat.
- **Trust/brand**: medium. Truth-only + breakpoints + named gaps is a
  reputation asset; incumbents can't adopt without indicting their ranking.
- **Distribution/inventory**: negative. No traffic, no booking inventory,
  API/rate-limit dependence (Duffel cooldowns already bind). Incumbents win
  any head-on "plan my trip" query.
- **Incentive shield**: real but temporary. Commission ranking and LLM
  drafting are cheaper for incumbents than honest optimization; the niche
  (optimizer-minded travelers) may stay underserved. If niche proves large,
  shield falls.

## Falsifiers — what would kill the uniqueness claim

1. Fortrip (or Kiwi) ships stop/nights choice with any quality/utility term.
2. A product exposing tradeoff parameter/breakpoints for extensions.
3. Prior art: MDCEV-based consumer planner; z-adjusted attraction tail-depth
   city index in literature/product (search found none; absence of evidence).
4. Google Gemini itinerary + Flights/Hotels joint pricing with nights
   optimization — capability exists in-house (WSDM 2018 team), product
   choice is the only barrier.
5. Our own validation failing: τ doesn't beat log-population, λ breakpoints
   don't predict take-up, truth-only totals lose to estimates on bookability.
   Uniqueness without validity is worthless.

## Bottom line for Jacob

You're not thinking something nobody has thought; economists and OR
researchers thought most of it decades ago, and Fortrip/Kiwi are converging
on the cost half now. What nobody ships is the honest joint version:
explicit utility, endogenous nights/stops, culturally-adjusted quality,
priced arcs, named gaps. That's a real product gap with an incentive moat,
not a patent. Speed and calibration data are the defense; the idea alone
defends nothing.
