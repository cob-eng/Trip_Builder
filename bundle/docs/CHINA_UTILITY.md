# China trip under utility v2/tuned (Dec 15, 2026)

Analysis only — no booking changes. Jacob + brother, Jacob pays both,
Mar 31–Apr 21, 2027. **Arithmetic resolved: 21 nights** (Mar 31 night
through Apr 20 night; depart Apr 21). Current plan sums exactly:
Beijing 3 + Xi'an 2 + Chengdu 2 + Chongqing 2 + Changsha 2 +
Zhangjiajie 4 + Shanghai 2 + Hong Kong 4 = 21. No phantom night.

## Model

Tuned vector (UTILITY_TUNING_STATS.md): λ=$52/util, B=1.13/0.50/0.22/0.09…,
μ=$215/hop, anchor-depth 1.69, τ×1.18, friction $26/hr.
Value = λ[Σ Aᵢ(1−e^(−n/τᵢ))/(1−e^(−1/τᵢ)) + ΣBₖ + anchor-depth]
− modeled cost − μ·hops − $26·door-to-door hrs.
Door-to-door includes Jacob's buffers: 90 min pre-flight domestic,
2 hr international (Shanghai→Hong Kong), plus airport access/egress;
rail hops carry station time. A/τ/hotel/hop dollars are hand-set
priors, modeled for 2 travelers (twin hotel + 2 fares), quarantined —
not live prices, exclude long-haul, food, excursions, visas.
Must-hits Chongqing + Zhangjiajie (≥3n) enforced; Beijing entry,
Hong Kong exit fixed; corridor order fixed; min 2n/stop, max 7n.
Candidates also allowed: Luoyang, Guilin/Yangshuo, Suzhou, Hangzhou,
Guangzhou; any base city except must-hits/endpoints could drop.

Inputs (A/τ/hotel $/night): Beijing 9.2/5.5/140, Xi'an 8.4/3.5/90,
Chengdu 8.8/4.5/90, Chongqing 8.9/4.0/85, Changsha 7.6/2.8/75,
Zhangjiajie 8.7/3.2/80, Shanghai 9.0/4.5/150, Hong Kong 9.3/5.0/200,
Guilin/Yangshuo 8.8/3.5/85, Guangzhou 8.3/3.8/110, Suzhou 8.0/2.5/90.

## Top itineraries ranked (λ=$52 tuned)

| # | Itinerary (nights) | Utils | Modeled cost | Door hrs | Value |
|---|---|---:|---:|---:|---:|
| 1 | Beijing 4 → Xi'an 3 → Chengdu 4 → Chongqing 4 → Zhangjiajie 4 → Hong Kong 2 | 149.2 | $3,030 | 25.5 | $2,993 |
| 2 | Beijing 5 → Chengdu 4 → Chongqing 5 → Zhangjiajie 4 → Hong Kong 3 (slow/deep) | 145.5 | $3,165 | 22.0 | $2,971 |
| 3 | Beijing 4 → Xi'an 2 → Chengdu 3 → Chongqing 4 → Zhangjiajie 3 → Guangzhou 2 → Hong Kong 3 | 156.0 | $3,250 | 29.0 | $2,819 |
| 4 | Beijing 4 → Xi'an 2 → Chengdu 3 → Chongqing 3 → Zhangjiajie 3 → Guilin/Yangshuo 3 → Hong Kong 3 | 156.8 | $3,340 | 33.0 | $2,665 |
| — | **Current**: Beijing 3 → Xi'an 2 → Chengdu 2 → Chongqing 2 → Changsha 2 → Zhangjiajie 4 → Shanghai 2 → Hong Kong 4 | 157.9 | $3,670 | 35.5 | $2,113 |
| — | Keep-Shanghai compromise: Beijing 4, Xi'an 2, Chengdu 3, Chongqing 3, Zhangjiajie 3, Shanghai 3, Hong Kong 3 | 158.3 | $3,635 | 31.5 | $2,487 |

