# Dogfood Report: TripBuilderPort

| Field | Value |
|-------|-------|
| **Date** | 2026-12-16 |
| **App URL** | https://trip-builder-delta.vercel.app |
| **Session** | trip-builder-delta-vercel-app |
| **Scope** | Full app exploratory QA (`/`, `/explore`, `/trips/lisbon-athens-summer-2027`, `/trips/nonexistent-slug`) across Desktop (`1280x800`) and Mobile (`390x844`), Dark & Light themes |

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 1 |
| Medium | 5 |
| Low | 3 |
| **Total** | **9** |

---

## Issues

### ISSUE-001: `/explore` "Middle East & Africa" filter returns 0 destinations while 15 regional cities are misclassified under "Oceania"

| Field | Value |
|-------|-------|
| **Severity** | high |
| **Category** | functional |
| **URL** | https://trip-builder-delta.vercel.app/explore |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Clicking the `Middle East & Africa` region filter chip on `/explore` returns `0 shown · 0 aligned` ("No destinations match these filters"). Meanwhile, clicking `Oceania` returns 23 destinations, 15 of which are located in the Middle East, Africa, or South Asia (e.g., `Abu Dhabi · UAE`, `Amman & Petra · Jordan`, `Cairo & Giza · Egypt`, `Cape Town · South Africa`, `Doha · Qatar`, `Dubai · UAE`, `Jerusalem & Tel Aviv · Israel`, `Johannesburg · South Africa`, `Maldives`, `Marrakech · Morocco`, `Mauritius`, `Muscat · Oman`, `Nairobi & safari gateway · Kenya`, `Seychelles`, `Zanzibar · Tanzania`) and are explicitly labeled `· Oceania` on their cards.

**Repro Steps**

1. Navigate to `https://trip-builder-delta.vercel.app/explore`.
   ![Step 1](screenshots/issue-001-step-1.png)

2. Click the `Middle East & Africa` region filter chip.
   ![Step 2](screenshots/issue-001-step-2.png)

3. **Observe:** The grid displays `0 shown · 0 aligned` ("No destinations match these filters"). Click `Oceania` and scroll down: Abu Dhabi, Petra, Cairo, Doha, Dubai, Cape Town, Marrakech, Nairobi, Seychelles, Zanzibar, and Maldives all appear under `Oceania`.
   ![Result](screenshots/issue-001-result.png)

---

### ISSUE-002: Dream Builder `End date` and `Nights (7–21)` inputs do not stay synchronized

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | functional |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Changing `End date` does not recalculate `Nights (7–21)`, and changing `Nights (7–21)` does not update `End date`. Users can create and copy a `TBP1` Plan Code containing contradictory values (e.g., `startDate: "2027-06-03"`, `endDate: "2027-06-13"` [10 nights], `nights: 12`).

**Repro Steps**

1. Navigate to `https://trip-builder-delta.vercel.app/` (defaults: `06/03/2027` → `06/13/2027`, `Nights: 10`).
   ![Step 1](screenshots/issue-002-step-1.png)

2. Change `End date` to `06/18/2027` (15 nights after `06/03/2027`).
   ![Step 2](screenshots/issue-002-step-2.png)

3. Change `Nights (7–21)` to `14` and blur the input.
   **Observe:** `End date` remains `06/18/2027` while `Nights` is `14` and the sticky footer shows `14n`.
   ![Result](screenshots/issue-002-result.png)

---

### ISSUE-003: `Travelers` input ignores `max="6"` validation, submits `99`, and displays conflicting counts (`99 travelers` vs `6 travelers`)

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | functional |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Although `#dream-travelers` specifies `min="1" max="6"`, typing `0` clamps to `1` on blur while typing `99` is neither clamped nor blocked by form validation (unlike `Time value`, which displays an inline warning outside `0–250`). Submitting sends `"travelers": 99` to `POST /api/solve`. The resulting `ACTIVE QUERY` banner states `99 travelers`, while the trip report immediately below silently clamps to `6 TRAVELERS` / `6 travelers`.

**Repro Steps**

1. On `https://trip-builder-delta.vercel.app/`, enter `"10 days in London and Paris"` and set `Travelers` to `99`.
   ![Step 1](screenshots/issue-003-step-1.png)

