# Utility coefficient tuning search (Dec 15, 2026)

Companions: UTILITY_V2_STATS.md, UTILITY_SHAPE.md, CITY_QUALITY_ZSCORE.md,
STAY_CAP.md. Data: utility-tuning.csv (172 pools, baseline vs tuned winner
per pool). In-app: Trip Optimizer Dev → Utility test → Coefficient tuning
search (same seed/budget, reproducible). **All dollars quarantined model
(2 travelers, Jun 8 2027, fare-band/test-only long-haul, catalog/test-only
hotels); A/tau inputs are hand-set priors. Tuning calibrates coefficients
to Jacob's stated pacing intuition; it does not estimate demand.**

## Setup

Pools: 10 trips (5 Europe + 5 Asia) + 162 Europe anchor pairs (66-pair matrix + 96 expansion-anchor pairs vs Vienna/Budapest/Copenhagen/Stockholm/Dublin/Edinburgh/Florence/Porto; corridor-constrained candidates <=1200km, catalog-expansion.md 23 places as priors), 14n, same DP
combo pools as v2 (dominance-pruned to 41,560 combos that can win
somewhere in the parameter box). Parameters searched: λ ($/util, log-uniform
12–100), variety B_k = B2·decay^(k−2) (B2 0–2.2, decay 0.25–0.95), μ
($0–260/hop), anchor-depth coeff (0–2.6), τ scale (0.65–1.60, snapped to
0.05 grid), route-prior weight (0–3.2 utils), friction ($0–60/hr).
6,000 sets: random 60% + local refinement around top-15 leaders 40%, seed
20261215. Objective (per-pool average): stops outside 3–4 + avg-stops
moment (target 3.5), anchor nights outside 4–5 + anchor-avg moment (4.3),
stay length outside τ-class band (small 2–3n, deep 4–6n), cheap-city
gravity, cost explosion hinge beyond +15%/−20% vs two-city, expert-overlap
loss (1.5·(1−recall) + 0.5·(1−precision) vs established-route sets, trips),
pace gaps <0.25 stops, dead λ slider (same stop count at λ/2 and 2λ).

**MAP regularization is load-bearing.** Unregularized, the search runs to
the box bounds — λ$100 · B₂ 0.67 decay 0.40 (B 0.67/0.27/0.11/0.04) · μ$257 · anchor 2.60 · τ×1.58 · route 0.94 · friction $60/hr, moment loss
0.564 — λ/μ/friction/τ scale up together until
hotel cost stops mattering and shape terms alone allocate nights. The
moments do not identify the overall scale. So total loss = moment loss +
0.08 × prior penalty (log/linear distance from hand-set priors, λ prior
center $40). The tuned vector is the smallest move from intuition that
hits the moments.

## Before / after (172 pools)

| Vector | Result |
|---|---|
| Hand-set v2 λ80 (λ$80 · B₂ 1.20 decay 0.55 (B 1.20/0.66/0.36/0.20) · μ$100 · anchor 0.90 · τ×1.00 · route 1.20 · friction $20/hr) | total 8.461 (moments 8.383, prior 0.98) · stops avg 4.99 (4×2 5×170) · anchors 3.56n (55% 4–5n) · small 2–3n 94% · deep 4–6n 30% · gravity 0% · expert recall 1.00 precision 0.60 F1 0.75 · pace 5.0/5.0/5.0 · dead slider 50% · Δcost median -0.9% (-14.0…+12.0) |
| Hand-set, λ40 only | total 2.589 (moments 2.589, prior 0.00) · stops avg 4.18 (3×12 4×117 5×43) · anchors 3.72n (63% 4–5n) · small 2–3n 83% · deep 4–6n 49% · gravity 3% · expert recall 1.00 precision 0.67 F1 0.81 · pace 4.1/4.5/4.7 · dead slider 0% · Δcost median -1.5% (-17.0…+6.9) |
| **Tuned** (λ$66 · B₂ 1.14 decay 0.48 (B 1.14/0.55/0.27/0.13) · μ$241 · anchor 1.59 · τ×1.29 · route 1.51 · friction $34/hr) | total 1.227 (moments 0.872, prior 4.44) · stops avg 3.69 (3×54 4×118) · anchors 4.13n (79% 4–5n) · small 2–3n 78% · deep 4–6n 69% · gravity 9% · expert recall 1.00 precision 0.82 F1 0.90 · pace 3.4/3.7/4.4 · dead slider 0% · Δcost median -3.1% (-17.1…+4.6) |

