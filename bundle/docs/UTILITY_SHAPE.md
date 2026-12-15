# Utility Function — Current Shape (Dec 14, 2026)

## Implemented / tested
Value = λ[ Σ Aᵢ·f(nᵢ) + B·extra stops ] − cost − $20·door-to-door hrs − $40·hops
- Aᵢ = 10·Food^.35·Beach^.25·Sights^.40 (Cobb–Douglas quality)
- f: exponential satiation A(1−exp(−n/τᵢ)) best (46/70); power n^.55 (38);
  linear rejected 5/5 (18)
- λ = $80/util default, slider $40–160; λ→0 = lowest-total toggle
- DP shortest path, marginal = re-optimized total-with − total-without
- Evidence: $20/hr friction, concave form, variety. Guesses: exponents, B, λ.

## Known calibration failures (five-trip + 66-pair matrix)
- Over-extension: 5 stops/14n vs human 3–4; anchors floor-pinned 97%
- λ breakpoints below $40 when extension hotels undercut anchors
- Cheap-city gravity (Prague 9n); inland Aᵢ beach distortion; no day-trip arcs
- Cost delta chained vs two-city: median +3%, max +15.4% (66 pairs, modeled)

## Proposed v2 (research-backed, not yet implemented)
Value = λ[ Σ Aᵢ·τᵢ(1−exp(−nᵢ/τᵢ)) + Σ Bₖ + route-prior ] − cost
        − $20·hrs − $100·hops,  pace control separate
- Aᵢ level: excursion latent quality z-scored vs platform×reviewer-origin×
  category pool, Bayesian-shrunk; renormalize over available characteristics
- τᵢ capacity: τ_min + β·log(1+N_eff), N_eff = diversity-weighted tail depth
  of high-z excursions (count, not population); τ≈2.5 small, 4 mid, 6 deep
- Bₖ diminishing variety bonus stop 2>3>4; μ $40→$100; anchor-depth term
- Day-trip arcs (Bratislava, Malmö); established-route prior bonus
- Pace dial: slow travel = fewer stops/longer stays preference, NOT τ inflation
  (deep city optimal 4n/14n, 6n/21n, 8n/28n at λ80; 7–10n = pace/basecamp)
- Anchor in intuition, tune to match, validate vs published itineraries;
  τ must beat log-population baseline or drop. ML plan: ML_UTILITY_PLAN.md