2. Click `Build Trip Report` and wait for `/api/solve` (`200`).
   **Observe:** `ACTIVE QUERY` shows `10n · 99 travelers`, while the report eyebrow and subtitle directly underneath state `LIVE & CACHED TRIP REPORT · 6 TRAVELERS` and `6 travelers`.
   ![Result](screenshots/issue-003-result.png)

---

### ISSUE-004: Live trip report appends unrequested Athens stop and still offers `"Add Athens side-stop"` as an optional swap

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | functional |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Submitting `"10 days in London and Paris with great food and museums"` produces an itinerary for `Athens & London & Paris — 10 Nights (2027)` (`2n Athens + 4n London + 4n Paris`). Then, under `STEP 7 · OPTIONAL IDEAS — Extension scout`, the report still offers `Add Athens side-stop` (`WITHIN TRIP SWAP · NOT IN TOTAL`) even though Athens is already the first stop in the itinerary. (Similarly, `"Tokyo and Kyoto"` produced `Kyoto & Tokyo & Delhi & Agra — 10 Nights (2027)`.)

**Repro Steps**

1. Enter `"10 days in London and Paris with great food and museums"` and click `Build Trip Report`.
   ![Step 1](screenshots/issue-006-step-1.png)

2. Scroll down to `STEP 7 · OPTIONAL IDEAS — Extension scout`.
   **Observe:** `Add Athens side-stop` is listed as an unchecked optional swap even though Athens is already included as a 2-night stop.
   ![Result](screenshots/issue-006-result.png)

---

### ISSUE-005: Empty reward filter still adds hidden default `"Transferable Bank Points (Chase-style)"` on `Add reward`

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | ux |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Inside `Your cards & rewards`, filtering generic reward programs with a query that has zero matches (e.g., `"Marriott"`) empties the `<select>` dropdown so it appears blank. However, if the user enters an amount (`"50000 pts"`) and clicks `Add reward`, the form silently adds `"Transferable Bank Points (Chase-style): 50000 pts"` instead of disabling `Add reward` or showing a "No matching programs" state.

**Repro Steps**

1. Expand `Your cards & rewards (0 added)` on `https://trip-builder-delta.vercel.app/`.
   ![Step 1](screenshots/issue-005-step-1.png)

2. Type `Marriott` into `Filter reward programs` — observe the `<select>` dropdown becomes completely blank.
   ![Step 2](screenshots/issue-005-step-2.png)

3. Type `50000 pts` into `Amount / credit (e.g. 60,000 pts)` and click `Add reward`.
   **Observe:** A pink pill for `Transferable Bank Points (Chase-style): 50000 pts ×` is added despite zero matching options in the dropdown.
   ![Result](screenshots/issue-005-result.png)

---

### ISSUE-006: Live `/api/solve` latency exceeds 15 seconds for initial solve and weekday-window re-solve

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | performance |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (measured via Playwright network response timing) |

**Description**

Live `POST /api/solve` requests for `"10 days in London and Paris with great food and museums"` took `15,513 ms` (15.5s) on initial build and `15,141 ms` (15.1s) when clicking a weekday departure window (`Tue 2027-06-01 → 2027-06-11`), exceeding the 5s slow-response threshold by more than 3x. (By contrast, `"Tokyo and Kyoto"` completed in `252 ms`.)

**Repro Steps**

1. Navigate to `https://trip-builder-delta.vercel.app/` and enter `"10 days in London and Paris with great food and museums"`.
   ![Step 1](screenshots/issue-006-step-1.png)

2. Click `Build Trip Report` and observe network timing for `POST /api/solve` (`15,513 ms`), then click `Tue 2027-06-01 → 2027-06-11` (`15,141 ms`).
   ![Result](screenshots/after-date-window-click.png)

---

### ISSUE-007: Invalid Plan Code error renders in success-green styling

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | ux |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (step-by-step screenshots captured via Playwright) |

**Description**

Entering an invalid Plan Code (`"BADCODE"`) and clicking `Load Code` displays `"Invalid Dream Plan Code."` inside a green-bordered, green-tinted alert box — identical to the success banner `"Restored Dream Flow inputs losslessly."` — instead of red/amber error styling.

**Repro Steps**

1. Scroll to the `TBP1` Plan Code bar at the bottom of `https://trip-builder-delta.vercel.app/`.
   ![Step 1](screenshots/issue-004-step-1.png)

2. Enter `BADCODE` and click `Load Code`.
   **Observe:** `"Invalid Dream Plan Code."` appears in a green success-styled box.
   ![Result](screenshots/issue-004-result.png)

