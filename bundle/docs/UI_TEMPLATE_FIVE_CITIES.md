# Trip UI Template — Five Cities reference (Dec 14, 2026)

Jacob approved Dec 14, 2026: centered display text + soft accent hairline
(no pink/blue segmented border), dense detail left-aligned. Carry to
`trip-optimizer-dev` first (unshared), then 110 destinations and
trip-optimizer at merge; shared surfaces untouched until dev verifies,
merge one surface, re-verify, Jacob share tap.

## Rules
- Display text centered: hero/city display headings, verdict display,
  section display titles. Centered text never squeezes: title track
  >=160px/12ch, word-break normal, stack price under name <=420px,
  no one-letter vertical text at 390 dark (title >=120px, <=3 lines).
- Divider: single soft accent hairline (teal tint / hairline token),
  subtle, AA-safe. No pink/blue segmented border, no motif band
  competing with photo/price, no per-city rainbow in grid/summary;
  per-city accent detail-only.
- Dense detail left-aligned: excursion rows, hotel/flight cards meta,
  ledgers, tables/compare (prices tabular right), breakdowns, sources.
  Centered display must not center dense content.
- Tokens: Inter 400/600/700, body 16, meta 13, floor 12px, spacing
  4/8/12/16/24/32/48/64, card radius 16 padding 16, targets 48/44,
  warm paper #FAF7F2, ink #1A1A1A, teal #0E7C66 sole accent, dark
  token swap only same layout, AA >=4.5.
- Anatomy: photo -> name -> sensory -> facts -> all-in total + truth;
  one sticky total+truth+one action; <=2 badges/card; admin behind
  Details & sources; real photos only; truth adjacent every number.
- 110 later: calm ranked photo shelf, search pill + 2-3 chips + filter
  sheet live count, 2-line uniform cards, detail sheet centered display
  + soft hairline, dense detail left, one sticky, map anchor/unpinned
  honesty. Optimizer later: same template, instruments L1/L2.

## Verify gate
Mobile dark 390 actual screenshot/probe (disclose if capture unavailable),
320/360 + desktop light/dark, overflow 0, no vertical text, contrast AA,
44px, exact delta/undo, totals reconcile, map sync, invariants pass.
Bookability proof 0/15: no bookable/least-money claim.
