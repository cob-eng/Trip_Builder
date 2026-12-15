# Expert-Overlap Comparison — Design + Initial Run (Dec 15, 2026)

Jacob, Dec 15, 2026 00:12 EST: compare algorithm outputs vs travel experts;
want significant overlap, plus residuals that reveal information otherwise
unknown. This file: comparison design + first run on existing v2 winners
(utility-tests/UTILITY_V2_STATS.md, 10 trips, Europe + Asia, 14n).

## Design

### Expert reference corpus (per ML_UTILITY_PLAN.md Methods 1–2)
- Tour operators: Intrepid, G Adventures (route + nights = expert prior).
- Wikivoyage suggested itineraries; guidebook/blog established routes.
- Extract per route: stop sequence, nights/stop, season, budget tier,
  start/end, trip length. Hand-check extraction (200–500 routes target).
- Consensus set per anchor pair: stops appearing in ≥2 independent expert
  sources for that corridor; typical nights = median across sources.
- Known biases, stated up front: operators optimize group logistics,
  hotel contracts, and saleable pace — not user utility; blogs SEO-copy
  each other; experts include rural/nature stops (Meteora, Kanazawa,
  Haeinsa) the algorithm's city pool cannot yet pick. Divergence from
  experts is evidence, not automatically error.

### Matching protocol (avoid apples/oranges)
- Algorithm: anchor-constrained 14n winners at λ40 (v2 working range)
  and λ80 (current default, known mis-anchored).
- Experts: nearest corridor route(s); where expert trip length ≠14n,
  compare stop-set and nights *share*, not raw nights alone.
- Direction-invariant order: open-jaw routes reversed are equivalent,
  so order agreement = |Kendall τ| on shared stops.

### Metrics
1. Stop-set Jaccard |A∩E|/|A∪E| per trip; mean/median, Europe vs Asia.
2. Extension identity: share of algorithm extensions in expert set;
   share of expert extensions algorithm finds (recall).
3. Nights: MAE and bias on shared stops; pooled correlation; nights-share
   version for length normalization.
4. Order: |Kendall τ| on shared stops.
5. Stop count and anchor nights vs expert pace.