---

### ISSUE-008: Missing `/favicon.ico` causes HTTP 404 console error across routes

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | console |
| **URL** | https://trip-builder-delta.vercel.app/ |
| **Repro Video** | N/A (visible on initial page load) |

**Description**

Every initial navigation to `/`, `/explore`, and `/trips/lisbon-athens-summer-2027` requests `https://trip-builder-delta.vercel.app/favicon.ico`, which returns HTTP `404` and logs `Failed to load resource: the server responded with a status of 404 ()` in the browser console.

**Repro Steps**

1. Open DevTools Console / Network and navigate to `https://trip-builder-delta.vercel.app/` or `/explore`.
   **Observe:** `GET /favicon.ico` returns `404` and logs a console error.
   ![Result](screenshots/orient-home-desktop.png)

---

### ISSUE-009: Minor UI polish defects (card `<select>` chevron overlap, `SEYCHELLES` all-caps, `/explore` per-person wording)

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | visual |
| **URL** | https://trip-builder-delta.vercel.app/explore |
| **Repro Video** | N/A (static visual observations) |

**Description**

Three minor visual/copy polish issues observed:
1. On `/` inside `Your cards & rewards`, `"Chase Sapphire Reserve"` text collides directly with the `<select>` dropdown chevron, and the `Credits enrolled` checkbox uses a small unstyled browser checkbox unlike the styled pink checkbox above. (See `screenshots/issue-005-result.png`.)
2. On `/explore`, Seychelles displays its country name in all-caps (`SEYCHELLES · Oceania`), unlike all other cards which use Title Case.
3. In `/explore` London's detail modal, the summary states `"Observed flight + hotel for two is $2,466"` (`2 travelers · 1 room`), yet the default `1 person` split option displays `≈ $2,466 / person` rather than `≈ $2,466 total (1 payer)`.

**Repro Steps**

1. Navigate to `https://trip-builder-delta.vercel.app/explore` and search `"Seychelles"`.
   ![Seychelles Card](screenshots/issue-007-seychelles.png)

2. Search `"London"`, open the detail modal, and inspect the `SPLIT` control (`1 person` vs `2 ways`).
   ![London Modal](screenshots/explore-london-modal-dark.png)

---

## Verification Matrix (Passed Checks)

| Route / Workflow | Result | Notes |
|---|---|---|
| `/` Empty submit & `endDate < startDate` | Pass | Inline `⚠` alerts block submission (`Describe your trip`, `End date must be on or after the start date`). |
| `/` Time value `-5` / `999` & Nights `7–21` bounds | Pass | Clamps `Nights` to `7–21` on blur; blocks time values outside `0–250` with `⚠` alert. |
| `/` Plan Code `Copy Code` / `Load Code` roundtrip | Pass | Preserves prompt, nights, travelers, time value, and tradeoff chips losslessly. |
| `/` Cards search (53 cards), add/remove (`×`) | Pass | `Hyatt` filter returns 3 matches; adding/removing updates count `(0 added) ↔ (1 added)`. |
| `/` Live `"London and Paris"` report interactions | Pass | Presets (`$4,081` / `$4,643` / `$5,457`), hotel radios (`$4,278`), excursion toggles (`$4,643 → $4,679`), `Edit query` + `Return to report`, CSV/Summary/Offline HTML/Plan Code exports, `New trip` reset all work. |
| `/` Edge query `"Tokyo and Kyoto"` | Pass | No crash; clearly marks `Kyoto` & `Tokyo` hotels as `GAP (excluded)` with `REFRESH_PAUSED=true` and `Partial total · 4 unpriced items excluded`. |
| `/explore` Search, nights, Leaflet map, photos, modal close | Pass | `0` broken images after scroll; Leaflet tiles (`8/8`) render; `Escape` and `✕ Close` close cleanly. |
| `/trips/lisbon-athens-summer-2027` & `/trips/nonexistent-slug` | Pass | Presets, `2+2 split` (`$2,342 → $2,162`), Nafplio partial total, Travel Eraser (`$2,342 → $1,992`), CSV/Summary exports, and custom `404` page work cleanly. |
| Desktop (`1280x800`) + Mobile (`390x844`), Dark & Light themes | Pass | `0px` horizontal overflow and `0` uncaught JS `pageerror`s across all tested routes. |
