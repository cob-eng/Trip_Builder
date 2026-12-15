# Utility v2 simulation — Europe + Asia (Dec 15, 2026)

Companions: UTILITY_SHAPE.md, CITY_QUALITY_ZSCORE.md, STAY_CAP.md,
asia-1.md, asia-2.md, EUROPE_MATRIX_STATS.md. Data: utility-v2.csv
(10 trips + 66 pairs), europe-matrix.csv (v2 columns appended).
**All dollars quarantined model (2 travelers, Jun 8 2027 departure,
fare-band/test-only long-haul, catalog/test-only hotels); A/tau/raw-star
inputs are hand-set calibration priors anchored in intuition and the
asia-1/asia-2 design mapping, not estimated from platform ratings.**
Same DP pool scored v1-exp vs v2, so differences are pure function change.

V2: Value = λ[Σ A_i(1−e^(−n/τ_i))/(1−e^(−1/τ_i)) + Σ B_k + route prior
(1.2 if an established-route set is present) + anchor depth
(0.9·log2(n/3) per anchor beyond 3n)] − cost − $20/hr − μ·hops.
B_k = 1.2/0.8/0.45/0.2 diminishing; μ = $100 balanced (pace dial:
slow variety×0.45/μ$140/anchor×1.7, fast ×1.5/μ$60/×0.6); day-trip arcs:
extension within 150 km of an anchor may take 1n.

## Ten trips: v1 vs v2 winners

| Trip | V1 exp λ80 | V2 λ40 | V2 λ80 | V2 λ160 | Chained vs two-city (v2 λ80) |
|---|---|---|---|---|---|
| London + Paris | London 4n → Paris 3n → Barcelona 2n → Prague 3n → Berlin 2n $7343 | London 4n → Paris 3n → Prague 4n → Berlin 3n $7032 | London 4n → Paris 3n → Amsterdam 2n → Prague 3n → Berlin 2n $7340 | London 4n → Paris 3n → Amsterdam 2n → Prague 2n → Berlin 3n | -9.6% |
| Rome + Barcelona | Rome 4n → Barcelona 3n → Madrid 2n → Lisbon 5n $6448 | Madrid 2n → Barcelona 3n → Rome 4n → Athens 5n $6395 | Madrid 2n → Lisbon 2n → Barcelona 3n → Rome 4n → Athens 3n $6614 | London 2n → Paris 3n → Rome 4n → Barcelona 3n → Madrid 2n | -2.5% |
| Berlin + Prague | Berlin 4n → Prague 3n → Istanbul 4n → Barcelona 3n $6287 | Berlin 4n → Prague 5n → Istanbul 5n $5945 | Barcelona 2n → Rome 2n → Istanbul 3n → Prague 3n → Berlin 4n $6527 | London 2n → Paris 3n → Amsterdam 2n → Prague 3n → Berlin 4n | 15.3% |
| Lisbon + Madrid | Barcelona 2n → Madrid 3n → Lisbon 4n → Marrakech 5n $6081 | Barcelona 2n → Madrid 4n → Lisbon 5n → Marrakech 3n $6049 | Rome 2n → Barcelona 3n → Madrid 3n → Lisbon 4n → Marrakech 2n $6466 | Paris 2n → Lisbon 4n → Madrid 3n → Barcelona 2n → Rome 3n | 14.6% |
| Athens + Istanbul | Prague 4n → Istanbul 4n → Athens 6n $5575 | Prague 4n → Istanbul 4n → Athens 6n $5575 | Rome 3n → Prague 3n → Istanbul 4n → Athens 4n $6047 | Rome 3n → Prague 3n → Istanbul 4n → Athens 4n | 8.2% |
| Tokyo + Kyoto | Tokyo 4n → Nara 2n → Kyoto 4n → Osaka 4n $6305 | Tokyo 4n → Kyoto 4n → Nara 3n → Osaka 3n $6243 | Tokyo 4n → Hiroshima 2n → Osaka 3n → Nara 2n → Kyoto 3n $6330 | Tokyo 4n → Hiroshima 2n → Osaka 3n → Nara 2n → Kyoto 3n | -5.4% |
| Seoul + Busan | Busan 3n → Gyeongju 4n → Seoul 4n → Jeonju 3n $5465 | Jeju 2n → Jeonju 2n → Seoul 4n → Gyeongju 3n → Busan 3n $5656 | Jeju 3n → Jeonju 2n → Seoul 4n → Gyeongju 2n → Busan 3n $5719 | Jeju 3n → Jeonju 2n → Seoul 4n → Gyeongju 2n → Busan 3n | -13.1% |
| Bangkok + Chiang Mai | Chiang Mai 3n → Chiang Rai 4n → Bangkok 5n → Ayutthaya 2n $5068 | Chiang Mai 4n → Chiang Rai 3n → Bangkok 5n → Ayutthaya 2n $5079 | Krabi 2n → Bangkok 5n → Ayutthaya 2n → Chiang Mai 3n → Chiang Rai 2n $5285 | Krabi 2n → Singapore 3n → Bangkok 4n → Chiang Mai 3n → Chiang Rai 2n | -0.7% |
| Hong Kong + Taipei | Hong Kong 4n → Tainan 4n → Taipei 3n → Shanghai 3n $6057 | Hong Kong 4n → Guangzhou 3n → Tainan 4n → Taipei 3n $5907 | Hong Kong 4n → Guangzhou 2n → Tainan 2n → Taipei 3n → Shanghai 3n $6177 | Hong Kong 4n → Guangzhou 2n → Tainan 2n → Taipei 3n → Shanghai 3n | -3.5% |
| Beijing + Shanghai | Hong Kong 3n → Xi'an 4n → Beijing 4n → Shanghai 3n $6059 | Shanghai 3n → Beijing 4n → Chengdu 4n → Xi'an 3n $5677 | Shanghai 3n → Beijing 4n → Xi'an 2n → Chengdu 3n → Chongqing 2n $5736 | Hong Kong 2n → Chengdu 3n → Xi'an 2n → Beijing 4n → Shanghai 3n | -1.2% |

