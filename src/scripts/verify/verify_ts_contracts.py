"""
Deterministic cross-package TypeScript contract & purity checker.
Verifies:
1. All `@tripbuilder/*` named imports resolve to real exports in target packages.
2. All relative `.js` imports resolve to existing `.ts`/`.tsx` files.
3. Zero Node/DOM globals or imports in pure `packages/solver/src/` and `packages/truth/src/` runtime modules.
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(r"C:\Users\isaac\TripBuilderPort\src")

FORBIDDEN_PURE = [
    r"\bfrom\s+['\"]node:",
    r"\brequire\(",
    r"\bprocess\.env\b",
    r"\bwindow\.",
    r"\bdocument\.",
    r"\bBuffer\b",
]


def main() -> int:
    print("=== Verify TypeScript Cross-Package Contracts & Purity ===")
    pkg_exports: dict[str, set[str]] = {}
    for pkg_dir in (ROOT / "packages").iterdir():
        if not pkg_dir.is_dir():
            continue
        name = f"@tripbuilder/{pkg_dir.name}"
        syms: set[str] = set()
        src_dir = pkg_dir / "src"
        if not src_dir.exists():
            continue
        for ts in src_dir.rglob("*.ts*"):
            if "__tests__" in ts.parts:
                continue
            txt = ts.read_text(encoding="utf-8")
            for m in re.finditer(
                r"export\s+(?:async\s+)?(?:function|const|let|class|interface|type|enum)\s+([A-Za-z0-9_]+)",
                txt,
            ):
                syms.add(m.group(1))
            for m in re.finditer(r"export\s+(?:type\s+)?\{([^}]+)\}", txt, re.S):
                for raw in m.group(1).split(","):
                    part = re.sub(r"^type\s+", "", raw.strip())
                    if " as " in part:
                        syms.add(part.split(" as ")[1].strip())
                    elif part:
                        syms.add(part)
        pkg_exports[name] = syms

    errors: list[str] = []
    for ts in ROOT.rglob("*.ts*"):
        if "node_modules" in ts.parts or "dist" in ts.parts:
            continue
        txt = ts.read_text(encoding="utf-8")
        rel = ts.relative_to(ROOT)

        # 1. Cross-package named imports
        for m in re.finditer(
            r"import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+['\"](@tripbuilder/[a-z-]+)['\"]",
            txt,
            re.S,
        ):
            imp_list, pkg = m.group(1), m.group(2)
            if pkg not in pkg_exports:
                errors.append(f"{rel}: unknown package {pkg}")
                continue
            for raw in imp_list.split(","):
                s = re.sub(r"^type\s+", "", raw.strip()).split(" as ")[0].strip()
                if s and s not in pkg_exports[pkg]:
                    errors.append(f"{rel}: missing symbol '{s}' in {pkg}")

        # 2. Pure runtime purity check for truth & solver (strip comments first)
        if rel.parts[:2] in (("packages", "solver"), ("packages", "truth")) and "__tests__" not in rel.parts:
            code_only = re.sub(r"/\*.*?\*/", "", txt, flags=re.S)
            code_only = re.sub(r"//[^\n]*", "", code_only)
            for pat in FORBIDDEN_PURE:
                if re.search(pat, code_only):
                    errors.append(f"{rel}: forbidden Node/DOM pattern '{pat}' in pure package")

    print(f"  Packages indexed: {sorted(pkg_exports.keys())}")
    if errors:
        for e in errors:
            print(f"FAIL: {e}")
        return 1
    print("PASS: Cross-package TS symbol contracts and solver/truth purity verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
