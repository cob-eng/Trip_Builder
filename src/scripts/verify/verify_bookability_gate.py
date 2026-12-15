"""
Verify Bookability Claim-Ceiling Gate (>=14/15 within 2%, P0=0)
and Same-Date Arrival Coherence Alignment (17/110 strict truth rule).
"""
from __future__ import annotations

import sys


def claim_allowed(
    claim: str,
    track_a_bookable: int,
    track_b_bookable: int,
    within_2pct_ratio: float,
    p0_count: int,
) -> tuple[bool, str]:
    gated = {"bookable", "least_money", "guaranteed_lowest"}
    if claim not in gated:
        return True, "Claim permitted."
    if (
        track_a_bookable >= 14
        and track_b_bookable >= 14
        and within_2pct_ratio >= 0.90
        and p0_count == 0
    ):
        return True, "Bookability proof gate passed (>=14/15 both tracks, >=90% within 2%, 0 P0)."
    return (
        False,
        "BLOCKED by fail-closed claim ceiling: use 'Cheapest found at [source, fetched_at]; "
        "prices will move; not checked: [list]'.",
    )


def check_alignment(
    flight_arrival_local_date: str | None,
    flight_return_date: str | None,
    hotel_checkin_date: str | None,
    hotel_checkout_date: str | None,
) -> tuple[bool, str | None]:
    if not (flight_arrival_local_date and flight_return_date and hotel_checkin_date and hotel_checkout_date):
        return False, "no_coverage"
    if flight_arrival_local_date == hotel_checkin_date and flight_return_date == hotel_checkout_date:
        return True, None
    return False, "unaligned_dates"


def main() -> int:
    print("=== Verify Bookability Gate & Same-Date Alignment ===")
    # 1. Baseline Dec 15 state (0/15 bookability proof) MUST block 'bookable' and 'least_money'
    ok_book, msg_book = claim_allowed("bookable", 0, 0, 0.0, 0)
    ok_least, _ = claim_allowed("least_money", 13, 15, 0.95, 0)
    ok_p0, _ = claim_allowed("bookable", 15, 15, 1.0, 1)
    assert not ok_book and not ok_least and not ok_p0, "Fail-closed gate must block unverified claims!"

    # 2. Passing audit (>=14/15 both tracks, >=90% within 2%, 0 P0) allows claim
    ok_pass, _ = claim_allowed("bookable", 14, 15, 0.93, 0)
    assert ok_pass, "Valid >=14/15 audit should pass bookability gate."

    # 3. Same-date alignment checks (overnight arrival +1 day mismatch caught!)
    aligned_ok, reason_ok = check_alignment("2027-06-02", "2027-06-09", "2027-06-02", "2027-06-09")
    assert aligned_ok and reason_ok is None

    aligned_bad, reason_bad = check_alignment("2027-06-02", "2027-06-09", "2027-06-01", "2027-06-08")
    assert not aligned_bad and reason_bad == "unaligned_dates"

    print(f"  [Claim Ceiling] 0/15 blocked -> {msg_book}")
    print("  [Same-Date Alignment] Overnight arrival +1 mismatch rejected with gap_reason='unaligned_dates'.")
    print("PASS: Bookability proof gate and alignment invariants verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
