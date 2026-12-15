"""
Reproduce Expert Corpus stratification & validation stats from bundle/data/expert-corpus.csv (Ticket 8).
Verifies 244 routes, 205 route families, and the critical stratification split
between guidebook/blog routes vs group-operator tours at 12-15 nights.
"""
from __future__ import annotations

import csv
import statistics
import sys
from pathlib import Path

DATA_PATH = Path(r"C:\Users\isaac\TripBuilderPort\bundle\data\expert-corpus.csv")


def main() -> int:
    print("=== Verify Expert Corpus Scoring & Stratification ===")
    with DATA_PATH.open("r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    n_total = len(rows)
    families = {r["route_family_id"] for r in rows if r.get("route_family_id")}
    complete = [
        r for r in rows
        if r.get("total_nights") and r.get("stops") and int(r["total_nights"]) > 0 and int(r["stops"]) > 0
    ]

    assert n_total == 244, f"Expected 244 expert routes, got {n_total}"
    assert len(families) >= 200, f"Expected ~205 route families, got {len(families)}"

    # Stratify 12-15 night trips into guidebook/blog vs operator tours
    gb_eu, gb_as, op_eu, op_as = [], [], [], []
    for r in complete:
        nights = int(r["total_nights"])
        stops = int(r["stops"])
        if not (12 <= nights <= 15):
            continue
        part = r.get("corpus_part", "").lower()
        region = r.get("region", "").lower()
        is_op = "operator" in part
        if is_op and "europe" in region:
            op_eu.append(stops)
        elif is_op and "asia" in region:
            op_as.append(stops)
        elif (not is_op) and "europe" in region:
            gb_eu.append(stops)
        elif (not is_op) and "asia" in region:
            gb_as.append(stops)

    print(f"  Total routes: {n_total} | Complete: {len(complete)} | Route families: {len(families)}")
    print(
        f"  12-15n Guidebook stops: Europe={statistics.mean(gb_eu):.2f} (n={len(gb_eu)}) | "
        f"Asia={statistics.mean(gb_as):.2f} (n={len(gb_as)})"
    )
    print(
        f"  12-15n Operator stops:  Europe={statistics.mean(op_eu):.2f} (n={len(op_eu)}) | "
        f"Asia={statistics.mean(op_as):.2f} (n={len(op_as)})"
    )

    # Confirm spec finding: operator tours have substantially more stops than independent guidebook routes
    assert statistics.mean(op_eu) > statistics.mean(gb_eu) + 2.0
    assert statistics.mean(op_as) > statistics.mean(gb_as) + 2.0
    print("PASS: Expert corpus (244 routes) stratification & pace-chase decision verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
