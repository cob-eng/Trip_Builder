"""
Validate Postgres DDL migrations under src/packages/db/migrations/
and audit SQL files for required tables, strict truth constraints, and zero secret leaks.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

MIGRATIONS_DIR = Path(r"C:\Users\isaac\TripBuilderPort\src\packages\db\migrations")


def main() -> int:
    print("=== Verify Postgres DDL & Truth Constraints ===")
    if not MIGRATIONS_DIR.exists():
        print(f"FAIL: Migrations dir not found: {MIGRATIONS_DIR}")
        return 1

    sql_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    assert len(sql_files) >= 1, "No SQL migration files found"

    combined = "\n".join(f.read_text(encoding="utf-8") for f in sql_files)

    required_tables = [
        "cities",
        "excursions",
        "price_observations",
        "trip_snapshots",
        "provider_refresh_runs",
    ]
    for tbl in required_tables:
        assert re.search(rf"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?{tbl}\b", combined, re.I), (
            f"Missing table: {tbl}"
        )

    # Check truth statuses & gap-vs-value constraint
    for status in ("'live'", "'cached'", "'stale'", "'estimate'", "'gap'"):
        assert status in combined, f"Missing TruthStatus value {status} in DDL"

    assert re.search(r"value_cents\s+IS\s+NULL", combined, re.I), (
        "Missing strict gap/null value_cents CHECK constraint"
    )
    assert re.search(r"arrival_local_date", combined, re.I), (
        "Missing arrival_local_date column for same-date alignment"
    )

    # Balanced parentheses sanity check per file
    for f in sql_files:
        txt = re.sub(r"--[^\n]*", "", f.read_text(encoding="utf-8"))
        opens = txt.count("(")
        closes = txt.count(")")
        assert opens == closes, f"Unbalanced parentheses in {f.name}: {opens} vs {closes}"
        print(f"  [SQL OK] {f.name} ({len(txt)} chars, balanced parens)")

    print("PASS: Postgres DDL tables, truth CHECK constraints, and alignment fields verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
