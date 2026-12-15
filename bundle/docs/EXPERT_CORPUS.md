# Expert Itinerary Corpus — Europe + Asia

Built December 15, 2026. Companion data: `expert-corpus.csv` (merged), parts in `corpus-parts/`.

## Honest n

- **244 published routes** extracted (target 200–500: met at low end).
  - Europe operators 53, Asia operators 55, Europe guidebook/blog 66, Asia guidebook/blog 70.
  - Europe 119, Asia 125.
- **237/244 (97%) with complete nights-per-stop.** 7 blank rather than guessed (truncated EF pages, overnight-bus ambiguity, Wikivoyage routes without allocations).
- Validation: all complete rows align city/nights 1:1 and nights sum to total_nights; no duplicate route IDs. 12 source URLs repeat because multi-route pages contribute several distinct routes — not duplicate rows.
- Sources: Intrepid 42, G Adventures 27, Cooee Tours 25, Contiki 21, europeantourism.org 19, EF Go Ahead 18, Lonely Planet 15, Rick Steves 7, plus Wikivoyage/Wikitravel 5 and ~40 blogs/guides. EF Ultimate Break not covered (itinerary truncation; only blog reconstructions available). Wikivoyage itinerary corpus is mostly thematic/outline without night allocations — only 5 usable rows, a real gap vs. the original plan.
- Operator pages often hide day-by-day itineraries in fetched text; some rows use aggregator mirrors (RACV, TourRadar, etc.) republishing the operator itinerary, recorded in `source`/`notes`. Every `source_url` copied verbatim from search/open results, accessed 2026-12-15.
- Conventions vary slightly by lane and are noted per row: overnight segments in order (repeats kept), day trips mostly omitted or 0-night, Lonely Planet "days per stop" recorded as stated and flagged, budget tier labeled "(inferred)" unless stated. Season present on 132/244 rows. Treat nights as sleep nights except flagged day-allocation rows.

## Route families / clustering (duplicates must not inflate n)

Greedy clustering within region: routes join a family if overnight-city-set Jaccard ≥ 0.75 vs. family representative and total nights within 4.

- **205 route families** from 244 routes: 176 singletons, 21 pairs, 6 triples, 2 quads. 29 multi-route families (e.g. same Japan Golden Route from operator + blogs; Italy Rome–Florence–Venice variants).
- Mean family size m = 1.19. Design effect DEFF = 1 + (m−1)·ICC:
  - ICC 0.3 → DEFF 1.06, **effective n ≈ 231**
  - ICC 0.5 → DEFF 1.10, **effective n ≈ 223**
- Europe: 101 families, n_eff ≈ 113 (ICC 0.3) / 109 (ICC 0.5). Asia: 104 families, n_eff ≈ 118 / 114.
- Clustering is mild because lanes deduplicated variants during extraction; the bigger dependence risk is publisher concentration (top 7 publishers = 167/244 routes), which family clustering does not capture. Sensitivity: report publisher-clustered SEs alongside family-clustered when scoring.

## Summary statistics (237 complete routes)

| Metric | Mean | SD | Median | p25–p75 | p90 | Range |
|---|---|---|---|---|---|---|
| Total nights | 10.0 | 3.5 | 9 | 7–13 | 14 | 2–25 |
| Overnight segments (stops, repeats count) | 4.9 | 2.0 | 4 | 4–6 | 7 | 2–14 |
| Unique overnight cities | 4.7 | 1.8 | 4 | 4–5 | 7 | 2–14 |
| Nights/stop (route-level mean) | 2.19 | 0.75 | 2.0 | 1.67–2.86 | 3.25 | 1.0–5.0 |
| Nights/stop (pooled, 1,151 stops) | 2.05 | 0.96 | 2 | 1–3 | 3 | 1–6 |

Stops distribution: 2 stops 12 routes, 3: 40, 4: 71, 5: 50, 6: 30, 7: 13, 8: 8, 9+: 13. Mode is 4 stops on a ~10-night trip.

Nights-per-stop distribution (pooled): 1n 363 (31.5%), 2n 487 (42.3%), 3n 201 (17.5%), 4n 81 (7.0%), 5n 18 (1.6%), 6n 1. **Expert pace is fast: 74% of stops are 1–2 nights; ≥4n stops are under 9%.** This is tour-operator/guidebook pace, faster than independent-traveler intuition (algorithm anchors 4–5n) — the +0.94n bias found in EXPERT_OVERLAP.md is consistent with this corpus, not an artifact of 10 trips.

By region: Europe mean 10.2 nights, 5.1 segments, 2.01 nights/stop pooled. Asia mean 9.7 nights, 4.6 segments, 2.09 nights/stop. Europe routes add stops; Asia routes stay marginally longer per stop.

### Nights by city size (proxy classification)

City-size class is a hand proxy (major = capital/global gateway list; secondary = known regional cities; small/other = rest), not measured population — treat as ordinal only.

| Class | Stops | Mean nights | Median | p90 |
|---|---|---|---|---|
| Major | 481 | 2.35 | 2 | 4 |
| Secondary | 280 | 2.02 | 2 | 3 |
| Small/other | 390 | 1.71 | 2 | 3 |

Gradient is real but shallow: major cities get ~0.64n more than small stops. Even majors median 2n in expert routes — capacity τ differences show up as 2 vs. 3–4 nights at the tail, not 2 vs. 7.

### Stratification: region × trip length (complete routes)

