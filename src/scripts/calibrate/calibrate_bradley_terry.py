#!/usr/bin/env python3
"""
Utility v3 Pairwise Bradley-Terry Discrete-Choice Calibration CLI.
Pure Python 3.12 stdlib implementation (zero numpy/scipy required).

Subcommands:
  generate-pairs  Generate 150-250 near-boundary A/B itinerary pairs across 6/10/14-night archetypes
  collect         Interactive blind A/B terminal choice collection session
  fit             Monotone L2-regularized Bradley-Terry logistic regression with sign bounds,
                  directly identified dollar WTP_j = theta_j / (-theta_cost),
                  200-sample bootstrap 90% CIs, and 5-fold CV over exponential/mdcev_log/weibull
  smoke-test      Deterministic synthetic oracle test verifying WTP recovery <= 15% and
                  out-of-sample log-loss < 0.45
"""
from __future__ import annotations

import argparse
import json
import math
import pathlib
import random
import sys
from typing import Any

FEATURE_NAMES: tuple[str, ...] = (
    "cost",
    "food",
    "sights",
    "beach",
    "amenity",
    "contrast",
    "friction",
)

# Sign constraints:
#   theta_cost <= -1e-4, theta_food >= 0, theta_sights >= 0, theta_beach >= 0,
#   theta_amenity >= 0, theta_contrast >= 0, theta_friction <= 0
THETA_BOUNDS: tuple[tuple[float, float], ...] = (
    (-math.inf, -1e-4),  # cost
    (0.0, math.inf),     # food
    (0.0, math.inf),     # sights
    (0.0, math.inf),     # beach
    (0.0, math.inf),     # amenity
    (0.0, math.inf),     # contrast
    (-math.inf, 0.0),    # friction
)

STREAM_TAU_MULT = {
    "food": 1.45,
    "sights": 0.90,
    "beach": 1.15,
}

ARCHETYPE_AMENITY_MULT = {
    "resort": 1.45,
    "urban_culinary": 0.85,
    "cultural": 0.85,
    "nature": 0.70,
}

CURVE_NAMES: tuple[str, ...] = ("exponential", "mdcev_log", "weibull")

ARCHETYPE_CITY_POOL: tuple[dict[str, Any], ...] = (
    {"id": "kyoto", "name": "Kyoto", "food": 9.8, "sights": 9.4, "beach": 0.0, "tau": 3.8, "cuisine": "japanese", "archetype": "urban_culinary", "tz": 9},
    {"id": "bologna", "name": "Bologna", "food": 9.7, "sights": 8.0, "beach": 0.0, "tau": 3.0, "cuisine": "italian", "archetype": "urban_culinary", "tz": 1},
    {"id": "lyon", "name": "Lyon", "food": 9.5, "sights": 7.8, "beach": 0.0, "tau": 2.9, "cuisine": "french", "archetype": "urban_culinary", "tz": 1},
    {"id": "lisbon", "name": "Lisbon", "food": 8.8, "sights": 8.5, "beach": 4.8, "tau": 3.5, "cuisine": "portuguese", "archetype": "urban_culinary", "tz": 0},
    {"id": "athens", "name": "Athens", "food": 8.4, "sights": 9.2, "beach": 5.5, "tau": 3.2, "cuisine": "greek", "archetype": "cultural", "tz": 2},
    {"id": "amalfi", "name": "Amalfi Coast", "food": 8.5, "sights": 8.2, "beach": 9.1, "tau": 3.0, "cuisine": "italian", "archetype": "resort", "tz": 1},
    {"id": "santorini", "name": "Santorini", "food": 7.6, "sights": 8.6, "beach": 8.8, "tau": 2.6, "cuisine": "greek", "archetype": "resort", "tz": 2},
    {"id": "mallorca", "name": "Mallorca", "food": 7.8, "sights": 7.4, "beach": 9.2, "tau": 3.4, "cuisine": "spanish", "archetype": "resort", "tz": 1},
    {"id": "cdmx", "name": "Mexico City", "food": 9.6, "sights": 8.9, "beach": 0.0, "tau": 4.0, "cuisine": "mexican", "archetype": "urban_culinary", "tz": -6},
    {"id": "oaxaca", "name": "Oaxaca", "food": 9.5, "sights": 8.1, "beach": 0.0, "tau": 3.1, "cuisine": "mexican", "archetype": "cultural", "tz": -6},
    {"id": "banff", "name": "Banff", "food": 6.4, "sights": 8.8, "beach": 6.0, "tau": 3.2, "cuisine": "canadian", "archetype": "nature", "tz": -7},
    {"id": "tokyo", "name": "Tokyo", "food": 9.9, "sights": 9.5, "beach": 0.0, "tau": 4.6, "cuisine": "japanese", "archetype": "urban_culinary", "tz": 9},
)


