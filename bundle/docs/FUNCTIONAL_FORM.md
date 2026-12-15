# Functional form analysis — utility v2

Jacob, Dec 15, 2026 00:00 EST. Companions: UTILITY_SHAPE.md (v2 proposal),
UTILITY_FUNCTION.md (v1 calibration), CITY_QUALITY_ZSCORE.md (Aᵢ, τᵢ inputs),
STAY_CAP.md (marginal nights, τ≈2.5/4/6), COMBINATORICS_SOLVER.md (DP).

## 0. The object

```
V(n, S) = λ·[ Σ_{i∈S} Aᵢ·τᵢ·(1 − e^(−nᵢ/τᵢ)) + Σₖ Bₖ + R(S) ]
          − C(n,S) − φ·H(S) − μ·hops(S)
```
nᵢ nights in city i, S stop set/order, Aᵢ quality level, τᵢ capacity,
Bₖ diminishing variety bonus for k-th extra stop, R route prior,
C cash cost, φ=$20/hr, μ=$100/hop (v2), λ=$80/util slider $40–160.
Constraints: Σnᵢ = N (trip length), nᵢ ≥ floor or nᵢ = 0, |S| ≤ stop cap.

**Normalization warning (load-bearing).** Three conventions circulate in our
files and they are *not* the same function:
(a) v1 power: A·n^α; (b) STAY_CAP normalized exp: A·(1−e^(−n/τ))/(1−e^(−1/τ)),
first-night marginal exactly A utils, asymptote A/(1−e^(−1/τ)) ≈ A(τ+½);
(c) UTILITY_SHAPE v2: A·τ·(1−e^(−n/τ)), asymptote Aτ, first-night marginal
Aτ(1−e^(−1/τ)) ≈ A(1−1/2τ). (b)≈(c) up to ~8% at τ=6, but both differ
from (a) in *level*: a 3n mid city (A=8.5, τ=4) is 13.7 utils under (a),
≈18.7 under (c) incl. B. Switching forms without rescaling λ silently
moves every breakpoint down ~25% — one mechanical cause of the
"breakpoints below $40" failure. **Rule: any form change re-anchors λ so a
reference itinerary (e.g. Lisbon 4n) keeps its dollar value.**

## 1. Candidate satiation forms g(n; A, τ)

| Form | g(n) | g′(n) | g″/g′ | Asymptote | g′(0) |
|---|---|---|---|---|---|
| Exponential | Aτ(1−e^(−n/τ)) | A·e^(−n/τ) | −1/τ const | Aτ | A (finite) |
| Power | A·n^α, α=.55 | αA·n^(α−1) | (α−1)/n | ∞ | ∞ |
| Log | Aτ·ln(1+n/τ) | A/(1+n/τ) | −1/(τ+n) | ∞ (slow) | A (finite) |
| Linear | A·n | A | 0 | ∞ | A |
| Cobb–Douglas across cities | Πᵢ nᵢ^(wᵢ) | wᵢU/nᵢ | −1/nᵢ | ∞ | ∞ |

Discrete marginal of night n (exp): Δgₙ = Aτ·e^(−(n−1)/τ)(1−e^(−1/τ)),
so **Δgₙ₊₁/Δgₙ = e^(−1/τ), constant**: 0.67 (τ=2.5), 0.78 (τ=4), 0.85 (τ=6).
Power's ratio ((n+1)/n)^(α−1) *rises* toward 1 (0.83 at n=2, 0.90 at n=4,
0.94 at n=7 for α=.55): power satiates fast early, then barely at all —
exactly the cheap-city-gravity tail (Prague 9n) seen in the matrix.
Log is intermediate. **This ratio profile is the whole functional-form
question**, and it is directly testable (§7).

### Inada conditions — why exp/log, not power/CD
Power and Cobb–Douglas have g′(0)=∞: every city with Aᵢ>0 optimally gets
>0 nights, so exclusion must be imposed by floors/min-stay/stop-cap —
constraints doing the utility's job (anchor floor-pinning 97% is this
symptom in reverse). Exponential/log have finite g′(0)=A: a city enters
iff λA > hotel + shadow price + amortized hop cost. Corner solutions are
*endogenous*, which is what a stop-selection model needs. This, not the
46-vs-38 scorecard, is the principled reason exp won.

