# Stay-length cap by city depth

Jacob, Dec 14, 2026 23:56 EST: small cities 2–3n intuitive; large cities
maybe 7–10n. Question: where is the cap, and is 7–10 in a deep city
*optimal* or just enjoyable? Companions: UTILITY_FUNCTION.md,
CITY_QUALITY_ZSCORE.md, utility-tests/EUROPE_MATRIX_STATS.md.

## Verdict up front

Jacob's small-city intuition is right; the large-city number is right as
*enjoyable / basecamp* length and mostly wrong as *optimal allocation
inside a 14-night multi-city trip* at λ=$80.

- Small/shallow city (τ≈2.5): optimal **2–3n**. 4th night marginal net
  ≈ $59, below any plausible alternative night.
- Mid city (τ≈4): optimal **3–5n** (4n at λ80 in a 14n trip).
- Deep expensive city (Tokyo/NYC/London/Paris, τ≈6, hotel ~$220):
  optimal **4–5n in 14n**, 6n in 21n, 8n in 28n at λ80 (simulation §3).
  Nights 7–10 are still positive-value (marginal net +$60/+$17/−$20/−$50
  before opportunity cost) — enjoyable, not optimal, because the same
  nights buy first nights elsewhere worth $250–450 net each.
- 7–10n becomes optimal when at least one holds: trip ≥21–28n, λ≈160
  (exploration-first), deep city is cheap (Hong Kong-style hotel ~$150–180
  → 5–6n at 14n, 7–8n at 21n), alternatives are weak/expensive to reach,
  or the stay is a *basecamp* (day trips counted in the city's nights —
  much of the published 7–10n Tokyo advice is this).
- τ needed for the 8th night to beat a typical alternative night
  (shadow price ν≈$150) at λ80, hotel $220, A=9.5: **τ ≥ 9.7**; for the
  10th: **τ ≥ 12.5**. That is far above the τ≈6 excursion-tail mapping in
  CITY_QUALITY_ZSCORE §3.3 (N_eff 40+ → τ≈6+). Either deep-city τ is
  really ~10+ (testable, §5) or 7–10n is a preference, not an optimum,
  under current parameters. Do not inflate τ to match intuition without
  the itinerary-nights validation.

## 1. What published lengths actually say

### 1.1 Length-of-stay statistics (revealed, biased down)
- EU hotel stay: **2.43n** average 2025 (Eurostat via Travel Statistics
  Bureau); Cyprus 4.73, Malta 4.40 at top, Sweden/Norway 1.66. All guests
  incl. business/domestic — a floor, not a leisure optimum.
  https://travelstatisticsbureau.com/research/average-hotel-occupancy-rate/
- Short-term-rental stays, 248 European cities (Eurostat 2025): median
  city **3.3n**; beach/resort cities top (Torrevieja/Fuengirola 7.5,
  Marbella 6.9, Funchal 6.6), small inland cities ~1.8–1.9. Long stays
  are resort/basecamp stays, not deep-city sightseeing.
  https://superhostia.com/blog/airbnb-rankings/longest-short-term-rental-stays-europe/
- Budapest average stay **2.4n** 2025 (KSH), international 2.4.
  https://www.budapestadventures.com/budapest-tourism-statistics
- Whole-trip length (not per city): Japan leisure visitors 2025 averaged
  US 10.7n, UK 12.8, Germany 15.2, France 16.5, Korea 3.4 (Japan Tourism
  Agency) — long-haul visitors take long trips and split them across
  cities; per-city stays are a fraction of these.
  https://blog.benstay.jp/en/posts/japan-visitor-length-of-stay-trends-operator-guide/

Reading: revealed per-city stays cluster 2–3.5n even in major cities.
That mixes business, repeat visits, and short trips, so it understates
first-visit leisure optimum — but nothing in revealed data supports
7–10n as the *typical* deep-city allocation.