def sigmoid(x: float) -> float:
    if x >= 35.0:
        return 1.0
    if x <= -35.0:
        return 0.0
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    ex = math.exp(x)
    return ex / (1.0 + ex)


def log1p_exp(x: float) -> float:
    if x > 35.0:
        return x
    if x < -35.0:
        return math.exp(x)
    return math.log1p(math.exp(x))


def compute_stream_utility(
    score: float,
    tau_eff: float,
    nights: int,
    curve: str = "exponential",
    weibull_shape: float = 1.35,
) -> float:
    if nights <= 0 or tau_eff <= 0.0 or score <= 0.0:
        return 0.0
    if curve == "mdcev_log":
        return score * tau_eff * math.log((nights / tau_eff) + 1.0)
    if curve == "weibull":
        raw_sum = 0.0
        for k in range(1, nights + 1):
            x = k / tau_eff
            raw_sum += (x ** (weibull_shape - 1.0)) * math.exp(-(x ** weibull_shape))
        anchor_w3 = 0.0
        for k in range(1, 4):
            x = k / tau_eff
            anchor_w3 += (x ** (weibull_shape - 1.0)) * math.exp(-(x ** weibull_shape))
        if anchor_w3 <= 0.0:
            return 0.0
        anchor_e3 = tau_eff * (1.0 - math.exp(-3.0 / tau_eff))
        return score * (anchor_e3 / anchor_w3) * raw_sum
    return score * tau_eff * (1.0 - math.exp(-nights / tau_eff))


def hotel_quality_uplift(quality: float) -> float:
    q = min(10.0, max(0.0, quality))
    above = max(0.0, q - 5.0)
    below = max(0.0, 5.0 - q)
    return (above ** 0.85) - 1.2 * below


def evaluate_option_features(
    option: dict[str, Any],
    curve: str = "exponential",
) -> list[float]:
    """
    Computes the 7D structural feature vector:
      [cost_usd, food_utils, sights_utils, beach_utils, amenity_utils, contrast_utils, friction_usd]
    from raw itinerary stop & arc records under the specified satiation curve.
    """
    food_u = 0.0
    sights_u = 0.0
    beach_u = 0.0
    amenity_u = 0.0

    for st in option["stops"]:
        n = int(st["nights"])
        tau = float(st["tau"])
        food_u += compute_stream_utility(float(st["food"]), STREAM_TAU_MULT["food"] * tau, n, curve)
        sights_u += compute_stream_utility(float(st["sights"]), STREAM_TAU_MULT["sights"] * tau, n, curve)
        beach_u += compute_stream_utility(float(st["beach"]), STREAM_TAU_MULT["beach"] * tau, n, curve)

        gamma = ARCHETYPE_AMENITY_MULT.get(str(st["archetype"]), 0.85)
        uplift = hotel_quality_uplift(float(st["hotel_quality"]))
        amenity_u += gamma * uplift * (n ** 0.92) + float(st.get("perk_usd", 0.0)) / 65.0

    contrast_u = float(option["contrast_raw"])
    friction_usd = float(option["friction_usd"])
    cost_usd = float(option["cost_usd"])
    return [cost_usd, food_u, sights_u, beach_u, amenity_u, contrast_u, friction_usd]


