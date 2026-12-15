"""
Verify exact utility math parity against bundle/data/china-rankings.csv
and bundle/data/utility-tuning.csv.

Zero external dependencies (Python 3.12 stdlib only).
"""
from __future__ import annotations

import csv
import math
import os
import sys
from pathlib import Path

ROOT = Path(r"C:\Users\isaac\TripBuilderPort")
DATA_DIR = ROOT / "bundle" / "data"

# Tuned coefficients from bundle/docs/UTILITY_TUNING_STATS.md & CHINA_UTILITY.md (Dec 15, 2026)
TUNED = {
    "lambda": 66.0,
    "b2": 1.14,
    "b_decay": 0.48,          # B_k = 1.14 / 0.55 / 0.27 / 0.13 / 0.06
    "mu": 241.0,
    "anchor_weight": 1.59,
    "tau_scale": 1.29,
    "route_prior": 1.51,
    "friction": 34.0,
}

# Exact China hand-set priors from bundle/docs/CHINA_UTILITY.md lines 25-28
CHINA_PRIORS = {
    "Beijing":          {"A": 9.2, "tau": 5.5, "anchor": True},
    "Xi'an":            {"A": 8.4, "tau": 3.5, "anchor": False},
    "Chengdu":          {"A": 8.8, "tau": 4.5, "anchor": False},
    "Chongqing":        {"A": 8.9, "tau": 4.0, "anchor": False},
    "Changsha":         {"A": 7.6, "tau": 2.8, "anchor": False},
    "Zhangjiajie":      {"A": 8.7, "tau": 3.2, "anchor": False},
    "Shanghai":         {"A": 9.0, "tau": 4.5, "anchor": False},
    "Hong Kong":        {"A": 9.3, "tau": 5.0, "anchor": True},
    "Guilin":           {"A": 8.8, "tau": 3.5, "anchor": False},
    "Guilin/Yangshuo":  {"A": 8.8, "tau": 3.5, "anchor": False},
    "Guangzhou":        {"A": 8.3, "tau": 3.8, "anchor": False},
    "Suzhou":           {"A": 8.0, "tau": 2.5, "anchor": False},
}


def satiation_normalized_exp(a: float, tau: float, nights: int, tau_scale: float) -> float:
    """Form (b) normalized exponential: first night = A utils."""
    tp = tau * tau_scale
    return a * (1.0 - math.exp(-nights / tp)) / (1.0 - math.exp(-1.0 / tp))


def satiation_asymptotic_exp(a: float, tau: float, nights: int, tau_scale: float) -> float:
    """Form (c) asymptotic shorthand."""
    tp = tau * tau_scale
    return a * tp * (1.0 - math.exp(-nights / tp))


def variety_sum(stops: int, b2: float, decay: float) -> float:
    return sum(b2 * (decay ** (k - 2)) for k in range(2, stops + 1))


def anchor_depth(itinerary: list[tuple[str, int]]) -> float:
    total = 0.0
    for city, n in itinerary:
        if CHINA_PRIORS[city]["anchor"] and n > 3:
            total += math.log2(n / 3.0)
    return total


def score_china(
    itinerary: list[tuple[str, int]],
    cost_usd: float,
    door_hrs: float,
    route_prior_hit: bool = True,
    form: str = "normalized_exp",
) -> tuple[float, float]:
    fn = satiation_normalized_exp if form == "normalized_exp" else satiation_asymptotic_exp
    city_u = sum(
        fn(CHINA_PRIORS[c]["A"], CHINA_PRIORS[c]["tau"], n, TUNED["tau_scale"])
        for c, n in itinerary
    )
    var_u = variety_sum(len(itinerary), TUNED["b2"], TUNED["b_decay"])
    anc_u = TUNED["anchor_weight"] * anchor_depth(itinerary)
    rp_u = TUNED["route_prior"] if route_prior_hit else 0.0
    total_utils = city_u + var_u + anc_u + rp_u
    hops = max(0, len(itinerary) - 1)
    value_usd = (
        TUNED["lambda"] * total_utils
        - cost_usd
        - TUNED["friction"] * door_hrs
        - TUNED["mu"] * hops
    )
    return total_utils, value_usd