## Europe matrix v1 vs v2 (66 pairs, λ80 balanced)

| Metric | V1 exp | V2 |
|---|---|---|
| Avg stops | 4 | 4.9 |
| Anchor nights avg | 3.9 | 3.5 |
| Anchor floor-pinned | 97% | 100% |
| Cheap-city gravity (≥6n cheapest bed) | 20% | 0% |
| Breakpoint at λ40 | 79% | 100% |
| Chained-vs-two-city Δcost median | $194 | $295 |
| Δcost % min / median / max | -8.8 / 3 / +15.4 | -10.4 / 4.5 / +21.0 |

V2 stop-night histogram: 2n×122 · 3n×132 · 4n×71.
V2 anchor-night histogram: 3n×61 · 4n×71.
V1 stop-night histogram: 2n×48 · 3n×84 · 4n×93 · 5n×23 · 6n×11 · 7n×2 · 9n×1.
At v2 λ40 the matrix averages ~3.6 stops with anchors ~4.1n (λ sweep:
λ25→3.0 stops/4.5n anchors, λ40→3.6/4.1, λ60→4.1/3.7, λ80→4.9/3.5,
λ160→5.0/3.5) — the working λ range shifted down because z-adjusted
A≈8–9.5 replaced v1's crushed A≈3–5. Pace at λ40: slow 3.6 avg stops
→ balanced 3.9 → fast 4.4 across the ten trips; at λ80 pace is inert.

## Raw stars vs z-adjusted quality ranking