def _build_random_itinerary(rng: random.Random, trip_nights: int) -> dict[str, Any]:
    num_stops = 2 if trip_nights == 6 else rng.choice([2, 3]) if trip_nights == 10 else rng.choice([2, 3, 4])
    # Include realistic repeated-archetype/cuisine vs diverse-archetype/cuisine trips so contrast has strong Fisher info
    if rng.random() < 0.25 and num_stops >= 2:
        # Pick same archetype/cuisine cluster (e.g. resort -> resort or same cuisine)
        cluster = rng.choice([
            [c for c in ARCHETYPE_CITY_POOL if c["archetype"] == "resort"],
            [c for c in ARCHETYPE_CITY_POOL if c["cuisine"] in ("italian", "greek", "japanese", "mexican")],
        ])
        if len(cluster) >= num_stops:
            chosen = rng.sample(cluster, num_stops)
        else:
            chosen = rng.sample(ARCHETYPE_CITY_POOL, num_stops)
    else:
        chosen = rng.sample(ARCHETYPE_CITY_POOL, num_stops)

    # Partition trip_nights into >= 2 nights per stop
    remaining = trip_nights - 2 * num_stops
    nights_list = [2] * num_stops
    for _ in range(remaining):
        nights_list[rng.randrange(num_stops)] += 1

    stops: list[dict[str, Any]] = []
    total_hotel_cost = 0.0
    for city, n in zip(chosen, nights_list):
        tier = rng.choice(["3_star", "4_star", "5_star"])
        if tier == "3_star":
            q = rng.uniform(4.8, 5.6)
            nightly = rng.uniform(110.0, 190.0)
            perk = 0.0
        elif tier == "4_star":
            q = rng.uniform(6.8, 7.9)
            nightly = rng.uniform(180.0, 310.0)
            perk = 28.0 * n if rng.random() < 0.6 else 0.0
        else:
            q = rng.uniform(8.6, 9.6)
            nightly = rng.uniform(300.0, 560.0)
            perk = 28.0 * n + 35.0 + (45.0 * n if rng.random() < 0.5 else 0.0) + 100.0
        total_hotel_cost += nightly * n
        stops.append(
            {
                "city_id": city["id"],
                "city_name": city["name"],
                "nights": n,
                "food": city["food"],
                "sights": city["sights"],
                "beach": city["beach"],
                "tau": city["tau"],
                "cuisine": city["cuisine"],
                "archetype": city["archetype"],
                "hotel_tier": tier,
                "hotel_quality": round(q, 2),
                "perk_usd": round(perk, 2),
            }
        )

    contrast_raw = 0.0
    friction_usd = 0.0
    transit_cost = 0.0
    modes_used: list[str] = []

    mode_specs = {
        "high_speed_rail": (95.0, 20.0, (45.0, 140.0), (1.5, 4.5)),
        "ferry": (130.0, 26.0, (50.0, 130.0), (2.0, 5.0)),
        "flight_economy": (240.0, 36.0, (90.0, 340.0), (2.5, 6.5)),
        "flight_business": (140.0, 18.0, (320.0, 950.0), (2.5, 6.5)),
    }

    for idx in range(len(stops) - 1):
        u = stops[idx]
        v = stops[idx + 1]
        c_score = 0.45 if u["cuisine"] != v["cuisine"] else -0.25
        if u["archetype"] != v["archetype"]:
            a_score = 0.35
        elif u["archetype"] == "resort":
            a_score = -0.45
        else:
            a_score = 0.0
        contrast_raw += c_score + a_score

        mode = rng.choice(list(mode_specs.keys()))
        mu_m, phi_m, price_rng, hr_rng = mode_specs[mode]
        hrs = rng.uniform(*hr_rng)
        trap = 55.0 if rng.random() < 0.15 else 0.0
        friction_usd += mu_m + phi_m * hrs + trap
        transit_cost += rng.uniform(*price_rng)
        modes_used.append(mode)

    gateway_cost = rng.uniform(550.0, 1250.0)
    total_cost = round(total_hotel_cost + transit_cost + gateway_cost, 2)

    return {
        "trip_nights": trip_nights,
        "stops": stops,
        "modes": modes_used,
        "contrast_raw": round(contrast_raw, 4),
        "friction_usd": round(friction_usd, 2),
        "cost_usd": total_cost,
    }


