# Visual-QA Report — 2026-12-16-dream-builder (after)

- **Target:** `http://127.0.0.1:3005`
- **Verdict:** **PASS** (0 defect(s) across 10 captured states)
- **Privacy:** Local sample data only; zero personal account data; `REFRESH_PAUSED=true`.

## Captured States & DOM Geometry

| Route | Viewport | State | Overflow | Header | Sticky Bar | Console Errs | Screenshot |
| :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- |
| `/` | `desktop-1280x800` | `empty` | `0px` | sticky 61px | 41px | 0 | `after-home-desktop-empty.png` |
| `/` | `desktop-1280x800` | `error` | `0px` | sticky 61px | 41px | 0 | `after-home-desktop-error.png` |
| `/` | `desktop-1280x800` | `results` | `0px` | sticky 61px | 41px | 0 | `after-home-desktop-results.png` |
| `/explore` | `desktop-1280x800` | `results` | `0px` | sticky 61px | 41px | 0 | `after-explore-desktop-results.png` |
| `/trips/lisbon-athens-summer-2027` | `desktop-1280x800` | `hero-presets` | `0px` | sticky 61px | 66px | 0 | `after-robbie-desktop-top.png` |
| `/trips/lisbon-athens-summer-2027` | `desktop-1280x800` | `breakdown-sticky` | `0px` | sticky 61px | 66px | 0 | `after-robbie-desktop-breakdown.png` |
| `/` | `mobile-390x844` | `empty` | `0px` | static 105px | 65px | 0 | `after-home-mobile-empty.png` |
| `/explore` | `mobile-390x844` | `results-sticky` | `0px` | static 105px | 85px | 0 | `after-explore-mobile-results.png` |
| `/trips/lisbon-athens-summer-2027` | `mobile-390x844` | `hero-presets` | `0px` | static 105px | 66px | 0 | `after-robbie-mobile-top.png` |
| `/trips/lisbon-athens-summer-2027` | `mobile-390x844` | `toggles-breakdown-sticky` | `0px` | static 105px | 72px | 0 | `after-robbie-mobile-breakdown.png` |

## Annotated Defect Packet

Zero `CRITICAL` / `HIGH` / `MEDIUM` layout, overflow, broken-image, or console defects detected.
