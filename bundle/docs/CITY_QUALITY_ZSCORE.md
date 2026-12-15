# City quality index — z-scores, cultural rating calibration, tail depth

Jacob, Dec 14, 2026 23:53 EST: city rankings from quality, not just variety;
quality as a function of highly-rated excursions/things to do; cultural rating
differences (Asian countries different mean/median ratings) need adjustment;
z-score each excursion against its city average and rank cities by count/depth
of high-z attractions.

Companions: UTILITY_FUNCTION.md (Aᵢ, λ, concave nights), ML_UTILITY_PLAN.md
(route prior, excursion-count capacity), COMBINATORICS_SOLVER.md.

## Verdict up front

Jacob's instinct is right and the naive version of it is wrong in an
interesting way. **Within-city z-scores alone cannot rank cities**: by
construction every city has mean z = 0 and the same share of attractions above
z = 1 if distributions have the same shape, so a mediocre city and Tokyo look
identical. Z-scoring erases exactly the between-city level difference we want
to measure. What z-scores *do* fix is scale compression — a 3.5 where 3.5 is
the top 3% (Tabelog) versus a 4.5 where 4.5 is Tuesday (Google US).

The fix is a **two-level model**:

1. **Level (absolute quality):** each excursion gets a latent quality score on
   a common scale, calibrated across platform × reviewer-origin × category —
   *not* demeaned by city.
2. **Tail depth (capacity):** the city is scored by how many excursions clear
   a high absolute bar, and by how much — a soft count of the upper tail.
   This is Jacob's "large number of high-z attractions," with the z computed
   against a *reference* distribution (same platform/category, calibrated),
   not against the city's own mean.

Level feeds Aᵢ (quality per night); tail depth feeds capacity kᵢ/τᵢ (how
slowly nights satiate). That separation is the whole design: Paris can have
high level *and* deep tail; a one-icon city (high level, shallow tail) should
win 2 nights and lose the 5th.

## 1. Evidence: rating scales are not comparable raw

### 1.1 Response style differs by culture — but not as one "Asia effect"
- Chen, Lee & Stevenson (1995, Psychological Science): Japanese and Taiwanese
  students used scale midpoints more; US students used extremes more;
  individualism predicted extreme responding within every group. Effects were
  small and "generally did not alter cross-cultural comparisons of item means"
  — a warning against overcorrecting.
  https://b2cd5e.claudeassets.com/20220607061922/https://escholarship.org/content/qt1b00n182/qt1b00n182.pdf?t=nqcr5a
- The literature is genuinely contradictory: Confucian-modesty accounts
  predict midpoint responding in East Asia, other studies find extreme
  response style; item type (judging a specific case vs a general statement)
  reconciles part of it (Culpepper 2024). Excursion ratings are specific-case
  judgments — the idiographic case where midpoint/modesty patterns appear.
  http://stslpress.org/static/upload/JournalArticle/RES-V4N3-p36.pdf?version=1.0.0
- Online reviews specifically: Chinese restaurant reviewers expressed *more*
  extreme ratings (more 1-stars) than US and Japanese reviewers (Wan et al.
  2023, J. Electronic Commerce Research) — "Far Eastern cultures are not
  homogeneous." A single Asia adjustment factor would be wrong-signed for
  China. Calibrate per country/platform from data, never from a stereotype
  prior. http://jecr.org/sites/default/files/2023vol24no3_Paper3.pdf
- Indian Mechanical Turk workers rated identical products higher than US
  workers across item types (Wang et al., Chinese CHI 2015) — level shifts
  exist in user-generated ratings, direction varies by country.
  https://prosocialcomputing.com/assets/pdf/publications/wang-CHINESECHI-ratings.pdf
- Hotel ratings (545k reviews, 27k hotels, Booking.com; Research Square
  preprint, treat as provisional): English-speaking/Israeli reviewers higher
  mean, narrower range (8.66 ± 1.46); predominantly Muslim countries lower
  mean, wider range (7.96 ± 1.79); Europe/Asia between. Individualism and
  long-term orientation were the strongest cultural correlates. Note both
  mean *and variance* differ — z-scoring handles variance, level shift needs
  the calibration term. https://www.researchsquare.com/article/rs-5667486/latest.pdf
- Tabelog is the extreme existence proof: 3.5 ≈ top 3% of Japanese
  restaurants, 4.0+ ≈ top 0.07%, most places 3.0–3.2, reviewer-experience
  weighted. Same restaurant, Google 4.5 / Tabelog 3.5 is normal. Raw-star
  comparison across platforms is meaningless; percentile/z within platform
  is meaningful. https://tabedog.com/blog/how-to-read-tabelog-scores

### 1.2 The reviewer, not the destination, carries the culture
- TripAdvisor evidence: reviewers from less individualistic countries conform
  more to displayed average ratings (+0.5 displayed stars → +0.1 own stars at
  the least-individualistic end, ~0 at the most) — herding strength is a
  reviewer-origin property (Chaves 2023). Cultural/geographic distance from
  the destination also increases herding (Xue et al. 2020, 381k TripAdvisor
  hotel reviews). https://cayruachaves.github.io/files/job-market-paper.pdf
  https://libres.uncg.edu/ir/uncg/f/V_Taras_Understanding_2020.pdf