### Divergence taxonomy (the point of the exercise)
- **Reveal**: algorithm-only stop/ordering that is cheaper or higher
  utility and defensible on inspection — expert missed it (usually
  because experts don't price dates or open-jaw asymmetry).
- **Error**: algorithm-only stop that is absurd on inspection — corridor
  violation, backtracking, cheap-bed gravity, pool artifact.
- **Taste/pace**: both defensible; differs by λ/pace setting.
- **Pool gap**: expert stop algorithm cannot pick (not in catalog) —
  counts against coverage, not utility.
- **Expert artifact**: expert stop driven by logistics/contracts
  (1n transit stops, return-to-start) algorithm rightly skips.

### Targets (significant overlap + informative residuals)
- Mean Jaccard ≥0.60 at tuned λ; Asia already there, Europe not.
- Extension precision ≥80% (algorithm extensions experts endorse).
- Nights MAE ≤1.0 on shared stops after length normalization.
- |τ| ≥0.7 mean.
- Residuals: ≥1 credible Reveal per 3 trips; Errors →0 after corridor
  constraint; every Error gets a named mechanism and a fix or falsifier.

## Initial run (existing v2 winners vs expert consensus sets)

Expert sets built Dec 15, 2026 from: G Adventures European Trail /
Best of Greece & Turkey / Discover Japan; Intrepid Essential Spain &
Portugal, Premium Spain & Portugal, China Experience, South Korea Real
Food / Premium South Korea; Thailand and Taiwan two-week blog consensus.
Algorithm winners from UTILITY_V2_STATS.md (modeled dollars, hand-set
A/τ priors — comparison is about identity/nights/order, not prices).

| Trip | J λ40 | J λ80 | Nights MAE λ40 | \|τ\| λ40 | Algorithm-only | Expert-only (pool gaps in *) |
|---|---|---|---|---|---|---|
| London+Paris | 0.67 | 0.83 | 0.75 | 0.0 | — | Amsterdam (λ40), Bruges* |
| Rome+Barcelona | 0.38 | 0.33 | 0.33 | 1.0 | Athens (+Lisbon λ80) | Florence, Venice, Seville, Granada |
| Berlin+Prague | 0.29 | 0.22 | 2.00 | 1.0 | Istanbul (+Barcelona, Rome λ80) | Vienna, Budapest, Krakow, Dresden* |
| Lisbon+Madrid | 0.43 | 0.38 | 1.67 | 1.0 | Marrakech (+Rome λ80) | Lagos*, Seville, Granada |
| Athens+Istanbul | 0.22 | 0.20 | 2.00 | 1.0 | Prague (+Rome λ80) | Meteora*, Delphi*, Nafplio*, Cappadocia, Selcuk*, Pamukkale* |
| Tokyo+Kyoto | 0.50 | 0.62 | 1.25 | 0.0 | — | Kanazawa*, Takayama*, Kawaguchiko*, Hiroshima (λ40) |
| Seoul+Busan | 0.71 | 0.71 | 1.00 | 0.0 | — | Haeinsa*, Mokpo* |
| Bangkok+Chiang Mai | 0.80 | 1.00 | 1.00 | 0.33 | — | Krabi (λ40 only) |
| Hong Kong+Taipei | 0.43 | 0.38 | 1.00 | 0.33 | Guangzhou (+Shanghai λ80) | Kaohsiung, Taichung, Hualien* |
| Beijing+Shanghai | 0.80 | 0.67 | 1.00 | 0.33 | — (Chongqing λ80) | Suzhou* |

Aggregate λ40: mean Jaccard **0.52** (median 0.46); **Asia 0.65 vs
Europe 0.40**. λ80: mean 0.53 (Asia 0.68, Europe 0.39) — higher λ adds
expert stops in Asia (Hiroshima, Krabi) and absurd ones in Europe
(Barcelona/Rome into Berlin+Prague and Athens+Istanbul).
Nights on shared stops λ40: MAE 1.12 pooled, bias **+0.94n** (algorithm
stays longer — fewer stops in same 14n; expert tours run shorter/faster),
pooled r=0.36 raw, length-normalization needed before judging.
Order |τ| mean 0.53 λ40 — several exact reversals (Rome, Lisbon,
Athens trips τ=−1 = perfect direction-flipped agreement), dragged by
anchor-pair trips where algorithm order is gateway-driven.

## Divergence classification

### Reveals (algorithm plausibly right, expert missed)
- **Marrakech from Lisbon+Madrid** (λ40/80): cheap hop, high contrast,
  chained cost still in band; Iberia expert routes never cross to
  Morocco in 14n. Genuine information: date-priced open-jaw makes a
  second continent cheap. Verify live hop price before trusting.
- **Guangzhou from Hong Kong+Taipei**: Pearl River Delta pairing experts
  skip for Taiwan-only loops; defensible, cheap, deep food city.
- **Chongqing at λ80 Beijing+Shanghai**: Jacob's own China must-hit;
  expert core route omits it. Reveal, taste-confirmed.
- **Athens from Rome+Barcelona** is borderline: Mediterranean chain is
  real (ferry/flight), but 5n Athens displacing Florence/Seville reads
  as cheap-bed + τ, not insight. Classify taste/pace pending live price.

### Errors (expert right, mechanism named)
- **Prague in Athens+Istanbul; Barcelona+Rome in Berlin+Prague (λ80)**:
  corridor-pool failure — no geographic constraint binds extensions to
  the anchor corridor in Europe pool. Fix: corridor constraint (already
  load-bearing in Asia), not coefficient tuning.
- **Istanbul 5n in Berlin+Prague λ40**: cheap deep city hijack, same
  family as Bangkok/Chengdu hijacks; expert Central Europe chain
  (Vienna/Budapest/Krakow) entirely missed. Error.
- **Shanghai in Hong Kong+Taipei λ80**: backtrack north after Taiwan;
  gateway-price artifact. Error.
- **Nara 3n / Ayutthaya 2n overnights**: experts day-trip both;
  day-trip utility credit missing (known v2 finding). Error of form.

### Taste/pace
- Algorithm anchors 4–5n vs expert 2–3n: pace dial territory, not
  error. Expert group pace is faster than independent-traveler optimum.
- Krabi beach block (expert 5n) vs algorithm city chain: beach taste;
  λ80 algorithm finds it, λ40 doesn't — λ is doing taste work here.

### Pool gaps (coverage, not utility)
Bruges, Dresden, Lagos, Meteora/Delphi/Nafplio/Selcuk/Pamukkale,
Kanazawa/Takayama/Kawaguchiko, Haeinsa/Mokpo, Hualien, Suzhou.
Athens+Istanbul J=0.22 is mostly pool gap — expert route is rural
Greece/Turkey, algorithm pool is cities. Do not tune utility to fix
a catalog problem; expand pool or score city-only expert subset.

## Verdict
Overlap is significant where pool and corridor are right (Asia mean
J=0.65, Bangkok 1.00 at λ80, Seoul/Beijing 0.71–0.80) and poor where
Europe pool lacks corridor constraint and rural stops (J=0.39).
Residuals already informative: 3 credible reveals, errors with named
mechanisms (corridor, hijack, day-trip credit), none mysterious.
Next: corridor constraint in Europe, pool expansion for expert-only
stops, λ re-anchor then re-run; corpus extraction per ML plan Method 1
to replace hand-built consensus sets; nights-share metric.
Falsifier: if tuned λ + corridor does not lift Europe J toward Asia's
0.65, utility form — not pool — is the binding problem.