### Why each wins / give-ups
1. **Tuned winner** — cuts Changsha (lowest A, a transit stop wearing
   a 2n stay) and Shanghai (deep but expensive bed + pricey exit hop),
   reinvests in Beijing/Xi'an/Chengdu/Chongqing depth. Give-up:
   Shanghai entirely, Hong Kong squeezed to 2n — the model's most
   contestable call, driven by $200/night bed, not low quality
   (A 9.3 is highest). Saves ~$640 modeled and 10 door-hours vs current.
2. **Slow/deep** — drops Xi'an too; 5 stops, fewest travel hours.
   Give-up: Terracotta Warriors. Within $22 of winner — statistical tie.
3. **Quality/Guangzhou** — adds Cantonese food city en route to Hong
   Kong (short final hop), restores Hong Kong 3n. Give-up: Zhangjiajie
   4→3, Xi'an 3→2. Wins once quality is priced higher (below).
4. **Guilin/Yangshuo swap** — expert-canonical scenery, but the
   Zhangjiajie→Guilin arc is the worst hop on the board (~8h door);
   geometry, not quality, kills it. Give-up: Shanghai + 1n each from
   Chongqing/Zhangjiajie/Hong Kong.
Current plan has the second-highest raw utility — breadth is real —
but pays 7 hops × $215 + 35.5 hrs to get it. It is a λ≈$153 trip
being taken at λ=$52 prices (breakpoint below).

## λ breakpoints (Value lines cross)

- Slow/deep → tuned winner at **λ≈$46**: below, fewer stops win.
- Tuned winner → Guangzhou quality at **λ≈$78**.
- Guangzhou → keep-Shanghai at **λ≈$108** (vs winner directly).
- Keep-Shanghai → current plan never wins until **λ≈$153** vs winner;
  current is dominated by keep-Shanghai at every λ (fewer utils,
  higher cost) — Changsha 2n + Hong Kong 4n is strictly worse than
  reallocating those nights, in-model.
λ sweep winners: $25/$40 slow 5-stop; $52–70 tuned 6-stop;
$90–120 Guangzhou 7-stop. Pace: slow→5 stops, balanced/fast→6 stops
(fast does not add a 7th — μ and hours bind before variety does).

## Marginal night values at current allocation (λ=$52)

Next night: gross λ·ΔU − hotel = net. All positive — trip is
night-constrained, ranking is what matters:
Chengdu +$224 > Chongqing +$218 > Xi'an +$179 > Shanghai +$171 >
Beijing +$161 > Changsha +$141 > Zhangjiajie +$77 > Hong Kong +$45.
Read: Chengdu (pandas + food, cheap bed) and Chongqing are
under-allocated at 2n; Zhangjiajie 4th night and Hong Kong 4th night
are the weakest nights in the plan. First reallocation the model
wants: Hong Kong 4→3, Zhangjiajie 4→3, Chengdu 2→3, Chongqing 2→3 —
before cutting any city. Suzhou as overnight fails (day-trip arc
from Shanghai is the right form; 2n Suzhou variant value $2,388).

## Expert China overlap

Corpus China routes (expert-corpus.csv): canonical 14n =
Beijing 4, Xi'an 2, Chengdu 2–3, Guilin 1 + Yangshuo 2, Shanghai 2–3;
operator Explore China = Shanghai/Hangzhou/Luoyang/Xi'an/Beijing 2n
each. Experts never include Chongqing, Changsha, or Zhangjiajie —
Jacob's must-hits are off-corpus (the reveal, as in EXPERT_OVERLAP).
Current plan shares Beijing/Xi'an/Chengdu/Shanghai with expert core
(4/6 expert stops, J≈0.4 vs canonical set); tuned winner drops
Shanghai, J≈0.33; Guilin variant J≈0.5, highest overlap, worst hops.
Expert nights/stop ~2.3 on China routes vs current 2.6, winner 3.5 —
winner is slower than experts, consistent with hop-conditional pace:
China hops here are flights (5.5–6.5h door), not 107-mi corridor hops.