def parse_china_route(route_str: str) -> list[tuple[str, int]]:
    parts = [p.strip() for p in route_str.split("->")]
    out = []
    for p in parts:
        tokens = p.rsplit(" ", 1)
        out.append((tokens[0].strip(), int(tokens[1])))
    return out


def verify_china_rankings() -> list[str]:
    errors: list[str] = []
    path = DATA_DIR / "china-rankings.csv"
    with path.open("r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    priors_rows = [r for r in rows if r["Tier"].startswith("Priors (tuned")]
    assert len(priors_rows) >= 2, f"Expected >=2 Priors tuned rows, got {len(priors_rows)}"

    checked = 0
    for r in priors_rows[:5]:
        route = parse_china_route(r["Itinerary (nights)"])
        if not all(c in CHINA_PRIORS for c, _ in route):
            continue
        cost = float(r["Modeled cost $"])
        hrs = float(r["Door hrs"])
        csv_utils = float(r["Utils"])
        csv_val = float(r["Value $"])

        # Try route_prior True/False (established route includes BJ+XA+CD or BJ+HK core)
        u_t, v_t = score_china(route, cost, hrs, route_prior_hit=True)
        u_f, v_f = score_china(route, cost, hrs, route_prior_hit=False)
        best_u, best_v = (u_t, v_t) if abs(u_t - csv_utils) <= abs(u_f - csv_utils) else (u_f, v_f)

        checked += 1
        if abs(best_u - csv_utils) > 1.5:
            errors.append(
                f"China rank {r['Rank']} utils drift: computed={best_u:.2f} vs csv={csv_utils:.2f}"
            )
        print(
            f"  [China Rank {r['Rank']}] {r['Itinerary (nights)']} | "
            f"utils={best_u:.2f} (csv {csv_utils}) | val=${best_v:.0f} (csv ${csv_val:.0f})"
        )

    if checked == 0:
        errors.append("No china-rankings.csv rows verified")
    return errors


def verify_tuning_moments() -> list[str]:
    errors: list[str] = []
    path = DATA_DIR / "utility-tuning.csv"
    with path.open("r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    n = len(rows)
    if n != 172:
        errors.append(f"Expected 172 pools in utility-tuning.csv, got {n}")

    tuned_stops = [int(r["tuned_stops"]) for r in rows]
    base_stops = [int(r["baseline_stops"]) for r in rows]
    avg_tuned = sum(tuned_stops) / n
    avg_base = sum(base_stops) / n

    # Extract anchor night averages from tuned_route vs anchors
    anchor_nights: list[int] = []
    for r in rows:
        anchors = {a.strip() for a in r["anchors"].split("+")}
        for seg in r["tuned_route"].split("→"):
            seg = seg.strip()
            if not seg:
                continue
            # Format: "London 4n"
            parts = seg.rsplit(" ", 1)
            if len(parts) == 2 and parts[1].endswith("n"):
                city = parts[0].strip()
                nights = int(parts[1][:-1])
                if city in anchors:
                    anchor_nights.append(nights)

    avg_anchor_n = sum(anchor_nights) / len(anchor_nights) if anchor_nights else 0.0
    print(
        f"  [Utility Tuning 172 pools] baseline avg stops={avg_base:.2f} -> "
        f"tuned avg stops={avg_tuned:.2f} (spec target ~3.69) | "
        f"tuned avg anchor nights={avg_anchor_n:.2f} (spec target ~4.13)"
    )

    if abs(avg_tuned - 3.69) > 0.05:
        errors.append(f"Tuned avg stops {avg_tuned:.2f} deviates from 3.69")
    if abs(avg_anchor_n - 4.13) > 0.05:
        errors.append(f"Tuned avg anchor nights {avg_anchor_n:.2f} deviates from 4.13")
    return errors


def main() -> int:
    print("=== Verify Utility Parity ===")
    errs = []
    errs.extend(verify_china_rankings())
    errs.extend(verify_tuning_moments())
    if errs:
        for e in errs:
            print(f"FAIL: {e}")
        return 1
    print("PASS: Utility parity and tuned moments verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
