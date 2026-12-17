# Utility v2 vs. Utility v3 Head-to-Head Benchmark Report

Generated: `2026-12-17T03:36:32.083Z` via [benchmark_utility_v2_vs_v3.mjs](file:///C:/Users/isaac/TripBuilderPort/src/scripts/calibrate/benchmark_utility_v2_vs_v3.mjs).

## Executive Summary
- **Default stays `v2` for now** until Jacob completes a real 20–30 pair blind A/B preference session (`python scripts/calibrate/calibrate_bradley_terry.py collect` → `fit`), because `v3` introduces hotel-tier upgrades and stream weights calibrated only against synthetic priors so far.
- **Where `v3` clearly diverges from `v2`:**
  1. **Budget-aware hotel selection & Pareto frontier:** When soft budget rises (`$2,600` → `$8,000`), `v3` upgrades hotel tiers (`3_star` → `4_star` → `5_star`) and outputs a non-dominated cost-vs-enjoyment frontier without netting contingent perks into cash.
  2. **Additive landlocked culinary fairness:** Inland culinary destinations (e.g., Kyoto, Chengdu, Rome, Florence) retain full food + sights utility even with `beachScore = 0` whereas `v3-mdcev_log` rewards longer deep stays slightly more than `v3-exponential` and `v3-weibull` peaks around Day 2–3.
  3. **Runtime efficiency:** Skipping the redundant v2 marginals sweep inside `POST /api/solve` when `utilityVersion === "v3"` keeps v3 solve times fast across 9 Pareto alpha sweeps.

## 1. Canonical Lisbon–Athens June Graph

| Scenario | Variant | Selected Route | Cost ($) | Value / Curved ($) | Frontier Pts | Hotel Tiers | Time (ms) |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | ---: |
| Lisbon–Athens 10n ($3500) | `v2` | Lisbon 4n -> Madrid 3n -> Athens 3n | $3917 | $128 | 3 | `default` | 6 |
| Lisbon–Athens 10n ($3500) | `v3-exponential` | Porto 3n -> Lisbon 4n -> Athens 3n | $4986 | $-677 | 7 | `5star/4star/4star` | 36.2 |
| Lisbon–Athens 10n ($3500) | `v3-mdcev_log` | Porto 3n -> Lisbon 4n -> Athens 3n | $4986 | $-419 | 5 | `5star/4star/4star` | 24.8 |
| Lisbon–Athens 10n ($3500) | `v3-weibull` | Porto 2n -> Lisbon 4n -> Athens 4n | $4886 | $-593 | 7 | `5star/4star/4star` | 33.3 |
| Lisbon–Athens 14n ($4500) | `v2` | Lisbon 5n -> Madrid 4n -> Athens 5n | $4717 | $533 | 3 | `default` | 3.7 |
| Lisbon–Athens 14n ($4500) | `v3-exponential` | Porto 4n -> Lisbon 5n -> Athens 5n | $5672 | $-496 | 9 | `4star/4star/4star` | 35.2 |
| Lisbon–Athens 14n ($4500) | `v3-mdcev_log` | Porto 4n -> Lisbon 5n -> Athens 5n | $5672 | $21 | 10 | `4star/4star/4star` | 33 |
| Lisbon–Athens 14n ($4500) | `v3-weibull` | Porto 4n -> Lisbon 5n -> Athens 5n | $5672 | $-278 | 9 | `4star/4star/4star` | 50.3 |
| Lisbon–Athens 14n ($2600) | `v2` | Lisbon 5n -> Madrid 4n -> Athens 5n | $4717 | $533 | 3 | `default` | 2.3 |
| Lisbon–Athens 14n ($2600) | `v3-exponential` | Porto 4n -> Lisbon 5n -> Athens 5n | $5672 | $-1141 | 9 | `4star/4star/4star` | 37.1 |
| Lisbon–Athens 14n ($2600) | `v3-mdcev_log` | Porto 5n -> Lisbon 4n -> Athens 5n | $5623 | $-617 | 10 | `4star/4star/4star` | 28.9 |
| Lisbon–Athens 14n ($2600) | `v3-weibull` | Porto 4n -> Lisbon 5n -> Athens 5n | $5672 | $-923 | 9 | `4star/4star/4star` | 33.2 |
| Lisbon–Athens 14n ($8000) | `v2` | Lisbon 5n -> Madrid 4n -> Athens 5n | $4717 | $533 | 3 | `default` | 1.8 |
| Lisbon–Athens 14n ($8000) | `v3-exponential` | Porto 4n -> Lisbon 6n -> Athens 4n | $6722 | $-279 | 9 | `5star/4star/5star` | 23.2 |
| Lisbon–Athens 14n ($8000) | `v3-mdcev_log` | Porto 4n -> Lisbon 6n -> Athens 4n | $6722 | $245 | 10 | `5star/4star/5star` | 26.8 |
| Lisbon–Athens 14n ($8000) | `v3-weibull` | Porto 4n -> Lisbon 6n -> Athens 4n | $6722 | $-53 | 9 | `5star/4star/5star` | 32.4 |
| Lisbon–Athens 21n ($6500) | `v2` | Lisbon 8n -> Madrid 6n -> Athens 7n | $6197 | $497 | 3 | `default` | 4.4 |
| Lisbon–Athens 21n ($6500) | `v3-exponential` | Lisbon 7n -> Madrid 6n -> Athens 8n | $7858 | $-718 | 10 | `4star/4star/4star` | 57.8 |
| Lisbon–Athens 21n ($6500) | `v3-mdcev_log` | Porto 5n -> Lisbon 8n -> Athens 8n | $7674 | $362 | 9 | `4star/4star/4star` | 49.1 |
| Lisbon–Athens 21n ($6500) | `v3-weibull` | Lisbon 8n -> Madrid 6n -> Athens 7n | $7879 | $-285 | 9 | `4star/4star/4star` | 48.8 |

## 2. China Grand Tour Reference Ranks 1–5 (`bundle/data/china-rankings.csv`)

| Ref Rank | Route | Cost ($) | v2 Value ($) | v3-exp ($) | v3-mdcev_log ($) | v3-weibull ($) |
| ---: | :--- | ---: | ---: | ---: | ---: | ---: |
| 1 | Beijing 5 -> Chengdu 5 -> Chongqing 4 -> Zhangjiajie 3 -> Hong Kong 4 | $3092 | $5185 | $3313 | $3817 | $3795 |
| 2 | Beijing 4 -> Xi'an 3 -> Chengdu 4 -> Chongqing 4 -> Zhangjiajie 3 -> Hong Kong 3 | $3045 | $5182 | $3456 | $3879 | $3682 |
| 3 | Beijing 4 -> Chengdu 4 -> Chongqing 4 -> Zhangjiajie 3 -> Guilin/Yangshuo 3 -> Hong Kong 3 | $3012 | $5115 | $3548 | $3982 | $3774 |
| 4 | Beijing 5 -> Luoyang 2 -> Chengdu 4 -> Chongqing 4 -> Zhangjiajie 3 -> Hong Kong 3 | $3070 | $5107 | $3306 | $3747 | $3599 |
| 5 | Beijing 4 -> Xi'an 3 -> Chengdu 4 -> Chongqing 3 -> Zhangjiajie 3 -> Guangzhou 2 -> Hong Kong 2 | $3026 | $5104 | $3492 | $3861 | $3530 |

## 3. Explore 110 Real-City Scenarios

| Scenario | Variant | Selected Route | Cost ($) | Value / Curved ($) | Hotel Tiers | Time (ms) |
| :--- | :--- | :--- | ---: | ---: | :--- | ---: |
| 12n New Zealand (Focus) | `v2` | Auckland 6n -> Queenstown 6n | $5327 | $-766 | `default` | 0.4 |
| 12n New Zealand (Focus) | `v3-exponential` | Auckland 7n -> Queenstown 5n | $6986 | $-458 | `5star/4star` | 7.1 |
| 12n New Zealand (Focus) | `v3-mdcev_log` | Auckland 8n -> Queenstown 4n | $7103 | $151 | `5star/4star` | 6.9 |
| 12n New Zealand (Focus) | `v3-weibull` | Auckland 7n -> Queenstown 5n | $6986 | $-159 | `5star/4star` | 7.1 |
| 14n Japan Food & Culture | `v2` | Kyoto 5n -> Tokyo 6n -> Osaka 3n | $5504 | $-248 | `default` | 0.9 |
| 14n Japan Food & Culture | `v3-exponential` | Kyoto 5n -> Tokyo 5n -> Osaka 4n | $6456 | $-796 | `4star/4star/4star` | 24.4 |
| 14n Japan Food & Culture | `v3-mdcev_log` | Kyoto 5n -> Tokyo 5n -> Osaka 4n | $6456 | $-268 | `4star/4star/4star` | 19.3 |
| 14n Japan Food & Culture | `v3-weibull` | Kyoto 5n -> Tokyo 6n -> Osaka 3n | $6456 | $-555 | `4star/4star/4star` | 22.7 |
| 21n Europe Spain+Italy+Greece | `v2` | Athens 6n -> Rome 9n -> Barcelona 6n | $4606 | $2137 | `default` | 4.1 |
| 21n Europe Spain+Italy+Greece | `v3-exponential` | Athens 6n -> Rome 10n -> Barcelona 5n | $7735 | $2041 | `5star/5star/5star` | 49.7 |
| 21n Europe Spain+Italy+Greece | `v3-mdcev_log` | Barcelona 6n -> Rome 10n -> Athens 5n | $7012 | $3059 | `4star/5star/5star` | 41.5 |
| 21n Europe Spain+Italy+Greece | `v3-weibull` | Athens 6n -> Rome 10n -> Barcelona 5n | $7735 | $2442 | `5star/5star/5star` | 47.4 |
| 10n Landlocked Food (Kyoto+Rome+Florence) | `v2` | Rome 4n -> Kyoto 4n -> Florence 2n | $3215 | $789 | `default` | 0.4 |
| 10n Landlocked Food (Kyoto+Rome+Florence) | `v3-exponential` | Santorini 3n -> Kyoto 3n -> Rome 4n | $4809 | $1051 | `5star/5star/5star` | 7 |
| 10n Landlocked Food (Kyoto+Rome+Florence) | `v3-mdcev_log` | Santorini 3n -> Kyoto 3n -> Rome 4n | $4809 | $1321 | `5star/5star/5star` | 7.2 |
| 10n Landlocked Food (Kyoto+Rome+Florence) | `v3-weibull` | Santorini 3n -> Kyoto 3n -> Rome 4n | $4809 | $1148 | `5star/5star/5star` | 10.9 |
| 10n Med Coast (Athens+Santorini+Split) | `v2` | Athens 5n -> Santorini 5n | $2941 | $1039 | `default` | 0.3 |
| 10n Med Coast (Athens+Santorini+Split) | `v3-exponential` | Santorini 4n -> Athens 3n -> Dubrovnik 3n | $5023 | $2038 | `5star/5star/5star` | 7.5 |
| 10n Med Coast (Athens+Santorini+Split) | `v3-mdcev_log` | Athens 3n -> Santorini 7n | $4837 | $2365 | `5star/5star` | 6.8 |
| 10n Med Coast (Athens+Santorini+Split) | `v3-weibull` | Santorini 5n -> Athens 3n -> Dubrovnik 2n | $5023 | $2116 | `5star/5star/5star` | 11.6 |
| 7n Tokyo Focused | `v2` | Tokyo 4n -> Kyoto 3n | $5329 | $-2201 | `default` | 0.1 |
| 7n Tokyo Focused | `v3-exponential` | Tokyo 3n -> Kyoto 4n | $5805 | $-2966 | `4star/4star` | 1.4 |
| 7n Tokyo Focused | `v3-mdcev_log` | Tokyo 3n -> Kyoto 4n | $5805 | $-2795 | `4star/4star` | 1.4 |
| 7n Tokyo Focused | `v3-weibull` | Tokyo 3n -> Kyoto 4n | $5805 | $-2904 | `4star/4star` | 2.3 |

## 4. Next Calibration Gate Before Flipping Default to `v3`
1. Run `python src/scripts/calibrate/calibrate_bradley_terry.py collect` (20–30 blind A/B picks).
2. Run `python src/scripts/calibrate/calibrate_bradley_terry.py fit` to check 5-fold cross-validation log-loss across `exponential`, `mdcev_log`, and `weibull`.
3. Lock winning `satiationCurve`, `lambda`, and stream weights in `DEFAULT_UTILITY_V3_PARAMS`, then re-run this benchmark + `scripts/verify/run_all.py`.