## Verdict / falsifiers

Model says: keep 6 stops, deepen Chengdu/Chongqing, Changsha is a
pass-through not a stay, Shanghai-or-Guangzhou is the λ question,
Hong Kong 2n is price-driven and the first thing to override if
Hong Kong depth matters to Jacob/brother (override cost ≈ $170
value, ~$400 modeled cash for nights 3–4). Why this could be wrong:
A/τ are priors — if Changsha food scene or Shanghai's A is
understated, or Hong Kong hotel lands well under $200 twin via Edit
credits (Mondrian plan), Shanghai/Hong Kong nights return; credits
change effective hotel price, which is exactly the binding lever.
Re-run with credit-adjusted Hong Kong/Shanghai beds before deciding.

## No-priors tiers (Dec 15, 2026)
Workbook china-rankings.xlsx (Priors / No priors tabs) + china-rankings.csv.
(a) No must-hits: Beijing5 Chengdu4 Chongqing4 Guilin4 HongKong4 wins;
Chongqing survives on merit, Zhangjiajie falls to Guilin (rank4 keeps it).
(b) +no floors: Beijing4 Chengdu4 Chongqing4 Guilin3 Guangzhou3 HK3.
(c) Flat A/tau: cheap-bed/geometry itinerary Luoyang/Zhangjiajie/Changsha/
Guangzhou — quality-blind model is a hotel-price arbitrageur.
(d) Expert only: Beijing5 Xi'an4 Chengdu5 Guilin5 HK2 — canonical,
Chongqing/Zhangjiajie/Shanghai all die.
Survival all tiers: Beijing, Chengdu, Hong Kong. Shanghai none.

## Rerun with final tuned coefficients (λ66 μ241 friction34)

Dec 15 2026 rerun: λ=$66, B=1.14/0.55/0.27/0.13, μ₀=$241/hop,
anchor-depth 1.59, τ×1.29, friction $34/door-to-door hr (90min
domestic / 2h international preflight). Corridor-order DP, 21n,
Beijing in / Hong Kong out, must-hits Chongqing+Zhangjiajie ≥3n
(Priors tier), min 2n. Modeled dollars (twin hotels + 2× hop fares
20+28·ln(km/100)); values not comparable to the λ52 run above
(definitions restated here). china-rankings.csv/.xlsx updated.

| Rank | Itinerary | Value | Cost | Door hrs |
|---|---|---:|---:|---:|
| 1 | Beijing 5 → Chengdu 5 → Chongqing 4 → Zhangjiajie 3 → Hong Kong 4 | $5,185 | $3,092 | 18.4 |
| 2 | Beijing 4 → Xi'an 3 → Chengdu 4 → Chongqing 4 → Zhangjiajie 3 → Hong Kong 3 | $5,182 | $3,045 | 20.4 |
| 3 (Guilin) | Beijing 4 → Chengdu 4 → Chongqing 4 → Zhangjiajie 3 → Guilin/Yangshuo 3 → Hong Kong 3 | $5,115 | $3,012 | 25.2 |
| — | Current plan (8 stops) | $4,459 | $3,514 | 25.5 |

**Guilin pricing:** best Guilin route is only −$70 value vs the
no-Guilin winner at λ66 (cheaper modeled cost, +6.8 door-hours —
Zhangjiajie→Guilin geometry). Guilin route overtakes the winner
route above λ≈$80 and beats current plan at every λ≥25 tested.
No-must-hits tier: Guilin wins outright (Beijing 5 → Chengdu 4 →
Chongqing 4 → Guilin 4 → Hong Kong 4, $5,359) — Zhangjiajie is
the must-hit Guilin displaces. Shanghai/Changsha drop in every
tuned tier; Chongqing survives without must-hit protection.