### 1.2 Operator / guide recommendations (stated, biased up)
Tokyo is the cleanest test case because Jacob named it:
- DMC/trade: **3–4n sweet spot** first-time, repeat visitors 5n; base in
  one district and day-trip (Explera). https://www.explera.jp/destinations/region/kanto/
- Guide consensus: 3 days highlights, **5 days sweet spot** first-timers,
  7 days "live in the city" + two day trips; 10+ split Tokyo/Kyoto-Osaka
  (JDM Tokyo). https://www.jdmtokyo.com/blog/how-many-days-in-tokyo/
- 3 highlights / **5–6 proper** / 8–9 with Fuji+Kamakura day trips
  (Troose). http://troosetours.com/blog/how-many-days-to-explore-tokyo
- 3–5 full days, preferred 4; 7 for slow/specialist (NipponWay). Note
  nights ≠ full days: 4 hotel nights ≈ 3 full sightseeing days.
  https://nippon-me.com/tokyo/information/how-many-days-in-tokyo
- Luxury operator: 7–10n "ideal" — selling nights; treat as ceiling
  marketing, not evidence. https://worldkeytravelers.com/destinations/tokyo

Pattern across sources: **deep-city first-visit optimum ≈ 4–6n**
(3–5 full days + arrival/departure), 7–10n only as basecamp-with-day-trips,
slow travel, repeat/specialist, or single-destination trip. Small-city
2–3n needs no such caveats — guides and LOS data agree.

### 1.3 Satiation evidence
Form is evidence, magnitude is calibration (UTILITY_FUNCTION §1.2):
attribute satiation (Chintagunta/Nicolau), Kyoto POI diminishing reward
+ fatigue (gamma-CDF discount, 37 areas),
https://pmc.ncbi.nlm.nih.gov/articles/PMC9146821/ ; MDCEV tourist time-use
with diminishing marginal utility by activity (satiation high for
shopping, low for sport/hot springs — category matters, echoing
diversity-weighted tail depth). https://www.jstage.jst.go.jp/article/eastpro/2011/0/2011_0_154/_pdf
No study estimates a per-city τ in nights. Anyone quoting one is guessing;
§5 is how we stop guessing.

## 2. Marginal-night model

Exponential satiation, normalized as in trips-3-4:
f(n) = (1−e^(−n/τ))/(1−e^(−1/τ)), so first night = A utils and the
marginal utility of night n is exactly **A·e^(−(n−1)/τ)**.
Net marginal dollars at λ: `λ·A·e^(−(n−1)/τ) − hotel`.

Marginal net $ by night, λ=$80 (modeled hotels):

| City type | A | τ | hotel | n2 | n3 | n4 | n5 | n6 | n7 | n8 | n10 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Small | 7.0 | 2.5 | $110 | 265 | 142 | 59 | 3 | −34 | −59 | −76 | −95 |
| Mid | 8.5 | 4.0 | $160 | 370 | 252 | 161 | 90 | 35 | −8 | −42 | −88 |
| Deep expensive | 9.5 | 6.0 | $220 | 423 | 325 | 241 | 170 | 110 | 60 | 17 | −50 |
| Deep cheaper (HK-like) | 9.5 | 7.0 | $180 | 479 | 391 | 315 | 249 | 192 | 143 | 100 | 30 |
| Mega τ=10 | 9.5 | 10 | $220 | 468 | 402 | 343 | 289 | 241 | 197 | 157 | 89 |

Crossover logic: in a fixed-length trip a night is optimal in city i
while its net marginal ≥ ν, the shadow price of a night elsewhere.
First nights in a new mid city net ~$370–520 (before hop/friction
~$140 and +B·λ=$96 variety), 3rd nights ~$250. So ν≈$100–200 in a
14n trip with decent alternatives; ν falls as trip length grows and
alternatives satiate.

τ required for night n to beat ν (A=9.5):

