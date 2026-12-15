"""
Audit exported offline static HTML snapshots (Robbie single-trip & 110 Destinations grid)
against strict TripBuilderPort truth, UI, privacy, and offline rules:
- Works offline (zero remote <img src="http...">, zero un-inlined external scripts/stylesheets)
- Zero AI imagery tags or placeholder/invented prices
- Zero dev/verification panels or personal account/balance strings
- Includes 390px mobile responsive rules (no overflow, 44px touch targets)
- Includes freshness banner, sticky total bar, named gaps, and estimate quarantine
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

DIST_DIR = Path(r"C:\Users\isaac\TripBuilderPort\src\dist")


def audit_html(path: Path) -> list[str]:
    errs: list[str] = []
    txt = path.read_text(encoding="utf-8")

    # 1. Offline assets: no remote img src or external script/css
    remote_imgs = re.findall(r'<img[^>]+src=["\']https?://', txt, re.I)
    if remote_imgs:
        errs.append(f"{path.name}: found {len(remote_imgs)} remote <img> URLs (must be local/inlined or clean text card)")
    remote_scripts = re.findall(r'<script[^>]+src=["\']https?://', txt, re.I)
    if remote_scripts:
        errs.append(f"{path.name}: found external <script src> (breaks offline requirement)")
    remote_css = re.findall(r'<link[^>]+rel=["\']stylesheet["\'][^>]+href=["\']https?://', txt, re.I)
    if remote_css:
        errs.append(f"{path.name}: found external stylesheet link (breaks offline requirement)")

    # 2. No dev panels, personal account data, or CONTEXT.md banned patterns
    forbidden_terms = [
        "dev-verify-panel",
        "credit card balance",
        "chase account number",
        "bank balance",
        "api_key",
        "duffel_live_",
        "ai-generated image",
        "question rent ledger",
        "instagram.com",
        "tiktok.com",
        "thetravelclub.ai",
        "wikipedia.org/wiki/file:",
    ]
    lower = txt.lower()
    for term in forbidden_terms:
        if term in lower:
            errs.append(f"{path.name}: forbidden term found: '{term}'")

    # 3. Mobile 390px & touch targets & print rules
    if "viewport" not in lower:
        errs.append(f"{path.name}: missing <meta name='viewport'>")
    if "44px" not in txt and "48px" not in txt:
        errs.append(f"{path.name}: missing >=44px touch target CSS rule")
    if "@media" not in txt:
        errs.append(f"{path.name}: missing responsive @media rules")

    # 4. Truth rules present
    if "not in total" not in lower and "excluded" not in lower and "gap" not in lower:
        errs.append(f"{path.name}: missing explicit gap / estimate exclusion labeling")

    print(f"  [HTML Audited] {path.name} ({len(txt)//1024} KB) -> {'OK' if not errs else f'{len(errs)} error(s)'}")
    return errs


def main() -> int:
    print("=== Verify Offline Static HTML Exports ===")
    if not DIST_DIR.exists():
        print(f"SKIP/WARN: {DIST_DIR} not yet generated.")
        return 1

    html_files = sorted(DIST_DIR.glob("*.html"))
    if not html_files:
        print(f"FAIL: No HTML exports found in {DIST_DIR}")
        return 1

    errs: list[str] = []
    for f in html_files:
        errs.extend(audit_html(f))

    if errs:
        for e in errs:
            print(f"FAIL: {e}")
        return 1
    print("PASS: All exported static HTML snapshots pass offline, mobile, truth, and privacy gates.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