Loss components, tuned: stops 0.052 · anchors 0.232 · stays 0.116 · gravity 0.174 · cost 0.000 · quality 0.209 · hopStay 0.001 · identity 0.087 · pace 0.000 · breakpoint 0.000.
Hand-set λ80 components: stops 5.300 · anchors 0.725 · stays 0.132 · gravity 0.000 · cost 0.000 · quality 0.254 · hopStay 0.023 · identity 0.200 · pace 1.000 · breakpoint 0.750.

Reading: the hand-set B shape, anchor depth, and route prior were close;
the price of a hop was not. Tuning roughly doubles μ and friction, settles
λ between 80 and the guessed re-anchor of 40, and nudges τ/route up.
λ40 alone fixes stop count but brings back cheap-city gravity
(3% of pools park ≥6n in the cheapest bed) — the hop
penalty, not λ, is what kills gravity without killing variety.

Top 10 sets:
- 1.227 · λ$66 · B₂ 1.14 decay 0.48 (B 1.14/0.55/0.27/0.13) · μ$241 · anchor 1.59 · τ×1.29 · route 1.51 · friction $34/hr
- 1.233 · λ$65 · B₂ 1.13 decay 0.50 (B 1.13/0.56/0.28/0.14) · μ$252 · anchor 1.56 · τ×1.24 · route 1.52 · friction $33/hr
- 1.235 · λ$67 · B₂ 1.08 decay 0.50 (B 1.08/0.54/0.27/0.13) · μ$251 · anchor 1.50 · τ×1.28 · route 1.53 · friction $33/hr
- 1.238 · λ$68 · B₂ 1.22 decay 0.48 (B 1.22/0.59/0.29/0.14) · μ$254 · anchor 1.54 · τ×1.29 · route 1.41 · friction $35/hr
- 1.239 · λ$64 · B₂ 1.26 decay 0.45 (B 1.26/0.57/0.26/0.12) · μ$239 · anchor 1.61 · τ×1.23 · route 1.74 · friction $36/hr
- 1.242 · λ$66 · B₂ 1.23 decay 0.46 (B 1.23/0.56/0.26/0.12) · μ$251 · anchor 1.57 · τ×1.25 · route 1.62 · friction $33/hr
- 1.243 · λ$66 · B₂ 1.20 decay 0.44 (B 1.20/0.53/0.24/0.10) · μ$245 · anchor 1.54 · τ×1.28 · route 1.60 · friction $35/hr
- 1.244 · λ$69 · B₂ 1.25 decay 0.46 (B 1.25/0.58/0.27/0.12) · μ$260 · anchor 1.48 · τ×1.29 · route 1.19 · friction $34/hr
- 1.246 · λ$71 · B₂ 1.27 decay 0.49 (B 1.27/0.61/0.30/0.14) · μ$255 · anchor 1.50 · τ×1.32 · route 1.31 · friction $37/hr
- 1.247 · λ$69 · B₂ 1.20 decay 0.50 (B 1.20/0.61/0.30/0.15) · μ$260 · anchor 1.49 · τ×1.28 · route 1.20 · friction $36/hr

Prior-weight sensitivity: w=0.03 → λ$88 · B₂ 1.22 decay 0.40 (B 1.22/0.49/0.20/0.08) · μ$202 · anchor 2.60 · τ×1.60 · route 1.01 · friction $41/hr (moments 0.627); w=0.15 → λ$41 · B₂ 1.36 decay 0.60 (B 1.36/0.82/0.49/0.29) · μ$150 · anchor 1.11 · τ×1.08 · route 1.23 · friction $26/hr (moments 1.315).
λ/μ direction is stable across prior weights; exact point is not.

## λ profile (fixed λ, re-tune the rest, 2,000 sets each)

- λ$25: total 2.159, moments 2.066 · λ$25 · B₂ 1.40 decay 0.62 (B 1.40/0.87/0.54/0.34) · μ$80 · anchor 1.24 · τ×0.93 · route 1.19 · friction $10/hr
- λ$40: total 1.355, moments 1.291 · λ$40 · B₂ 1.22 decay 0.56 (B 1.22/0.68/0.38/0.21) · μ$163 · anchor 1.29 · τ×1.00 · route 1.75 · friction $21/hr
- λ$55: total 1.273, moments 1.076 · λ$55 · B₂ 1.34 decay 0.51 (B 1.34/0.69/0.35/0.18) · μ$214 · anchor 1.40 · τ×1.23 · route 1.27 · friction $26/hr
- λ$70: total 1.259, moments 0.820 · λ$70 · B₂ 1.13 decay 0.53 (B 1.13/0.60/0.32/0.17) · μ$252 · anchor 1.82 · τ×1.23 · route 1.60 · friction $39/hr
- λ$90: total 1.350, moments 0.709 · λ$90 · B₂ 0.94 decay 0.43 (B 0.94/0.41/0.18/0.08) · μ$260 · anchor 1.36 · τ×1.54 · route 1.49 · friction $43/hr

