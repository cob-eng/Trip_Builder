# Expert Corpus Geography — Are 2-Night Stops Short Hops?

Date: December 15, 2026. Corpus: `expert-corpus.csv`, 244 routes
(Europe 119, Asia 125; operators 108, guidebook/blog 136).
Jacob's hypothesis: expert 2-night stops are mostly short moves —
same country, roughly 100–150 mile radius — so expert pace is not
comparable to long-jump multi-city trips.

**Verdict: hypothesis largely confirmed.** Median expert hop is
107 miles; 68% of hops are ≤150 mi, 89% ≤300 mi, only 3.9% >500 mi.
Three-quarters of routes are single-country. Nights at destination
rise monotonically with inbound hop distance. Expert pace is
conditional on geography: short hops → 1–2 nights; long jumps →
3+ nights. A flat per-hop penalty μ misprices both ends.

## Method

- 1,218 overnight stops; coordinates for 1,210 (99.3%): 896 via
  GeoNames city table disambiguated by route country list
  (largest-population candidate in-country), 314 hand-added
  approximate coordinates for islands/regions/small towns
  (Santorini, Hakone, Cinque Terre, Meteora, etc.). Unmatched:
  8 stops ("Overnight train", "Coastal ship") — hops touching them
  dropped. 958 usable hops between distinct consecutive stops.
- Distances are great-circle (haversine), not road/rail distance;
  ground routings run ~1.2–1.4× longer. Treat miles as
  straight-line lower bounds.
- Travel-time proxy: <300 mi ground at 45 mph + 1h overhead;
  ≥300 mi flight at 500 mph + 3h door-to-door overhead. Median
  expert hop ≈ 3.4 hours door-to-door under this proxy.
- Caveats: region stops (Provence, Swiss Alps) carry centroid
  error up to ~50 mi; GeoNames largest-population disambiguation
  can misplace same-name towns (country constraint limits this);
  corpus is a convenience sample skewed to operator pace
  (see EXPERT_CORPUS.md). Hop-level n=958 but hops cluster within
  routes — effective n is closer to route count for inference.

## Hop distance distribution

| Slice | hops | mean | median | p25 | p75 | p90 | ≤150mi | ≤300mi | >500mi |
|---|---|---|---|---|---|---|---|---|---|
| All | 958 | 150mi | 107mi | 59 | 175 | 309 | 68.4% | 89.4% | 3.9% |
| Europe | 485 | 133 | 116 | 73 | 167 | 240 | 68.7% | 94.4% | 1.0% |
| Asia | 473 | 168 | 90 | 47 | 190 | 377 | 68.1% | 84.1% | 6.8% |
| Operator | 461 | 129 | 100 | 57 | 164 | 245 | 71.4% | 92.6% | 2.0% |
| Guidebook/blog | 497 | 170 | 116 | 61 | 188 | 368 | 65.6% | 86.3% | 5.6% |
| Europe operator | 230 | 136 | 123 | 74 | 173 | 245 | 64.8% | 94.3% | 0.9% |
| Europe guidebook/blog | 255 | 131 | 116 | 69 | 159 | 230 | 72.2% | 94.5% | 1.2% |
| Asia operator | 231 | 122 | 80 | 46 | 143 | 296 | 77.9% | 90.9% | 3.0% |
| Asia guidebook/blog | 242 | 211 | 119 | 48 | 256 | 519 | 58.7% | 77.7% | 10.3% |

Asia is bimodal: denser short hops than Europe (median 90 vs
116 mi) plus a long tail of flight jumps (p90 377 mi, 6.8% >500).
The long tail lives almost entirely in Asia guidebook/blog routes
(mean 211 mi, 10.3% >500 mi) — multi-country backpacker arcs.
Europe expert travel is a ground corridor: 94% of hops ≤300 mi,
1% >500 mi. Longest hops in corpus are nearly all Asia blog
routes (Hakone→Ubud 3,399 mi, Taipei→Penang 1,952 mi), each
landing on a 3+ night stay.

## Countries per route

| Slice | mean countries | median | single-country | ≥3 countries |
|---|---|---|---|---|
| All | 1.57 | 1 | 75.8% | 15.2% |
| Europe | 1.95 | 1 | 63.9% | 26.1% |
| Asia | 1.21 | 1 | 87.2% | 4.8% |
| Operator | 1.78 | 1 | 70.4% | 17.6% |
| Guidebook/blog | 1.40 | 1 | 80.1% | 13.2% |

Hops on single-country routes: median 87 mi, 76.8% ≤150 mi.
Hops on multi-country routes: median 157 mi, 46.2% ≤150 mi —
still mostly short; borders in Europe are close together.
Jacob's "same country or 100–150 mile radius" describes the
modal expert move well: ~3/4 of routes never leave one country,
and ~3/4 of 1–2 night destinations are reached by a ≤150 mi hop
(74.2% of 701 such hops).

## Nights at destination vs inbound hop distance

| Inbound hop | n | mean nights | median | 1n | 2n | ≥3n |
|---|---|---|---|---|---|---|
| 0–75 mi | 332 | 1.67 | 2 | 38% | 46% | 11% |
| 75–150 mi | 303 | 1.82 | 2 | 37% | 42% | 18% |
| 150–300 mi | 196 | 2.14 | 2 | 25% | 43% | 29% |
| 300–500 mi | 64 | 2.42 | 2 | 19% | 34% | 47% |
| 500–1,000 mi | 32 | 2.69 | 3 | 12% | 28% | 59% |
| >1,000 mi | 4 | 3.25 | 3 | 0% | 0% | 100% |

