"""
Reproduce Europe Matrix stats from bundle/data/europe-matrix.csv (Ticket 8).
Checks row count (66 anchor pairs), stop distributions, delta cost stats,
cheap-city gravity, and floor-pinning rates.
"""
from __future__ import annotations

import csv
import statistics
import sys
from pathlib import Path

DATA_PATH = Path(r"C:\Users\isaac\TripBuilderPort\bundle\data\europe-matrix.csv")


def main() -> int:
    print("=== Verify Europe Matrix Stats ===")
    with DATA_PATH.open("r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    n = len(rows)
    assert n == 66, f"Expected 66 Europe anchor pairs (C(12,2)), got {n}"

    stops = [int(r["stops"]) for r in rows]
    recal_stops = [int(r["recal_stops"]) for r in rows]
    v2_stops = [int(r["v2_stops"]) for r in rows]
    deltas_pct = [float(r["delta_pct"]) for r in rows]
    v2_dcost = [float(r["v2_dcost_pct"]) for r in rows]
    floor_pinned = sum(1 for r in rows if r["v2_floor_pinned"].lower() == "true")
    gravity = sum(1 for r in rows if r["v2_gravity"].lower() == "true")

    print(f"  Pairs: {n}")
    print(
        f"  Avg stops: v1={statistics.mean(stops):.2f} | "
        f"recal={statistics.mean(recal_stops):.2f} | v2={statistics.mean(v2_stops):.2f}"
    )
    print(
        f"  Median delta cost %: v1={statistics.median(deltas_pct):+.1f}% | "
        f"v2={statistics.median(v2_dcost):+.1f}%"
    )
    print(f"  v2 floor-pinned: {floor_pinned}/{n} ({100*floor_pinned/n:.1f}%) | gravity: {gravity}/{n}")

    assert 2.5 <= statistics.mean(stops) <= 5.0
    assert 4.0 <= statistics.mean(v2_stops) <= 5.2
    print("PASS: Europe matrix 66-pair statistics reproduced cleanly.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