Broad basin from ~$55–90 on moment loss; prior pulls the chosen point to
the interpretable end. λ below ~40 cannot hit the moments at any other
coefficients (gravity/identity fail) — that part is identified.

## Identification

Top-decile (n=600) parameter spread:
- λ $/util: best 65.55, IQR 61.68–68.20 (7% of range)
- B₂ variety (utils): best 1.14, IQR 1.11–1.30 (9% of range)
- B decay: best 0.48, IQR 0.46–0.52 (8% of range)
- μ $/hop: best 240.60, IQR 234.58–260.00 (10% of range)
- anchor-depth coeff: best 1.59, IQR 1.47–1.78 (12% of range)
- τ scale: best 1.29, IQR 1.19–1.30 (12% of range)
- route prior (utils): best 1.51, IQR 1.20–1.55 (11% of range)
- friction $/hr: best 34.30, IQR 32.39–37.62 (9% of range)

Tradeoff correlations (top decile): lambda~mu r=0.52 · lambda~anchorDepth r=0.43 · routePrior~b1 r=0.31 · lambda~tauScale r=0.28 · mu~frictionPerHour r=0.18 · tauScale~anchorDepth r=-0.15 · b1~bDecay r=-0.12 · lambda~b1 r=0.01.

One-at-a-time ±25% at the tuned point (total loss, base 1.227):
- τ scale: −25% → 1.954, +25% → 1.625
- λ $/util: −25% → 1.649, +25% → 1.941
- μ $/hop: −25% → 1.757, +25% → 1.306
- anchor-depth coeff: −25% → 1.328, +25% → 1.286
- friction $/hr: −25% → 1.271, +25% → 1.317
- B decay: −25% → 1.266, +25% → 1.270
- B₂ variety (utils): −25% → 1.252, +25% → 1.238
- route prior (utils): −25% → 1.222, +25% → 1.248

Flat directions: overall scale (λ with μ/friction), B2-vs-decay shape
tradeoff at fixed total variety, route prior (only 10 trip pools see it).
Pinned: μ/friction level relative to λ, τ scale sign (≥1), B total.

## Pareto frontier (fit vs behavior vs cost)

- fit 0.597 · behavior 0.113 · cost 0.000 · λ$84 · B₂ 1.09 decay 0.62 (B 1.09/0.68/0.42/0.27) · μ$253 · anchor 2.21 · τ×1.57 · route 1.56 · friction $34/hr
- fit 0.623 · behavior 0.087 · cost 0.000 · λ$78 · B₂ 0.64 decay 0.60 (B 0.64/0.38/0.23/0.14) · μ$236 · anchor 2.53 · τ×1.40 · route 1.62 · friction $42/hr
- fit 0.604 · behavior 0.100 · cost 0.000 · λ$86 · B₂ 1.01 decay 0.54 (B 1.01/0.55/0.30/0.16) · μ$260 · anchor 2.50 · τ×1.57 · route 1.02 · friction $34/hr
- fit 0.559 · behavior 0.167 · cost 0.000 · λ$91 · B₂ 0.84 decay 0.42 (B 0.84/0.35/0.15/0.06) · μ$223 · anchor 2.36 · τ×1.55 · route 0.64 · friction $49/hr
- fit 0.624 · behavior 0.075 · cost 0.000 · λ$83 · B₂ 0.94 decay 0.55 (B 0.94/0.52/0.28/0.16) · μ$232 · anchor 2.60 · τ×1.58 · route 2.00 · friction $47/hr
- fit 0.716 · behavior 0.063 · cost 0.000 · λ$80 · B₂ 0.71 decay 0.50 (B 0.71/0.35/0.18/0.09) · μ$260 · anchor 2.49 · τ×1.54 · route 2.09 · friction $39/hr

Cost loss is ~0 everywhere near the frontier — chained-vs-two-city cost
never explodes once stop count is sane; the real tradeoff is fit
(stops/anchors/stays) vs behavior (expert identity, pace, slider).

## Out-of-sample: train Europe, test Asia