def generate_candidate_pairs(
    count: int = 200,
    seed: int = 20261216,
    near_boundary_prior: list[float] | None = None,
) -> list[dict[str, Any]]:
    """
    Generates `count` candidate itinerary pairs across 6-, 10-, and 14-night trip archetypes
    using near-boundary filtering so pairs have informative feature trade-offs.
    """
    rng = random.Random(seed)
    archetypes = (6, 10, 14)
    prior = near_boundary_prior or [-0.004, 0.25, 0.18, 0.12, 0.28, 0.20, -0.004]
    pairs: list[dict[str, Any]] = []

    for idx in range(count):
        trip_nights = archetypes[idx % len(archetypes)]
        best_pair: tuple[dict[str, Any], dict[str, Any]] | None = None
        best_abs_margin = math.inf

        # Sample a small batch and pick a near-boundary trade-off pair with meaningful contrast
        for _ in range(12):
            opt_a = _build_random_itinerary(rng, trip_nights)
            opt_b = _build_random_itinerary(rng, trip_nights)
            fa = evaluate_option_features(opt_a, "exponential")
            fb = evaluate_option_features(opt_b, "exponential")
            diff = [a - b for a, b in zip(fa, fb)]
            if abs(diff[0]) < 80.0:
                continue
            margin = abs(sum(w * d for w, d in zip(prior, diff)))
            # Keep informative near-boundary and moderate-confidence trade-offs (target |margin| ~ 1.8)
            target_dist = abs(margin - 1.8)
            if target_dist < best_abs_margin:
                best_abs_margin = target_dist
                best_pair = (opt_a, opt_b)

        if best_pair is None:
            best_pair = (
                _build_random_itinerary(rng, trip_nights),
                _build_random_itinerary(rng, trip_nights),
            )

        pairs.append(
            {
                "pair_id": f"pair-{idx + 1:04d}",
                "trip_nights": trip_nights,
                "option_a": best_pair[0],
                "option_b": best_pair[1],
            }
        )

    return pairs