- Design consequence: the calibration cell is **platform × reviewer origin
  (or review language as proxy) × category**, not destination country.
  Tokyo attractions rated mostly by international tourists on Google are on
  a tourist scale; rated by locals on Tabelog, a local scale. Destination-
  country demeaning would "correct" Tokyo Google ratings for a bias its
  reviewers don't have. Where reviewer origin is unavailable, language mix
  and platform are the observable proxies; destination country enters only
  through them.

### 1.3 Selection bias dominates the mean anyway
- Voluntary reviews are J-shaped (mostly 5★, some 1★, thin middle) from
  acquisition bias (people who expect to like it go) + underreporting bias
  (moderate experiences don't get reviewed); the mean is a biased quality
  estimator (Hu, Pavlou & Zhang, MIS Quarterly 2017; CACM summary).
  https://aisel.aisnet.org/misq/vol41/iss2/8/
  https://cacm.acm.org/research/overcoming-the-j-shaped-distribution-of-product-reviews/
- Consequence: use the *upper tail and volume*, not the mean. For excursions
  the question "how many genuinely excellent things are here" is a tail
  question, and the tail is where selection bias is most comparable across
  cities (everyone's delighted reviewers show up).

### 1.4 The measurement literature's answer: model the thresholds
- Cross-cultural comparability fails when groups map the same latent state
  to different scale points (differential item functioning / measurement
  invariance). The standard fixes are anchoring vignettes (common reference
  items rated by everyone) and IRT models with group-specific thresholds.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC10536699/
- Our anchoring vignettes are **overlap items**: the same attraction rated
  on multiple platforms/languages, global chains, and internationally
  famous sights rated by every origin group. They identify each cell's
  level/scale shift. Without overlap, calibration is unidentified and any
  "correction" is just an assumption — label it as such.

## 2. Normalization methods compared

| Method | Fixes | Breaks / pitfall | Use |
|---|---|---|---|
| Raw mean stars | nothing | platform/culture/selection all confounded | never across cells |
| Within-city z | scale compression | erases city level; every city identical by construction | excursion ranking *inside* a city only |
| Within-country z | country level+scale | erases country quality differences (Japan food really is better); reviewer≠destination | no |
| Within platform×category percentile | scale, monotone-invariant | erases level if applied per city; fine if reference is global pool | excursion score input |
| Bayesian shrinkage by review count (IMDb WR = (v/(v+m))R + (m/(v+m))C) | small-sample noise | shrinks toward cell mean — must shrink toward calibrated cell mean, not global | always, before anything |
| Rating × log(volume) | popularity/quality blend | tourist-trap gravity; volume = marketing + foot traffic | capped, separate term |
| Two-level latent model (§3) | level + scale + tail separately | needs overlap items / reviewer metadata | the design |

## 3. The design

### 3.1 Excursion latent quality (level)
For excursion j in category c, platform p, reviewer-origin mix o:

```
shrunk rating   R̃_j = (v_j·R_j + m·C_{p,c}) / (v_j + m),   m ≈ 50–200 by category
calibrated z    s_j  = (R̃_j − μ_{p,o,c}) / σ_{p,o,c}
```

- μ, σ estimated from the platform×origin×category reference pool (all
  cities), with partial pooling: small cells shrink toward platform×category,
  then platform. This is Jacob's z-score with the reference moved from
  "this city" to "comparable excursions rated by comparable reviewers" —
  preserving between-city level while removing scale compression.
- Where the same excursion appears on ≥2 platforms/languages, estimate cell
  offsets (μ shifts) from overlaps (anchoring); where no overlap exists,
  offsets are priors with wide uncertainty, flagged in the score.
- Recency-weight reviews (TripAdvisor Popularity Index does quality ×
  quantity × recency; UTILITY_FUNCTION §1.4). Dedupe the same attraction
  across platforms before counting tail depth — one cathedral, one slot.
- Volume enters only as confidence (shrinkage weight) plus a capped
  popularity term log(1+v) with small weight; never let foot traffic
  masquerade as quality.

### 3.2 City tail depth (capacity)
Sort calibrated s_j descending. Soft count above a high bar, discounted:

```
N_eff(city) = Σ_j w_j · logistic((s_j − s*)/0.25),   s* ≈ +1.0 (top ~16% of reference)
D(city)     = Σ_j w_j · softplus(s_j − s*)            (depth: how far above the bar)
```
w_j = confidence from review count/recency, category-diversity weight
(second cathedral counts less than first beach — entropy bonus across
food/sights/beach/nature/nightlife categories, echoing Lancaster
characteristics). Absolute counts, **not per-capita**: utility cares how
many great days the city can fill, not greatness per resident. City
boundary definition must be fixed (metro vs municipal) or sprawl games it.

### 3.3 Feeding Aᵢ and kᵢ
- **Aᵢ (level):** per characteristic (food/beach/sights), A-component =
  percentile of city's top-quartile calibrated s in that category across
  all cities, mapped 0–1, then existing Cobb–Douglas
  Aᵢ = 10·Food^.35·Beach^.25·Sights^.40. Inland renormalization from the
  five-trip scorecard still applies (renormalize exponents over available
  characteristics; Budapest thermal baths are not a beach).
- **kᵢ/τᵢ (capacity):** τᵢ = τ_min + β·log(1 + N_eff,i), calibrated so
  N_eff ≈ 5 → τ ≈ 2.5n (one-icon city), N_eff ≈ 15 → τ ≈ 4n,
  N_eff ≈ 40+ (Tokyo/NYC/Hong Kong) → τ ≈ 6n+. Exponential satiation
  Aᵢ(1−exp(−n/τᵢ)) then gives Jacob's 4–5n soft cap endogenously for
  typical cities and lets deep cities hold value longer — excursion count,
  not population, as he specified Dec 14 23:40 EST.
- Uncertainty: cities with thin platform coverage get wide intervals on
  Aᵢ/τᵢ and a gap label, not a point score (truth-only rule).

### 3.4 Worked intuition (illustrative numbers, not data)
A Tokyo restaurant at Tabelog 3.6: reference μ≈3.1, σ≈0.25 → s≈+2.0,
elite. An Omaha restaurant at Google 4.6: μ≈4.3, σ≈0.35 → s≈+0.86, good
not elite. Raw stars rank Omaha higher; calibrated z reverses it, correctly.
But Tokyo's *city* score doesn't come from demeaning Tokyo — it comes from
having hundreds of s>+1 excursions (deep tail → large τ) versus Omaha's
handful (shallow tail → small τ), even if Omaha's best place is excellent.

## 4. Pitfalls checklist
1. Within-city/country demeaning erases the signal (§Verdict). Reference
   pool is global per platform×origin×category.
2. Reviewer origin ≠ destination; tourist-rated and local-rated scales
   coexist in one city. Language mix is the practical proxy.
3. No single "Asia adjustment": China extreme-responds, Japan midpoint-
   responds, India level-shifts up. Estimate cells from data + overlaps.
4. Overcorrection: Chen et al. effects were small on item means. Shrink
   calibration offsets toward zero (partial pooling); report sensitivity
   with offsets zeroed.
5. Platform coverage bias: cities/platforms with more listings win tail
   counts mechanically. Normalize by coverage audit (listings per city per
   platform), cap per-category contribution, dedupe cross-platform.
6. Tourist-trap volume: capped log volume, quality bar absolute.
7. Fake/incentivized reviews: recency + distribution-shape screens
   (J-shape deviation), verified-visit platforms weighted up.
8. Category mix: a city of 50 great restaurants and nothing else is not
   deep for a 5-day stay; diversity weighting (§3.2).
9. Seasonality: beach tail depth is summer-conditional; τᵢ by season
   where data allows, labeled otherwise.

## 5. Validation
- **Itinerary nights:** predicted τᵢ / optimal nights vs published
  itinerary allocations (ML_UTILITY_PLAN Method 1 corpus). Spearman +
  calibration error; beat population-size and raw-count baselines.
- **Established rankings:** rank correlation with expert lists (e.g.
  Tabelog Hyakumeiten density for food, UNESCO counts for sights) —
  agreement expected, identity not required; investigate big disagreements
  by hand.
- **Holdout platforms:** fit calibration on one platform, predict excursion
  ranks on another via overlap items; offset estimates must transfer.
- **Ablations:** raw stars vs within-city z vs two-level, on the five-trip
  utility scorecard + Europe matrix. Two-level must reduce anchor-floor
  pinning and cheap-city gravity, else it isn't earning complexity.
- **Falsifiers:** if τᵢ from N_eff doesn't predict itinerary nights better
  than log(population), drop it; if calibration offsets are ~0 everywhere
  (Chen et al. small-effects world), simplify to platform×category
  percentiles and say so.

## 6. Implementation tiers
1. **MVP (aggregate data only):** per platform×category reference μ/σ,
   shrinkage m=100, s_j, N_eff/D per city, Aᵢ/τᵢ mapping above. No
   reviewer-origin cells; language of listing as crude proxy where free.
2. **V2:** reviewer-origin/language cells + overlap-anchored offsets,
   partial pooling, uncertainty intervals.
3. **V3:** full hierarchical ordinal model (group thresholds, IRT-style)
   if review-level data ever licenses it; choice-logging recalibration
   per ML_UTILITY_PLAN Method 4.

Evidence vs guess: response-style differences, J-shape selection, Tabelog
compression, herding-by-origin — evidence. s*=+1.0 bar, τ mapping constants,
diversity weights, m — calibrated guesses with falsifiers above.
