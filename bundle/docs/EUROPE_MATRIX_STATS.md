# Europe matrix — descriptive statistics

Dec 14, 2026 23:51 EST. Companion data: `europe-matrix.csv` (one row per
pair, 66 rows). Method: all unordered anchor pairs from the
12-city catalog roster (Lisbon, Barcelona, Paris, Amsterdam, Prague, Rome, London, Madrid, Berlin, Athens, Istanbul, Marrakech; Istanbul/Marrakech edge
cases), 14 nights, departing Tue Jun 8, 2027, 2 travelers, anchors
≥4n/≥3n, extensions min 2n, ≤3 extension cities from nearest-4 catalog
candidates within 1,600 km, exact DP, directional dated hop arcs,
exponential-satiation utility (excursion-count capacity), λ=$80/util.
**All dollars quarantined model** (fare-band long-haul ×1.35 June-peak ×
weekday guess factors, catalog hotels/ground, excursions excluded); no
checked/live/store prices in this lane. Design target Europe-30/435
pairs (europe-matrix-design.md) — roster gap named there.

## Cost delta, chained winner vs best two-city

| Metric | Δ $ | Δ % |
|---|---|---|
| n | 66 | 66 |
| mean | 162.92 | 3.04 |
| median | 194 | 3.1 |
| sd | 344.82 | 5.71 |
| p5 | -414.75 | -6.52 |
| p95 | 712.25 | 12.6 |
| min | -704 | -8.8 |
| max | 825 | 15.4 |
| IQR | -27.5 to 370.5 | -0.4 to 6.75 |

Chained cheaper in 32% of pairs. No cost explosion:
max +15.4% (Lisbon+Athens), min -8.8%.
Vs best single-city (14n one anchor): median Δ $690,
p90 $1197, max $1572, min $-336.

## Utility / value gain (chained vs two-city, λ80)

Δvalue median $756, IQR $548–$974.
Chain wins at λ80 in 100% of pairs; first extension wins
already at λ40 in 79% (median breakpoint $40)
— dead-slider calibration failure, Europe-wide.

## Stay-length histogram (winner stops, 262 stops)

| Nights | Count |
|---|---|
| 2 | 48 |
| 3 | 84 |
| 4 | 93 |
| 5 | 23 |
| 6 | 11 |
| 7 | 2 |
| 9 | 1 |

## Anchor-length distribution (132 anchor stays)

| Nights | Count |
|---|---|
| 3 | 45 |
| 4 | 67 |
| 5 | 11 |
| 6 | 7 |
| 7 | 1 |
| 9 | 1 |

Anchor floor-pinned in 97% of pairs.

## Stop-count distribution

| Stops | Baseline | Recalibrated |
|---|---|---|
| 3 | 13 | 19 |
| 4 | 42 | 47 |
| 5 | 11 | 0 |

## Correlations (Pearson r, n=66)

| Pair | r |
|---|---|
| Δcost % vs anchor hotel-price gap | 0.26 |
| Δcost $ vs anchor hotel-price gap | 0.276 |
| Δcost % vs anchor distance km | 0.155 |
| Δcost % vs stop count | 0.196 |
| Δvalue $ vs stop count | 0.516 |
| Δvalue $ vs hotel-price gap | -0.262 |

Reading: hotel-gap sign tells the gravity story — expensive anchors chain
cheaper (escape to cheap beds), cheap anchors chain pricier (buy expensive
beds). Correlation is descriptive over model outputs, not causal evidence
about live prices.

## Before/after recalibration

Variant: anchor floors 4/4, diminishing variety B (1.2/0.8/0.45/0.2 for
stops 2–5), hop penalty μ $40→$100, beach-renormalized Aᵢ; day-trip arc
rule implemented, never fires (no catalog pair ≤150 km).
Avg stops 4 → 3.7; fewer stops in
32% of pairs; 5-stop winners eliminated
(11 → 0). Direction
right, magnitude modest — hotel deltas dominate while Aᵢ is crushed
inland (Paris/Prague A=3.2 catalog-text).

## Best / worst pairs (Δvalue)

Best: Paris+London +$1816 (London 3n → Paris 4n → Barcelona 2n → Prague 3n → Berlin 2n); Amsterdam+London +$1436 (London 3n → Amsterdam 4n → Barcelona 2n → Prague 3n → Berlin 2n); Paris+Amsterdam +$1327 (Barcelona 2n → Paris 4n → Amsterdam 3n → Prague 3n → Berlin 2n); Rome+London +$1278 (London 3n → Prague 4n → Rome 4n → Barcelona 3n); Rome+Madrid +$1268 (Rome 4n → Barcelona 2n → Madrid 3n → Lisbon 3n → Marrakech 2n).
Worst: Prague+Berlin +$89 (Amsterdam 2n → Prague 9n → Berlin 3n); Athens+Istanbul +$253 (Prague 4n → Istanbul 4n → Athens 6n); Amsterdam+Prague +$259 (Amsterdam 4n → Prague 7n → Berlin 3n); Lisbon+Marrakech +$264 (Barcelona 2n → Madrid 2n → Lisbon 5n → Marrakech 5n); Lisbon+Amsterdam +$297 (Berlin 2n → Amsterdam 3n → Madrid 3n → Lisbon 6n)
— cheap-anchor pairs where two-city already parks nights in the cheap bed.
Cheap-city gravity (longest stay = cheapest bed ≥6n) in 20%:
Prague+Berlin: Amsterdam 2n → Prague 9n → Berlin 3n; Amsterdam+Prague: Amsterdam 4n → Prague 7n → Berlin 3n; Amsterdam+Berlin: Amsterdam 4n → Prague 7n → Berlin 3n; Lisbon+Paris: Paris 3n → Lisbon 6n → Marrakech 5n; Lisbon+Amsterdam: Berlin 2n → Amsterdam 3n → Madrid 3n → Lisbon 6n.