| Case | n=7 | n=8 | n=10 |
|---|---|---|---|
| λ80, hotel $220, ν=$150 (typical 14n) | 8.3 | 9.7 | 12.5 |
| λ80, hotel $150, ν=$100 (cheap deep city) | 5.4 | 6.3 | 8.1 |
| λ160, hotel $220, ν=$150 | 4.2 | 5.0 | 6.4 |
| λ80, hotel $220, ν=$50 (weak alternatives / long trip) | 5.8 | 6.8 | 8.7 |

## 3. Allocation simulation (opportunity cost explicit)

Exact allocation over a candidate pool (1 deep τ6/$220, 4 mid, 3 small;
min 2n/stop, ≤4 stops, hop+friction $140, B=1.2), λ sweep, trip length:

| Trip | λ40 deep n | λ80 deep n (allocation) | λ160 deep n |
|---|---|---|---|
| 14n | 4 | **4** (4/4/3/3) | 5 |
| 21n | 6 | **6** (6/5/5/5) | 7 |
| 28n | 7 | **8** (8/7/6/7) | 9 |

Sensitivities at 14n/λ80: τ 4→deep 3n, τ6→4n, τ8→5n, τ10→5n,
τ14→7n, τ20→8n. Hotel $120→5n, $180→5n, $220→4n, $300→dropped
(cheap-city gravity in reverse). Stop cap is decisive: ≤2 stops →
deep 8n; ≤3 → 6n; ≤4 → 4n; ≤5 → 3n. **7–10n deep-city stays in a
14n trip are what you get when you forbid extensions** — i.e. they
encode a slow-travel preference, not a utility optimum under current
parameters. That preference is legitimate; it should enter as a
user-facing pace/stop-cap control, not by inflating τ.

Consistency with Europe matrix (66 pairs, λ80): winner stops mode 4n,
77% of stops 2–4n, anchors 3–4n in 85%, tail 6–9n only via cheap-city
gravity (Prague 9n), anchors floor-pinned 97%. The matrix's deep
anchors (London/Paris) did not hold 7n+ even before recalibration.

## 4. Answer by city depth (λ80 default)

| Depth | τ | 14n trip | 21n | 28n | Notes |
|---|---|---|---|---|---|
| Small/one-icon | ~2.5 | 2–3n | 3n | 3–4n | day-trip arc if ≤~2h from anchor |
| Mid | ~4 | 3–5n | 4–5n | 5–7n | matrix mode lives here |
| Deep expensive | ~6 | 4–5n | 6n | 7–8n | 7–10n = basecamp/slow/repeat |
| Deep cheaper | ~7 | 5–6n | 7–8n | 8–10n | HK-style; hotel price is the lever |
| Mega (if τ≈10 real) | ~10 | 5n | 9n | 11n | τ10 still doesn't give 7n at 14n/λ80 |

Trip-length rule of thumb: optimal deep-city nights ≈ trip/3.5 at
λ80 with ≤4 stops (14→4, 21→6, 28→8). Jacob's 7–10 lands at
21–28n trips, λ160, or basecamp accounting — all real cases, none
of them the 14n default.

## 5. How to settle τ empirically (falsifiers)

1. Fit τᵢ to published itinerary nights (ML_UTILITY_PLAN Method 1):
   if Tokyo/NYC/HK/London/Paris allocations in 14n itineraries center
   4–6n, τ≈6 stands and 7–10 is pace preference. If they center 7n+,
   τ≈10 and CITY_QUALITY mapping (β in τ=τ_min+β·log(1+N_eff)) must
   roughly double for the deep tail.
2. Separate basecamp nights (day trips out) from city-proper nights in
   the corpus; conflating them inflates τ.
3. Choice logging: when shown 4n-deep+extension vs 7n-deep at equal
   cost, take-up rate prices the pace preference directly.
4. Kill criterion unchanged: τ from N_eff must beat log(population)
   at predicting itinerary nights, else drop it.

Evidence vs guess: LOS/guide lengths and satiation form — evidence
(sources above, biases noted). A/τ/hotel inputs, ν range, simulation
pool — modeled calibration, same status as UTILITY_FUNCTION guesses.