def _solve_linear_system(a_in: list[list[float]], b_in: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting for small dense systems (d <= 10)."""
    n = len(b_in)
    if n == 0:
        return []
    a = [row[:] for row in a_in]
    b = b_in[:]

    for col in range(n):
        pivot_row = col
        max_val = abs(a[col][col])
        for row in range(col + 1, n):
            val = abs(a[row][col])
            if val > max_val:
                max_val = val
                pivot_row = row
        if max_val < 1e-14:
            a[col][col] += 1e-9
        elif pivot_row != col:
            a[col], a[pivot_row] = a[pivot_row], a[col]
            b[col], b[pivot_row] = b[pivot_row], b[col]

        piv = a[col][col]
        for row in range(col + 1, n):
            factor = a[row][col] / piv
            if factor == 0.0:
                continue
            for k in range(col, n):
                a[row][k] -= factor * a[col][k]
            b[row] -= factor * b[col]

    x = [0.0] * n
    for row in range(n - 1, -1, -1):
        s = b[row]
        for k in range(row + 1, n):
            s -= a[row][k] * x[k]
        denom = a[row][row]
        x[row] = s / denom if abs(denom) > 1e-14 else 0.0
    return x


def _project_vector(vec: list[float], bounds: list[tuple[float, float]]) -> list[float]:
    return [min(hi, max(lo, v)) for v, (lo, hi) in zip(vec, bounds)]


def fit_bradley_terry(
    deltas: list[list[float]],
    choices: list[int],
    l2: float = 1e-4,
    max_iter: int = 60,
) -> list[float]:
    """
    Monotone L2-regularized Bradley-Terry logistic regression via Projected Active-Set Newton
    on standardized feature differences with exact sign bounds.
    """
    n = len(deltas)
    if n == 0:
        return [0.0] * len(FEATURE_NAMES)
    d = len(deltas[0])

    # Column RMS scaling for clean Hessian conditioning
    scales: list[float] = []
    for j in range(d):
        sq = sum(row[j] * row[j] for row in deltas) / n
        scales.append(math.sqrt(sq) if sq > 1e-12 else 1.0)

    z_mat = [[row[j] / scales[j] for j in range(d)] for row in deltas]
    beta_bounds = [(lo * scales[j], hi * scales[j]) for j, (lo, hi) in enumerate(THETA_BOUNDS)]

    # Feasible initial guess respecting bounds
    beta = _project_vector(
        [-0.5 if j == 0 else (-0.1 if j == 6 else 0.1) for j in range(d)],
        beta_bounds,
    )

    def eval_obj_grad(b_vec: list[float]) -> tuple[float, list[float], list[float]]:
        loss = 0.0
        grad = [l2 * b_vec[j] for j in range(d)]
        probs = [0.0] * n
        for i in range(n):
            z = z_mat[i]
            eta = sum(z[j] * b_vec[j] for j in range(d))
            p = sigmoid(eta)
            probs[i] = p
            y = choices[i]
            # -y * eta + log(1 + exp(eta))
            loss += log1p_exp(eta) - y * eta
            diff = (p - y) / n
            for j in range(d):
                grad[j] += diff * z[j]
        loss = (loss / n) + 0.5 * l2 * sum(b * b for b in b_vec)
        return loss, grad, probs

    for _ in range(max_iter):
        loss, grad, probs = eval_obj_grad(beta)

        # Active set of variables pinned at a bound with outward gradient
        free: list[int] = []
        for j in range(d):
            lo, hi = beta_bounds[j]
            at_lo = beta[j] <= lo + 1e-12 and grad[j] > 0.0
            at_hi = beta[j] >= hi - 1e-12 and grad[j] < 0.0
            if not (at_lo or at_hi):
                free.append(j)

        if not free:
            break

        nf = len(free)
        h_ff = [[0.0] * nf for _ in range(nf)]
        for a_idx, j in enumerate(free):
            h_ff[a_idx][a_idx] = l2 + 1e-9
        for i in range(n):
            w = max(1e-9, probs[i] * (1.0 - probs[i])) / n
            z = z_mat[i]
            for a_idx, j in enumerate(free):
                zj = z[j]
                wzj = w * zj
                for b_idx in range(a_idx, nf):
                    k = free[b_idx]
                    val = wzj * z[k]
                    h_ff[a_idx][b_idx] += val
                    if b_idx != a_idx:
                        h_ff[b_idx][a_idx] += val

        neg_g_f = [-grad[j] for j in free]
        step_f = _solve_linear_system(h_ff, neg_g_f)

        direction = [0.0] * d
        for a_idx, j in enumerate(free):
            direction[j] = step_f[a_idx]

        # Safeguard descent direction
        if sum(grad[j] * direction[j] for j in range(d)) >= 0.0:
            for j in free:
                direction[j] = -grad[j]

        # Projected Armijo backtracking line search
        step_size = 1.0
        accepted = False
        best_next = beta
        for _ls in range(25):
            cand = _project_vector(
                [beta[j] + step_size * direction[j] for j in range(d)],
                beta_bounds,
            )
            cand_loss, _, _ = eval_obj_grad(cand)
            dot_gd = sum(grad[j] * (cand[j] - beta[j]) for j in range(d))
            if cand_loss <= loss + 1e-4 * dot_gd + 1e-12:
                best_next = cand
                accepted = True
                break
            step_size *= 0.5

        if not accepted:
            break

        max_delta = max(abs(best_next[j] - beta[j]) for j in range(d))
        beta = best_next
        if max_delta < 1e-8:
            break

    return [beta[j] / scales[j] for j in range(d)]


def compute_wtp_dollars(theta: list[float]) -> dict[str, float]:
    """Directly identified dollar WTP_j = theta_j / (-theta_cost)."""
    neg_cost = max(1e-9, -theta[0])
    out: dict[str, float] = {}
    for idx, name in enumerate(FEATURE_NAMES):
        if idx == 0:
            continue
        out[name] = theta[idx] / neg_cost
    return out


def compute_log_loss_and_acc(
    deltas: list[list[float]],
    choices: list[int],
    theta: list[float],
) -> tuple[float, float]:
    if not deltas:
        return 0.0, 0.0
    total_loss = 0.0
    correct = 0
    for row, y in zip(deltas, choices):
        eta = sum(w * x for w, x in zip(theta, row))
        total_loss += log1p_exp(eta) - y * eta
        pred = 1 if eta >= 0.0 else 0
        if pred == y:
            correct += 1
    n = len(deltas)
    return total_loss / n, correct / n


def compute_bootstrap_wtp_cis(
    deltas: list[list[float]],
    choices: list[int],
    n_bootstrap: int = 200,
    seed: int = 20261216,
    l2: float = 1e-4,
) -> dict[str, dict[str, float]]:
    """Computes 90% percentile bootstrap confidence intervals [p05, p95] for WTP_j."""
    rng = random.Random(seed)
    n = len(deltas)
    samples: dict[str, list[float]] = {name: [] for name in FEATURE_NAMES[1:]}

    for _ in range(n_bootstrap):
        idxs = [rng.randrange(n) for _ in range(n)]
        b_deltas = [deltas[i] for i in idxs]
        b_choices = [choices[i] for i in idxs]
        th = fit_bradley_terry(b_deltas, b_choices, l2=l2, max_iter=35)
        wtp = compute_wtp_dollars(th)
        for name, val in wtp.items():
            samples[name].append(val)

    cis: dict[str, dict[str, float]] = {}
    for name, vals in samples.items():
        vals.sort()
        lo_idx = max(0, int(0.05 * len(vals)))
        hi_idx = min(len(vals) - 1, int(0.95 * len(vals)))
        med_idx = len(vals) // 2
        cis[name] = {
            "p05": round(vals[lo_idx], 4),
            "median": round(vals[med_idx], 4),
            "p95": round(vals[hi_idx], 4),
        }
    return cis


def cross_validate_curves(
    pairs: list[dict[str, Any]],
    choices: list[int],
    k_folds: int = 5,
    seed: int = 20261216,
    l2: float = 1e-4,
) -> dict[str, dict[str, float]]:
    """5-fold CV comparing exponential, mdcev_log, and weibull satiation curves."""
    n = len(pairs)
    order = list(range(n))
    rng = random.Random(seed)
    rng.shuffle(order)

    results: dict[str, dict[str, float]] = {}
    for curve in CURVE_NAMES:
        deltas = [
            [
                a - b
                for a, b in zip(
                    evaluate_option_features(p["option_a"], curve),
                    evaluate_option_features(p["option_b"], curve),
                )
            ]
            for p in pairs
        ]
        fold_losses: list[float] = []
        fold_accs: list[float] = []
        for fold in range(k_folds):
            val_indices = [order[i] for i in range(n) if i % k_folds == fold]
            train_indices = [order[i] for i in range(n) if i % k_folds != fold]
            train_x = [deltas[i] for i in train_indices]
            train_y = [choices[i] for i in train_indices]
            val_x = [deltas[i] for i in val_indices]
            val_y = [choices[i] for i in val_indices]

            th = fit_bradley_terry(train_x, train_y, l2=l2)
            ll, acc = compute_log_loss_and_acc(val_x, val_y, th)
            fold_losses.append(ll)
            fold_accs.append(acc)

        results[curve] = {
            "cv_log_loss": round(sum(fold_losses) / len(fold_losses), 5),
            "cv_accuracy": round(sum(fold_accs) / len(fold_accs), 5),
        }

    return results


def _format_option_blind(label: str, opt: dict[str, Any]) -> str:
    stop_str = " -> ".join(
        f"{s['city_name']} ({s['nights']}n, {s['hotel_tier']})"
        for s in opt["stops"]
    )
    modes_str = ", ".join(opt["modes"]) if opt["modes"] else "none"
    return (
        f"  [{label}] {opt['trip_nights']} nights | Cash Total: ${opt['cost_usd']:.0f}\n"
        f"      Route: {stop_str}\n"
        f"      Transit: {modes_str}"
    )


def cmd_generate_pairs(args: argparse.Namespace) -> int:
    count = max(150, min(250, args.count))
    pairs = generate_candidate_pairs(count=count, seed=args.seed)
    payload = {
        "schema": "utility_v3_pairs_v1",
        "seed": args.seed,
        "count": len(pairs),
        "archetypes_nights": [6, 10, 14],
        "pairs": pairs,
    }
    encoded = json.dumps(payload, indent=2)
    if args.output:
        out_path = pathlib.Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(encoded, encoding="utf-8")
        print(f"Generated {len(pairs)} near-boundary pairs -> {out_path}")
    else:
        print(encoded)
    return 0


def cmd_collect(args: argparse.Namespace) -> int:
    in_path = pathlib.Path(args.pairs)
    raw = json.loads(in_path.read_text(encoding="utf-8"))
    pairs: list[dict[str, Any]] = raw["pairs"]

    out_path = pathlib.Path(args.output)
    recorded: dict[str, str] = {}
    if out_path.exists():
        prev = json.loads(out_path.read_text(encoding="utf-8"))
        for entry in prev.get("choices", []):
            recorded[entry["pair_id"]] = entry["choice"]

    print(f"Blind A/B Choice Collection ({len(recorded)}/{len(pairs)} completed). Type A, B, or q to save & quit.")
    for idx, pair in enumerate(pairs):
        pid = pair["pair_id"]
        if pid in recorded:
            continue
        print(f"\nPair {idx + 1}/{len(pairs)} ({pid}):")
        print(_format_option_blind("A", pair["option_a"]))
        print(_format_option_blind("B", pair["option_b"]))
        while True:
            ans = input("Prefer [A/B/q]: ").strip().upper()
            if ans in ("A", "B"):
                recorded[pid] = ans
                break
            if ans == "Q":
                break
        if ans == "Q":
            break

    out_payload = {
        "schema": "utility_v3_choices_v1",
        "pairs": pairs,
        "choices": [{"pair_id": pid, "choice": ch} for pid, ch in recorded.items()],
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out_payload, indent=2), encoding="utf-8")
    print(f"Saved {len(recorded)} blind A/B choices -> {out_path}")
    return 0


def cmd_fit(args: argparse.Namespace) -> int:
    raw = json.loads(pathlib.Path(args.choices).read_text(encoding="utf-8"))
    pair_map = {p["pair_id"]: p for p in raw["pairs"]}
    matched_pairs: list[dict[str, Any]] = []
    matched_choices: list[int] = []
    for rec in raw["choices"]:
        p = pair_map.get(rec["pair_id"])
        if p is None:
            continue
        matched_pairs.append(p)
        matched_choices.append(1 if str(rec["choice"]).upper() == "A" else 0)

    if len(matched_pairs) < 20:
        print(f"ERROR: need at least 20 labeled choices to fit, found {len(matched_pairs)}", file=sys.stderr)
        return 1

    cv_results = cross_validate_curves(
        matched_pairs,
        matched_choices,
        k_folds=5,
        seed=args.seed,
        l2=args.l2,
    )
    best_curve = min(cv_results.keys(), key=lambda c: cv_results[c]["cv_log_loss"])

    deltas = [
        [
            a - b
            for a, b in zip(
                evaluate_option_features(p["option_a"], best_curve),
                evaluate_option_features(p["option_b"], best_curve),
            )
        ]
        for p in matched_pairs
    ]
    theta = fit_bradley_terry(deltas, matched_choices, l2=args.l2)
    wtp = compute_wtp_dollars(theta)
    in_loss, in_acc = compute_log_loss_and_acc(deltas, matched_choices, theta)
    cis = compute_bootstrap_wtp_cis(
        deltas,
        matched_choices,
        n_bootstrap=args.bootstrap,
        seed=args.seed,
        l2=args.l2,
    )

    report = {
        "n_choices": len(matched_pairs),
        "best_satiation_curve": best_curve,
        "theta": {name: round(val, 6) for name, val in zip(FEATURE_NAMES, theta)},
        "wtp_usd": {name: round(val, 4) for name, val in wtp.items()},
        "bootstrap_90pct_ci": cis,
        "in_sample_log_loss": round(in_loss, 5),
        "in_sample_accuracy": round(in_acc, 5),
        "cv_5fold_by_curve": cv_results,
    }
    encoded = json.dumps(report, indent=2)
    if args.output:
        out_path = pathlib.Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(encoded, encoding="utf-8")
    print(encoded)
    return 0


def cmd_smoke_test(args: argparse.Namespace) -> int:
    """
    Deterministic synthetic Bradley-Terry oracle validation:
    1. Generates near-boundary pairs across 6/10/14-night trips.
    2. Simulates noisy Bradley-Terry choices from known ground-truth theta_true.
    3. Fits monotone constrained model, computes 200-sample bootstrap 90% CIs & 5-fold CV.
    4. Asserts every WTP_j is recovered within 15% and 5-fold CV log-loss < 0.45.
    """
    seed = args.seed
    rng = random.Random(seed)

    # Ground-truth structural parameters (exponential anchor):
    # WTP_food = $65/util, WTP_sights = $45/util, WTP_beach = $30/util,
    # WTP_amenity = $70/util, WTP_contrast = $120/util, WTP_friction = -$1.00/$
    theta_cost_true = -0.015
    true_wtp = {
        "food": 65.0,
        "sights": 45.0,
        "beach": 30.0,
        "amenity": 70.0,
        "contrast": 120.0,
        "friction": -1.0,
    }
    theta_true = [
        theta_cost_true,
        true_wtp["food"] * (-theta_cost_true),
        true_wtp["sights"] * (-theta_cost_true),
        true_wtp["beach"] * (-theta_cost_true),
        true_wtp["amenity"] * (-theta_cost_true),
        true_wtp["contrast"] * (-theta_cost_true),
        true_wtp["friction"] * (-theta_cost_true),
    ]

    # Generate synthetic pairs spanning 6/10/14-night archetypes with informative trade-offs
    base_pairs = generate_candidate_pairs(count=240, seed=seed, near_boundary_prior=theta_true)
    extra_pairs = generate_candidate_pairs(count=240, seed=seed + 101, near_boundary_prior=theta_true)
    pairs = base_pairs + extra_pairs

    deltas: list[list[float]] = []
    choices: list[int] = []
    for pair in pairs:
        fa = evaluate_option_features(pair["option_a"], "exponential")
        fb = evaluate_option_features(pair["option_b"], "exponential")
        diff = [a - b for a, b in zip(fa, fb)]
        p_a = sigmoid(sum(w * d for w, d in zip(theta_true, diff)))
        choice = 1 if rng.random() < p_a else 0
        deltas.append(diff)
        choices.append(choice)

    theta_hat = fit_bradley_terry(deltas, choices, l2=1e-5)
    wtp_hat = compute_wtp_dollars(theta_hat)
    cv_results = cross_validate_curves(pairs, choices, k_folds=5, seed=seed, l2=1e-5)
    cis = compute_bootstrap_wtp_cis(deltas, choices, n_bootstrap=200, seed=seed, l2=1e-5)

    # Verify sign constraints
    failures: list[str] = []
    if not (theta_hat[0] <= -1e-4 + 1e-12):
        failures.append(f"theta_cost bound violated: {theta_hat[0]}")
    for idx in (1, 2, 3, 4, 5):
        if theta_hat[idx] < -1e-12:
            failures.append(f"theta_{FEATURE_NAMES[idx]} bound violated: {theta_hat[idx]}")
    if theta_hat[6] > 1e-12:
        failures.append(f"theta_friction bound violated: {theta_hat[6]}")

    # Verify WTP recovery within 15%
    rel_errors: dict[str, float] = {}
    for name, true_val in true_wtp.items():
        est_val = wtp_hat[name]
        rel_err = abs(est_val - true_val) / abs(true_val)
        rel_errors[name] = round(rel_err, 4)
        if rel_err > 0.15:
            failures.append(
                f"WTP_{name} recovery error {rel_err:.2%} > 15% (est={est_val:.2f}, true={true_val:.2f})"
            )

    exp_cv_loss = cv_results["exponential"]["cv_log_loss"]
    if exp_cv_loss >= 0.45:
        failures.append(f"5-fold CV log-loss {exp_cv_loss:.4f} >= 0.45")

    summary = {
        "status": "PASS" if not failures else "FAIL",
        "n_pairs": len(pairs),
        "true_wtp_usd": true_wtp,
        "estimated_wtp_usd": {k: round(v, 3) for k, v in wtp_hat.items()},
        "relative_error": rel_errors,
        "max_relative_error": max(rel_errors.values()),
        "cv_5fold_by_curve": cv_results,
        "bootstrap_90pct_ci": cis,
        "failures": failures,
    }
    print(json.dumps(summary, indent=2))
    return 0 if not failures else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Utility v3 Bradley-Terry Discrete-Choice Calibration CLI (pure Python stdlib)."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_gen = sub.add_parser("generate-pairs", help="Generate 150-250 near-boundary itinerary pairs.")
    p_gen.add_argument("--count", type=int, default=200, help="Number of pairs (clamped 150..250).")
    p_gen.add_argument("--seed", type=int, default=20261216)
    p_gen.add_argument("--output", type=str, default="")
    p_gen.set_defaults(func=cmd_generate_pairs)

    p_col = sub.add_parser("collect", help="Run interactive blind A/B choice collection.")
    p_col.add_argument("--pairs", type=str, required=True, help="Input pairs JSON path.")
    p_col.add_argument("--output", type=str, required=True, help="Output choices JSON path.")
    p_col.set_defaults(func=cmd_collect)

    p_fit = sub.add_parser("fit", help="Fit monotone Bradley-Terry model with bootstrap CIs & 5-fold CV.")
    p_fit.add_argument("--choices", type=str, required=True, help="Input choices JSON path.")
    p_fit.add_argument("--output", type=str, default="", help="Optional output report JSON path.")
    p_fit.add_argument("--bootstrap", type=int, default=200)
    p_fit.add_argument("--l2", type=float, default=1e-4)
    p_fit.add_argument("--seed", type=int, default=20261216)
    p_fit.set_defaults(func=cmd_fit)

    p_smoke = sub.add_parser("smoke-test", help="Run deterministic synthetic oracle verification.")
    p_smoke.add_argument("--seed", type=int, default=20261216)
    p_smoke.set_defaults(func=cmd_smoke_test)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