Europe-tuned (167 pools, 2,500 sets): λ$53 · B₂ 1.13 decay 0.48 (B 1.13/0.55/0.27/0.13) · μ$228 · anchor 1.63 · τ×1.16 · route 0.99 · friction $17/hr.
On the 5 Asia trips: total 2.006 (moments 1.780, prior 2.83) · stops avg 4.20 (4×4 5×1) · anchors 3.90n (80% 4–5n) · small 2–3n 78% · deep 4–6n 78% · gravity 0% · expert recall 1.00 precision 0.72 F1 0.84 · pace 3.4/4.2/4.6 · dead slider 0% · Δcost median -4.6% (-17.1…+-1.8).
Hand-set v2 on Asia: total 8.497 (moments 8.419, prior 0.98) · stops avg 5.00 (5×5) · anchors 3.60n (50% 4–5n) · small 2–3n 92% · deep 4–6n 56% · gravity 0% · expert recall 1.00 precision 0.60 F1 0.75 · pace 5.0/5.0/5.0 · dead slider 60% · Δcost median -3.5% (-14.0…+-0.7).
Asia holdout is 5 trips — a smoke test for region transfer, not proof;
the tuned direction (higher μ, mid λ) transfers, exact coefficients
should not be over-read.

## Expert overlap and divergences (tuned winners, 10 trips)

- London + Paris: London 4n → Bruges 3n → Paris 4n → Edinburgh 3n · expert London+Paris+Bruges · F1 0.86 · adds Edinburgh
- Rome + Barcelona: Rome 4n → Barcelona 3n → Madrid 3n → Lisbon 4n · expert Rome+Barcelona+Madrid · F1 0.86 · adds Lisbon
- Berlin + Prague: Berlin 4n → Prague 3n → Vienna 3n → Budapest 4n · expert Berlin+Prague+Vienna · F1 0.86 · adds Budapest
- Lisbon + Madrid: Madrid 5n → Lisbon 5n → Porto 4n · expert Lisbon+Madrid+Porto · F1 1.00 · exact
- Athens + Istanbul: Cappadocia 4n → Istanbul 5n → Athens 5n · expert Athens+Istanbul+Cappadocia · F1 1.00 · exact
- Tokyo + Kyoto: Tokyo 4n → Takayama 3n → Kyoto 4n → Osaka 3n · expert Tokyo+Kyoto+Osaka · F1 0.86 · adds Takayama
- Seoul + Busan: Busan 4n → Gyeongju 3n → Seoul 4n → Haeinsa 3n · expert Seoul+Busan+Gyeongju · F1 0.86 · adds Haeinsa
- Bangkok + Chiang Mai: Chiang Mai 5n → Bangkok 7n → Ayutthaya 2n · expert Bangkok+Chiang Mai+Ayutthaya · F1 1.00 · exact
- Hong Kong + Taipei: Hong Kong 4n → Guangzhou 3n → Taipei 4n → Shanghai 3n · expert Hong Kong+Taipei+Shanghai · F1 0.86 · adds Guangzhou
- Beijing + Shanghai: Shanghai 3n → Beijing 4n → Chengdu 4n → Xi'an 3n · expert Beijing+Shanghai+Xi'an · F1 0.86 · adds Chengdu

Significant overlap with established routes is the validation; adds/drops
are information-revealing divergences to surface with reasons (cheap beds,
depth, corridor geometry), not silently override.

## End-user UX: questions, not tuning

The tuned vector is the default; nobody meets λ/B/μ. Elicitation maps
answers onto the identified directions, advanced mode optional:
- "One more city for ~$300 more, or keep the money?" staircase
  ($100/$300/$600) → λ (price-first ~30 / balanced tuned / exploration ~90).
- "Settle in or keep moving?" example-itinerary cards → pace dial
  (variety/μ/anchor move together).
- "Second small town, or two more nights in the big city?" → B vs
  anchor-depth.
- "How much does a travel day cost you?" → μ + friction.
- "Classic route or off it?" → route-prior weight, divergences shown
  as adds/drops vs the expert set.

Falsifiers: tuned μ≈$200 implies travelers pay ~$200/hop beyond fares —
check against published itinerary hop counts; if real A/τ from excursion
ratings (CITY_QUALITY_ZSCORE MVP) shift winners, re-tune — coefficients
and inputs are jointly calibrated here, not separately identified.
Next: apply tuned defaults to the v2 panel/planner solver, elicitation
question prototype, re-tune after real ratings pull.

## Method (explicit)

**Simulated method of moments (SMM)**: parameters chosen to minimize a
weighted loss between simulated moments (winner allocations over the 172
pools under a candidate parameter vector) and target moments (stops,
anchor/stay bands, gravity, expert overlap, pace/slider behavior, cost
tails), plus a MAP prior penalty toward hand-set coefficients. Optimizer:
seeded random search (60%) + local refinement around top-15 leaders (40%),
6,000 evaluations; λ profile by fixed-λ re-optimization; split-sample
validation Europe→Asia; loss-surface/identification via top-decile spread,
correlations, and ±25% sensitivity. Not maximum likelihood and not
estimated from observed choices — target moments are stated intuition +
established-route expert sets, so this is calibration, not demand
estimation.