| Stratum | n | Families | Mean segments | Mean nights/stop |
|---|---|---|---|---|
| Europe ≤7n | 38 | 36 | 4.1 | 1.62 |
| Europe 8–11n | 34 | 32 | 4.9 | 1.91 |
| Europe 12–15n | 39 | 34 | 5.5 | 2.38 |
| Europe 16+n | 5 | 5 | 10.2 | 1.96 |
| Asia ≤7n | 36 | 34 | 3.5 | 1.76 |
| Asia 8–11n | 54 | 47 | 4.6 | 2.05 |
| Asia 12–15n | 25 | 22 | 5.6 | 2.38 |
| Asia 16+n | 6 | 6 | 8.3 | 2.34 |

The 12–15n strata are the relevant comparison for 14-night algorithm output: experts run ~5.5 segments at 2.38 nights/stop, vs. algorithm target 3–4 stops at 4–5n anchors. That gap is pace/taste (group tours move fast; guidebooks cover ground), and any tuning objective using expert overlap must decide explicitly how much of it to chase. 16+n strata are too thin (n=5–6) for inference.

### Order patterns

- Loop routes (start city = end city): 30/237 (13%). Any city revisited: 39/237 (16%).
- Top gateways (starts): Tokyo 21, Rome 11, Athens 10, Bangkok 10, Paris 9, London 9, Delhi 9, Barcelona 8. Ends: Rome 10, Osaka 9, Venice 8, Ho Chi Minh 7, Siem Reap 7.
- Most common directed edges (count): Rome→Florence 7, Kyoto→Hiroshima 7, Tokyo→Hakone 7, Delhi→Agra 7, Tokyo→Kyoto 7, Florence→Rome 6, London→Paris 6, Florence→Venice 6, Hoi An→Ho Chi Minh 6, Gyeongju→Busan 6, Barcelona→Madrid 5, Vienna→Budapest 5, Seville→Granada 5, Seoul→Gyeongju 5, Prague→Vienna 4.
- Most frequent cities overall: Rome 26, Kyoto 25, Tokyo 23, Venice 22, Paris 20, Florence 19, Barcelona/Delhi 16, Athens/Bangkok 14, Hanoi/Ho Chi Minh/Siem Reap/Seoul 13.
- Reading: established order is corridor-monotone (Golden Route, Italy north–south, Vietnam north–south, Central Europe west–east). Reverse-direction pairs both appear (Rome→Florence 7, Florence→Rome 6), so order scoring should stay direction-invariant, as in EXPERT_OVERLAP.md.

## Power / standard errors

No Jaccard/MAE outcomes exist yet for this corpus (algorithm not yet scored against it), so SDs are scenarios anchored on EXPERT_OVERLAP.md (10 trips: mean J 0.52, nights MAE 1.12, bias +0.94n). Assume SD(J) = 0.20–0.30, SD(nights error) = 1.0–1.5. α = 0.05 two-sided, power 80%, z-sum = 2.80.

Required n:

| Effect | Paired/one-sample n | Two-group n per group |
|---|---|---|
| ΔJ = 0.10, SD 0.20 / 0.25 / 0.30 | 32 / 50 / 71 | 63 / 99 / 142 |
| Δnights = 0.5, SD 1.0 / 1.2 / 1.5 | 32 / 46 / 71 | 63 / 91 / 142 |

At achieved effective n ≈ 223–231 (complete-case n_eff ≈ 216–224):

- SE(mean J) ≈ 0.013–0.020 → 95% CI half-width ≈ ±0.03–0.04.
- SE(nights MAE) ≈ 0.07–0.10 nights.
- Minimum detectable paired effect: ΔJ ≈ 0.045 (SD 0.25), Δnights ≈ 0.18 (SD 1.0). **Pooled corpus is comfortably powered for ΔJ = 0.1 and Δnights = 0.5**, paired or two-group, even after family clustering.
- Per region (n_eff ≈ 110–118): SE(J) ≈ 0.023 (SD 0.25), MDE ΔJ ≈ 0.065 paired; region-vs-region ΔJ = 0.1 needs ~99/group at SD 0.25 — just powered; at SD 0.30 (142/group) it is not. Europe-vs-Asia J gap of 0.25 seen in the 10-trip run would be detectable; a 0.1 gap is borderline.
- Per stratum: 12–15n strata n=25–39 (families 22–34): SE(J) ≈ 0.04–0.05, MDE ΔJ ≈ 0.11–0.14 paired — **underpowered for ΔJ = 0.1 within stratum**; pool 12–15n across regions (n=64, MDE ΔJ ≈ 0.09) or accept wider CIs. ≤7n and 8–11n strata similar. 16+n: descriptive only.
- Nights MAE by stratum: MDE Δnights ≈ 0.35–0.56 at n=25–64 (SD 1.0) — Δ=0.5 detectable pooled and in 8–11n Asia, marginal elsewhere.

Caveats: (1) SD scenarios, not observed — recompute with realized SDs once scored; if SD(J) > 0.35, region comparisons lose power. (2) Publisher concentration is unclustered dependence; effective n could be lower. (3) Corpus is convenience-sampled from accessible published routes, skewed to operator pace and SEO blogs in guidebook lanes — power calculations assume iid from a defined population that this corpus only approximates. (4) To reach 400+ and power strata, cheapest additions: more 12–15n routes specifically, EF Ultimate Break via PDF/blog reconstruction, and non-English guidebook routes.

## Files

- `expert-corpus.csv` — 244 rows, schema: route_id, source, operator_or_publisher, route_name, region, countries, city_sequence, nights_sequence, total_nights, stops, season, budget_tier, source_url, accessed_date, notes, route_family_id, family_size, corpus_part.
- `corpus-parts/{europe,asia}-{operators,guidebook}.csv` — lane originals.