### Homogeneity / scaling
Power is homogeneous degree α: doubling all nights multiplies utility by
2^α regardless of level — no satiation ceiling, λ breakpoints scale
mechanically with trip length. Exp is non-homogeneous with ceiling Aτ:
total trip utility is bounded, so longer trips *must* add stops or accept
near-zero marginal nights — matches STAY_CAP (deep city ≈ trip/3.5).
Log is unbounded but slower than any power. CD across cities is homogeneous
degree Σwᵢ and, worse, multiplicative: U=0 if any nᵢ=0, so it cannot
represent stop choice at all without a Stone-Geary shift (§8).

### Cobb–Douglas where it belongs: quality, not nights
Aᵢ = 10·Food^.35·Beach^.25·Sights^.40 is CD over *characteristics*:
ln Aᵢ = ln10 + Σ β_c ln x_c, β_c = elasticity of quality wrt characteristic
c, MRS between characteristics = (β_c/x_c)/(β_d/x_d). CD imposes unit
elasticity of substitution between food/beach/sights — a strong, testable
restriction (§8 CES). Exponents sum to 1.0 (constant returns in
characteristics); renormalizing over available characteristics (inland
fix) breaks that sum deliberately — fine, but then Aᵢ levels aren't
comparable across renormalized/non-renormalized cities without re-anchoring.

## 2. Marginals, MRS, elasticities

Continuous relaxation, interior optimum with night shadow price ν
(Lagrange on Σnᵢ=N) and hotel price pᵢ:

```
FOC:   λ·Aᵢ·e^(−nᵢ/τᵢ) = pᵢ + ν        (marginal WTP = marginal cash+opportunity cost)
nᵢ*  = τᵢ · ln( λAᵢ / (pᵢ+ν) ),   if λAᵢ > pᵢ+ν, else 0
MRS night i vs night j  = [Aᵢe^(−nᵢ/τᵢ)] / [Aⱼe^(−nⱼ/τⱼ)]   (= (pᵢ+ν)/(pⱼ+ν) at optimum)
WTP for marginal night  = λ·Aᵢ·e^(−nᵢ/τᵢ)  dollars
Elasticity of g wrt n   = n·g′/g = (n/τ)/(e^(n/τ)−1): 0.58 at n=τ, 0.31 at n=2τ
```

Note nᵢ* is **logarithmic in λ, Aᵢ, prices and linear in τᵢ**. Doubling λ
adds τᵢ·ln2 ≈ 0.69τᵢ nights (deep city +4.2n at fixed ν; in equilibrium ν
rises and absorbs much of it — the slider mostly reallocates, it does not
inflate all stays). τ is the only parameter that scales stay length
proportionally; that is why τ mismeasurement (STAY_CAP τ=6 vs 9.7) is the
highest-stakes calibration error.

## 3. Sensitivity of optimal nights (computed, λ=80, ν=$150)

n* from FOC; elasticities ε_x = (x/n*)·∂n*/∂x. ∂n*/∂λ=τ/λ, ∂n*/∂τ=n*/τ,
∂n*/∂p=−τ/(p+ν), ∂n*/∂A=τ/A.

| City | A, τ, p | n* | ε_λ = ε_A = τ/n* | ε_τ | ε_p |
|---|---|---|---|---|---|
| Small | 7.0, 2.5, $110 | 1.9 | 1.30 | 1.00 | −0.55 |
| Mid | 8.5, 4.0, $160 | 3.1 | 1.27 | 1.00 | −0.66 |
| Deep expensive | 9.5, 6.0, $220 | 4.3 | 1.39 | 1.00 | −0.83 |
| Deep cheaper | 9.5, 7.0, $180 | 5.8 | 1.20 | 1.00 | −0.65 |

Reading: optimal nights are *elastic* in λ and A (ε≈1.3 — a 10% quality
overstatement buys 13% more nights, before ν adjustment), unit-elastic in
τ by construction, and inelastic-but-large in hotel price. In full
equilibrium (fixed N) these are *relative* effects: raising one city's A
steals nights via ν. Discrete version: nights move in steps, so realized
sensitivity is zero almost everywhere and jumps at breakpoints — report
breakpoints, not derivatives, in UI copy.