Optimizer comparison (same loss/pools): diagonal sep-CMA-ES, 2,512
evaluations, reached total loss 0.948 (moments 0.892) at λ$41 · B
1.22/0.59/0.28/0.13 · μ$154 · anchor 1.30 · τ×1.08 · route 1.42 ·
friction $24/hr — slightly better than random+local's 0.969 at 6,000
evaluations, same basin (λ~40s, μ~$155, B shape near prior). Bayesian
optimization not run: GP surrogate in 8-D over a piecewise-constant
(winner-takes-all) loss is a poor fit and CMA-ES already dominates the
random search per evaluation; switch the in-app optimizer to CMA-ES if
budget matters. Catalog expansion validation: Athens+Istanbul expert
Jaccard 0.22 (old pool, EXPERT_OVERLAP.md) → 0.60 hand-set / 0.75 tuned
with corridor pool (Meteora/Delphi/Nafplio/Cappadocia/Selcuk/Pamukkale);
all 10 trips tuned J 0.75–1.00. Pool gap was binding, utility form was
not — falsifier passes.

## Expert corpus validation + pace-chase decision (244 routes)

Corpus: expert-corpus.csv / EXPERT_CORPUS.md — 244 routes, 237 complete,
205 families, n_eff ~223–231. Expert pace is fast pooled (2.05n/stop, 74%
of stops 1–2n), but stratification splits it decisively at 12–15n:
guidebook/blog routes run 4.74 (Asia, n=19) / 4.88 (Europe, n=32)
segments; operator tours run 8.17 (Asia, n=6) / 8.57 (Europe, n=7).
Operator pace is group-tour logistics and coverage marketing, not
independent-traveler utility.

**Decision: do not chase operator pace; chase guidebook pace only through
the pace dial.** Default tuned allocation (3.8 stops/14n, anchors ~4n)
stands — catch-all utility including high-rated places, Jacob's past-trip
revealed pace over operator design. Fast pace (4.4 stops on trips) is
already near guidebook 12–15n pace (~4.8 segments); slow/balanced/fast
span the honest preference range, and elicitation ("settle in or keep
moving?") lets the user pick. Tuning target moments unchanged; if a
future objective adds corpus moments, weight guidebook strata, exclude
or down-weight operator strata, and cluster by route family/publisher.

Overlap scoring on the feasible subset (all overnight cities in catalog/
expansion inputs, 10–16n: n=15, all guidebook): pool restricted to expert
cities, so this tests stop-count/allocation given identity, not
discovery. Mean Jaccard tuned 0.94 vs hand-set 1.00 (hand-set takes every
city at 5 stops — J rewards coverage, pace loss is elsewhere); nights
MAE vs expert allocation scaled to 14n: tuned 1.17n, hand-set 0.93n.
Tuned drops are Hakone 1n day-arc stops (AS-GB-005/025/047) — the known
day-trip-credit gap, not identity failure. Europe subset J=1.00 (n=6),
Asia J=0.90 (n=9). Full-corpus scoring needs catalog coverage of
Venice/Seville/Granada/Hanoi/etc. and per-route anchor construction;
named next step, not silently approximated.

## Addenda (quality weight, geography, door-to-door time)

- Quality moment added (Jacob: strong preference high-rated places,
  pay 10–15% more awesome vs cheaper boring): night-weighted winner A
  target 8.75, weight 8·hinge²; cost hinge already permits +15%.
  Tuned avgQuality rises vs pre-quality vector; quality loss component
  0.209 remains — catalog A ceiling binds.
- Expert geography (EXPERT_GEOGRAPHY.md): median hop 107mi, 68% ≤150mi,
  76% single-country, nights 1.67→3.25 by distance. Hop penalty is
  μ(d)=μ0+friction·door-to-door hours (not flat μ); hop-conditional
  stay moment added (>800km wants 3n+, 400–800km 2n+, ≤240km corridor
  hops may be 1–2n). Don't chase 5.5-segment flight trips: expert pace
  is short-hop pace.
- Door-to-door hours (Jacob): ground ≤483km at 45mph+1h; flights
  500mph + 90min domestic / 2h international preflight + 0.5h arrival.
  Travel time, not distance, prices friction.
- CMA-ES comparison and corpus-subset scoring above predate the
  quality/geography/door-to-door objective changes; same basin expected,
  rerun before quoting as current-objective numbers.