(Shares exclude 0-night transit stops, ~3% of hops.)

- Correlation hop distance ↔ nights at destination: r=0.26 raw,
  r=0.30 on log distance. OLS: nights ≈ 0.40 + 0.33·ln(miles+1)
  — implied 1.7n after a 50 mi hop, 2.0n after 150 mi, 2.4n
  after 500 mi.
- Reverse view: 1-night destinations are reached by median 90 mi
  hops (78.5% ≤150 mi); 2-night by median 98 mi (70.9% ≤150);
  3-night by median 157 mi; ≥4-night by median 190 mi
  (only 38.1% ≤150 mi, 11.1% >500 mi).
- Route level: correlation between route mean hop distance and
  nights/stop r=0.38 (n=241 routes). Median route covers
  429 straight-line miles total; mean 590.

Mechanism is partly amortization (fixed travel cost spread over
nights) and partly selection (far places are bigger anchors).
Either way, expert nights/stop is not a constant — it is a
function of hop length. Comparing algorithm 4–5n anchors reached
by 500+ mi flights against expert 2n stops reached by 90 mi
train rides is apples-to-oranges; the +0.94n algorithm bias from
the 10-trip run partly reflects longer algorithm hops, not just
slower taste.

## Trip-length strata

| Trip length | routes | stops (mean) | nights/stop | countries | hop median | ≤150mi | >500mi |
|---|---|---|---|---|---|---|---|
| 1–7n | 75 | 4.0 | 1.74 | 1.24 | 77mi | 83.2% | 0.4% |
| 8–11n | 90 | 4.8 | 2.15 | 1.37 | 97mi | 71.6% | 2.4% |
| 12–15n | 65 | 5.7 | 2.62 | 1.94 | 138mi | 57.7% | 5.8% |
| 16+n | 11 | 9.3 | 2.32 | 3.27 | 145mi | 50.6% | 12.4% |

Longer trips do reach farther (median hop 77→145 mi) and add
countries, but even at 12–15 nights — our 14-night comparison
stratum — the median expert hop is 138 mi and 85% are ≤300 mi.
Experts spend extra nights on more stops within a corridor,
not on longer jumps. Operator vs guidebook/blog pace gap is
real but modest in geography: operators average 1.71 nights/stop
over median 100 mi hops; guidebook/blog 2.52 nights/stop over
median 116 mi hops (route-mean basis; operator trips are also
shorter, 8.7n vs 10.9n mean).

## Implications for the utility function

1. **Hop penalty should scale with distance/time, not flat μ.**
   Current form charges μ≈$100 per hop regardless. Expert data
   says a 60 mi hop and a 600 mi hop are different goods: the
   first is a morning train absorbed into a 1–2n stop, the
   second is a flight day amortized over 3+ nights. Replace
   flat μ with μ(d) = μ₀ + friction·hours(d), where hours(d)
   is door-to-door time (ground vs flight regime switch near
   300 mi). The existing $20/hr friction term does part of this
   if hop arcs carry honest door-to-door hours; the flat μ
   should shrink toward a pure fixed cost of moving
   (packing/checkout/orientation), with distance carried by
   the time term. Tuning μ flat against expert pace will
   over-penalize corridor hops and under-penalize flight jumps.
2. **Pace is conditional, so expert-overlap scoring must be too.**
   Score nights error conditional on hop band, or compare
   algorithm vs expert within matched hop-length strata.
   Unconditional nights MAE punishes the algorithm for taking
   longer hops experts rarely take. Target moments for tuning
   should be stated as e.g. "2n after ≤150 mi, 3n+ after
   ≥300 mi" rather than a single nights/stop number.
3. **Corridor structure is the expert prior.** 89% of expert
   hops ≤300 mi is quantitative support for the corridor
   constraint and the <2h-flight/≤3h-ground extension rule:
   extensions beyond ~300 mi straight-line are expert-rare
   (10.6%) and almost always flight arcs to anchor-class
   cities with 3+ nights. Extension candidate generation
   should be dense inside 150 mi, sparse 150–300, and
   anchor-only beyond 300.
4. **Day-trip arc boundary sits near 75 mi.** Destinations
   reached by ≤75 mi hops are 38% 1-night and only 11% ≥3n —
   the overnight/day-trip margin. Places within ~75 mi of an
   anchor (Bruges from Brussels, Nara from Kyoto, Suzhou from
   Shanghai) should default to day-trip arcs unless quality
   (A/τ) is anchor-class.
5. **Don't chase expert stop counts on flight-based trips.**
   Expert 5.5 segments/14n is built on 138 mi median hops.
   A US-origin open-jaw trip with flight hops between anchors
   has a different cost structure; optimal stops there should
   be fewer and nights longer at the same λ. Pace dial, not
   coefficient error.

## Falsifiers / next checks

- If road/rail distance (1.2–1.4× straight-line) were used,
  median hop becomes ~130–150 mi — conclusion unchanged,
  thresholds shift up proportionally.
- Selection vs amortization: regress nights on hop distance
  controlling for destination size/quality (A, τ) once catalog
  inputs cover corpus cities; if slope collapses, distance is
  proxying anchor size and μ(d) scaling should be weaker.
- Operator itineraries may understate independent-travel hop
  lengths (bus-tour logistics favor short legs); guidebook/blog
  slice (median 116 mi) is the cleaner independent prior, and
  it tells the same story.
