"""
Run all TripBuilderPort local verification & parity gates (Python 3.12 stdlib).
Usage: python scripts/verify/run_all.py [--skip-html] [--skip-sql]
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

VERIFY_DIR = Path(__file__).resolve().parent

SCRIPTS = [
    ("Utility Parity (China + Tuning 172 pools)", "verify_utility_parity.py"),
    ("DAG DP Solver Invariants & Asymmetric Marginals", "verify_solver_invariants.py"),
    ("Europe Matrix 66-Pair Stats", "verify_europe_matrix.py"),
    ("Expert Corpus 244-Route Stratification", "verify_expert_corpus.py"),
    ("Bookability Gate & Same-Date Alignment", "verify_bookability_gate.py"),
    ("Postgres DDL & Truth Constraints", "verify_sql_ddl.py"),
    ("TypeScript Cross-Package Contracts & Purity", "verify_ts_contracts.py"),
    ("Offline Static HTML Snapshot Audit", "verify_static_html.py"),
]


def main() -> int:
    args = set(sys.argv[1:])
    quiet = ("--quiet" in args) or (os.environ.get("CI_QUIET") == "1")
    failures: list[str] = []
    passed = 0
    for label, script in SCRIPTS:
        if "--skip-html" in args and script == "verify_static_html.py":
            continue
        if "--skip-sql" in args and script == "verify_sql_ddl.py":
            continue
        path = VERIFY_DIR / script
        if quiet:
            proc = subprocess.run([sys.executable, str(path)], capture_output=True, text=True, check=False)
            if proc.returncode != 0:
                print(f"FAIL: {label} ({script})")
                if proc.stdout:
                    print(proc.stdout.strip())
                if proc.stderr:
                    print(proc.stderr.strip())
                failures.append(f"{label} ({script}) exited {proc.returncode}")
            else:
                passed += 1
        else:
            print(f"\n--- Running: {label} ({script}) ---")
            proc = subprocess.run([sys.executable, str(path)], check=False)
            if proc.returncode != 0:
                failures.append(f"{label} ({script}) exited {proc.returncode}")
            else:
                passed += 1

    if quiet:
        if failures:
            print(f"VERIFICATION FAILED ({len(failures)} failed, {passed} passed)")
            return 1
        print(f"ALL VERIFICATION GATES PASSED ({passed}/{passed}).")
        return 0

    print("\n========================================")
    if failures:
        print(f"VERIFICATION FAILED ({len(failures)} gate(s)):")
        for f in failures:
            print(f"  - {f}")
        return 1
    print("ALL VERIFICATION GATES PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