Raw means compress (4.3–4.6★) and invert: Chiang Mai 4.6★ > Tokyo 4.4★,
Singapore/Macau raw-top (asia-2), Hong Kong/Beijing outside raw top 10.
Z-adjustment (platform × reviewer-origin × category pool, never
within-city demeaning) restores spread and kills the Macau raw artifact
(raw #10 → z #27; Macau wins no v2 slot). Offsets-zeroed sensitivity:
all ten trip winners unchanged at λ80 — offsets move rankings more than
allocations at current magnitudes.

| z rank | City | Raw ★ | Raw A (rank) | z A | Offset (cell) | τ | N_eff |
|---|---|---|---|---|---|---|---|
| 1 | Tokyo | 4.4 | 9 (#6) | 9.5 | +0.5 (JP midpoint/Tabelog) | 6 | ~18.4 |
| 2 | Paris | 4.5 | 9.4 (#1) | 9.4 | +0 (EU baseline) | 5.5 | ~12.4 |
| 3 | London | 4.5 | 9.4 (#2) | 9.4 | +0 (EU baseline) | 5.5 | ~12.4 |
| 4 | Hong Kong | 4.4 | 8.6 (#13) | 9.4 | +0.8 (HK midpoint (asia-2)) | 6.5 | ~27 |
| 5 | Beijing | 4.4 | 8 (#25) | 9.2 | +1.2 (CN midpoint-compressed (asia-2)) | 6.2 | ~21.4 |
| 6 | Bangkok | 4.5 | 9.25 (#4) | 9.15 | -0.1 (TH (asia-1/2)) | 5.65 | ~13.9 |
| 7 | Rome | 4.6 | 9.1 (#5) | 9.1 | +0 (EU baseline) | 5 | ~8.2 |
| 8 | Chengdu | 4.6 | 9 (#7) | 9.1 | +0.1 (CN (asia-2)) | 5 | ~8.2 |
| 9 | Kyoto | 4.5 | 8.5 (#18) | 9 | +0.5 (JP midpoint/Tabelog) | 4.5 | ~5.4 |
| 10 | Shanghai | 4.5 | 8.5 (#20) | 9 | +0.5 (CN (asia-2)) | 5.8 | ~15.7 |
| 11 | Singapore | 4.6 | 9.3 (#3) | 9 | -0.3 (SG level-inflated (asia-2)) | 5.2 | ~9.7 |
| 12 | Barcelona | 4.6 | 8.9 (#8) | 8.9 | +0 (EU baseline) | 4.5 | ~5.4 |
| 13 | Taipei | 4.5 | 8.2 (#23) | 8.9 | +0.7 (TW midpoint (asia-2)) | 5 | ~8.2 |
| 14 | Istanbul | 4.5 | 8.8 (#9) | 8.8 | +0 (EU baseline) | 4.5 | ~5.4 |
| 15 | Seoul | 4.4 | 8.5 (#19) | 8.8 | +0.3 (KR) | 5 | ~8.2 |
| 16 | Xi'an | 4.5 | 8.6 (#14) | 8.8 | +0.2 (CN (asia-2)) | 4.2 | ~4.1 |
| 17 | Amsterdam | 4.5 | 8.7 (#11) | 8.7 | +0 (EU baseline) | 4.5 | ~5.4 |
| 18 | Berlin | 4.4 | 8.6 (#12) | 8.6 | +0 (EU baseline) | 4.5 | ~5.4 |
| 19 | Lisbon | 4.6 | 8.5 (#16) | 8.5 | +0 (EU baseline) | 4 | ~3.4 |
| 20 | Madrid | 4.5 | 8.5 (#17) | 8.5 | +0 (EU baseline) | 4 | ~3.4 |
| 21 | Athens | 4.5 | 8.4 (#21) | 8.4 | +0 (EU baseline) | 4 | ~3.4 |
| 22 | Chiang Mai | 4.6 | 8.55 (#15) | 8.4 | -0.15 (TH) | 3.5 | ~2 |
| 23 | Prague | 4.6 | 8.3 (#22) | 8.3 | +0 (EU baseline) | 3.5 | ~2 |
| 24 | Osaka | 4.5 | 7.7 (#26) | 8.2 | +0.5 (JP midpoint/Tabelog) | 4 | ~3.4 |
| 25 | Marrakech | 4.4 | 8 (#24) | 8 | +0 (EU baseline) | 3.5 | ~2 |
| 26 | Busan | 4.3 | 7.7 (#27) | 8 | +0.3 (KR) | 3.5 | ~2 |
| 27 | Macau | 4.6 | 8.8 (#10) | 8 | -0.8 (MO level-inflated (asia-2)) | 2.5 | ~0.4 |

## Findings

1. **Cheap-city gravity dead, stay shape human.** V1 dumps (Prague 10n,
   Lisbon 7n, Tainan 7n) vanish; v2 stays 2–6n, anchors 3–5n, Bangkok
   5–6n (cheap deep city). 7–10n never optimal in 14n — STAY_CAP pace/
   basecamp interpretation holds in Asia too (Tokyo 4–5n at τ6).
2. **λ mis-anchored is the binding failure now.** At λ80–160, 5 stops
   win nearly everywhere (matrix 61/66), slider and pace dial dead —
   replicating asia-1/asia-2 over-extension. Re-anchor v2 λ to $20–80
   with default ~$40; B-tail-negative/μ$150 variants also work
   (sweep: variety×−1, μ$200, anchor×3 at λ80 → 4.0 stops, 3.9n anchors)
   but λ re-anchor is the smaller change.
3. **Identity established-route correct** in all five Asia trips
   (Kansai+Hiroshima; Gyeongju/Jeju; Ayutthaya/north loop; Pearl River
   Delta+Taiwan; Xi'an/Chengdu) under corridor pools + route prior;
   Chengdu/Bangkok hijack contained by corridor, not utility alone.
4. **Day-trip arcs implemented, rarely chosen.** 1n Nara/Ayutthaya/
   Gyeongju/Macau shapes are in-pool and near-optimal, but a second
   cheap night beats them; needs a day-trip utility credit (sight value
   without a bed), not just 1n permission. No Europe catalog pair is
   within 150 km, so arcs never fire there (Bratislava/Malmö gap stands).
5. **Cost deviation does not explode.** Ten trips chained vs two-city
   −13.1% (Seoul+Busan) to +15.3% (Berlin+Prague) at v2 λ80; Asia
   chains mostly cheaper than two-city. Hotel price, not τ, is the
   binding lever (asia-2): cheap extensions make variety nearly free,
   so stop count — not cost — is the calibration problem.
6. **Z-adjustment necessary for ranking, weak for allocation** (asia-2
   verdict replicated in-app): ranking flips are large, allocation
   sensitivity to offsets is nil at λ80.

Falsifiers: τ from N_eff must beat log(population) on published
itinerary nights; offsets estimated near zero from real platform data
→ simplify to platform × category percentiles. Next: real excursion
ratings pull (CITY_QUALITY_ZSCORE MVP tier), day-trip utility credit,
λ re-anchor, Europe-30/Asia corridor roster inputs, then re-run.