**μ and B act only on the extensive margin.** Neither enters the FOC for
nᵢ given S; they decide stop inclusion. Extension k enters iff
λ·[g(n_ext)+Bₖ] > ΔC + φΔH + μ + ν·n_ext (nights taken from incumbents).
Breakpoint λ* = (ΔC+φΔH+μ+ν·n_ext)/(g+Bₖ): for a 3n mid extension
(g+B≈18.7 utils, form (c)), λ* = $32/$48/$56 at net cost deltas
$600/$900/$1,050 — vs v1 power form where the same extension is ~14.9
utils and λ* is ~25% higher. Diminishing Bₖ and μ=$100 raise λ* for
stops 4–5 specifically, which is the targeted fix for over-extension;
raising μ alone also penalizes *good* first extensions. ∂λ*/∂μ = 1/(g+B)
≈ $0.05/util per $1 of μ: μ $40→$100 moves λ* only ~$3 — **μ is a weak
lever; Bₖ shape and ν (opportunity cost of nights) do the real work.**
If v2 still over-extends, cut B₃/B₄ toward 0 before touching μ again.

## 4. Concavity, submodularity, DP implications

- g concave (g″<0) each city; V separable across cities ⇒ Hessian diagonal
  negative semidefinite, cross-partials ∂²V/∂nᵢ∂nⱼ = 0. Cities are
  neither complements nor substitutes *in utility*; all substitution is
  through Σnᵢ=N and cost. Route prior R(S) and Bₖ are the only
  nonseparable terms — they break pure separability deliberately
  (complementarity of established sequences).
- Set function: utility over stops with concave per-city returns +
  diminishing Bₖ is **submodular** in S (marginal value of a stop falls as
  S grows, since its nights come from increasingly valuable incumbents via
  ν). Submodular maximization under cardinality ⇒ greedy is (1−1/e)-
  optimal *if* costs were uniform — they aren't (directional hops), so DP
  over the time-expanded DAG remains the exact method; submodularity
  justifies beam pruning and explains why greedy looked almost-right.
- For fixed S and order, concave separable allocation over integer nights
  is solvable by marginal-gain greedy (each next night to highest Δg−p)
  — no DP needed for the intensive margin; DP earns its keep on order,
  dates, directional fares, credits. Concavity also ⇒ local optima in
  n-space are global; nonconvexity lives only in S/order/dates (fixed
  hop costs μ, min-stay floors). Floors nᵢ≥3 reintroduce nonconcavity —
  another reason to prefer endogenous corners (finite g′(0)) over floors.

## 5. Identification — what choice data can and cannot pin down

V is in dollars; choices identify V up to the noise scale of the choice
model (logit scale σ). Consequences:

1. **λ and A are not separately identified**: only products λAᵢ (and λBₖ,
   λR) enter. Doubling all A and halving λ is observationally identical.
   Normalization required: fix A scale (A∈[0,10] via z-score mapping, as
   designed) *or* fix λ=80 and let A absorb — but then the slider's meaning
   drifts with every A recalibration. Keep A anchored to the z-score
   distribution (CITY_QUALITY_ZSCORE) and treat λ as the free preference
   parameter; that is the only way "λ=$80" means anything across versions.
2. **τ is identified from curvature**: ratio of successive marginal WTPs
   e^(−1/τ) is scale-free. Nights allocations across cities with different
   pᵢ/ν trace it out. τ vs A tradeoff: a city can look deep (high τ) or
   just good (high A) in short stays; they separate only at n≥4–5
   (A shifts level, τ shifts decay). Published-itinerary fit must include
   long stays or τ is weakly identified — STAY_CAP falsifier stands.
3. **Bₖ vs μ vs φ**: all three price stop inclusion; separately identified
   only by variation in hops/hours holding stops fixed (day-trip arcs and
   rail-vs-fly pairs provide it). Otherwise report the composite
   stop cost μ+φΔH−λBₖ.
4. **Quality exponents β_c** identified from characteristic-mix variation
   across chosen cities; collinear with A level if shelves never vary.
   Shelf presets (food-first etc.) are user-set β, not estimates — fine.
5. **Pace dial** must enter as stop-cap or Bₖ scaling, *not* τ: if pace
   scales τ it is unidentified against city depth and contaminates the
   τ-vs-population validation.

## 6. What the form assumes (and where it will be wrong)

- **Separability**: no fatigue/interaction across cities (Kyoto evidence
  says category fatigue exists within trip; a beach city after a beach
  city should satiate faster). Fix if needed: characteristic-level
  satiation, g over accumulated characteristic exposure, not per-city n.
- **Constant decay ratio**: exp says night 8→9 loses the same % as 2→3.
  If real satiation is S-shaped (arrival day wasted, peak day 2–3, then
  decay), exp misallocates short stays. Gamma-CDF satiation (Kyoto) is
  the S-shaped alternative.
- **No within-stay dynamics**: weekends, events, weather, jet lag ignored;
  nᵢ is a count, not a schedule. DP dates partially compensate.
- **Risk neutrality in dollars**: V linear in cost; no budget curvature.
  A user with hard budget B needs constraint, not bigger λ sensitivity.
- **Aᵢ, τᵢ static**: seasonality (beach τ in winter) unmodeled.

## 7. Misspecification tests (runnable on corpus/choice logs)

1. **Decay-ratio test**: estimate marginal WTP by night index from
   allocations; exp predicts constant ratio, power rising ratio, log
   ratio τ/(τ+n). Nonparametric Δ̂ₙ sequence discriminates directly.
2. **Box–Cox nesting**: g(n)=A·[(1+n/τ)^(1−ρ)−1]/(1−ρ) nests log (ρ=1),
   power-like (ρ<1), and approximates exp as ρ large with rescaling;
   estimate ρ, test restrictions. One parameter replaces form debates.
3. **Inada/corner test**: share of zero-night candidate cities vs
   λA−(p+ν) sign; power form predicts no true corners.
4. **Separability test**: does a second beach city's take-up fall after a
   beach anchor, holding A,τ,cost fixed? Rejection ⇒ characteristic
   satiation.
5. **CD restriction**: CES quality (§8), test σ=1.
6. **Breakpoint calibration**: predicted λ* distribution vs slider resting
   points / extension take-up (UTILITY_FUNCTION falsifiers, now with
   form-(c) rescaling accounted).

## 8. Alternative forms worth one experiment each

- **CES quality**: Aᵢ = 10·[Σ β_c x_c^((σ−1)/σ)]^(σ/(σ−1)); σ→1 is CD,
  σ>1 characteristics substitute (great food compensates no beach),
  σ<1 complements (beach trip needs beach *and* food). Shelf presets
  become β shifts; σ is estimable and probably <1 for beach, >1 for
  sights/food. Inland renormalization is the σ→∞ limit done by hand.
- **Stone–Geary nights**: g = Aτ(1−e^(−(n−γ)/τ)) for n>γ, γ≈1
  subsistence night (arrival/settling). Kills the absurd 1-night stop
  endogenously instead of min-stay rules; γ identified from min observed
  stays. Also the honest way to do CD-across-cities if ever wanted:
  Π(nᵢ−γᵢ)^wᵢ.
- **Nested satiation**: characteristic-level exp satiation inside city
  quality — U = Σ_c β_c·τ_c(1−e^(−E_c/τ_c)), E_c = Σᵢ x_ic·nᵢ exposure.
  Subsumes separability failure and variety bonus (new city = fresh
  characteristic mix); Bₖ may become redundant. Most promising v3;
  cost: DP state must carry exposure vector (beam/Pareto labels).
- **MDCEV / translated log**: econometric standard for time allocation
  with corners (Bhat): U=Σ (α/γ)·ln(1+γ·nᵢ)·exp(βXᵢ). Log-family,
  estimable on itinerary corpus directly; use as estimation form even if
  exp stays the product form, and compare implied decay ratios.

## 9. Bottom line

Exponential satiation is defensible on principle (finite g′(0) ⇒ endogenous
stop choice; bounded total ⇒ trip-length scaling; constant decay ratio is
falsifiable), not just scorecard. Its three real risks: (1) normalization
drift moving λ breakpoints silently — anchor A, rescale λ on form change;
(2) τ weakly identified without long-stay data — unit elasticity means τ
error passes 1:1 into nights; (3) separability — characteristic fatigue
is the known missing term and nested satiation is the v3 candidate.
μ is a weak lever ($60 of μ ≈ $3 of λ*); Bₖ shape and night opportunity
cost ν govern stop count. Power/log/CD-across-cities fail on Inada or
multiplicativity regardless of fit.
