# Dogfood Report: TripBuilderPort (New Zealand Photos & Core Flows)

| Field | Value |
|-------|-------|
| **Date** | 2026-12-16 |
| **App URL** | `http://127.0.0.1:3000` |
| **Session** | `2026-12-16-nz-photos` |
| **Scope** | Primary NZ Dream Builder flow (`/`), Explore 110 NZ city sheets (`/explore`), Sample Trip Report (`/trips/lisbon-athens-summer-2027`), photo uniqueness & fallback verification, presets/totalbar, dark/light theme, `390x844` mobile layout, console/network audit |

## Summary

| Severity | Open | Resolved & Verified | Total Logged |
|----------|------|---------------------|--------------|
| Critical | 0 | 0 | 0 |
| High | 0 | 0 | 0 |
| Medium | 1 | 1 (`ISSUE-001`) | 2 |
| Low | 1 | 0 | 1 |
| **Total** | **2** | **1** | **3** |

## Verification Coverage & Photo-Uniqueness Proof

- **Console, Page & Network Health:** `0` console errors, `0` uncaught page errors, `0` HTTP `>=400` responses, and `0` broken images across `/`, `/explore`, and `/trips/lisbon-athens-summer-2027` (including post-fix re-check of `ISSUE-001`).
- **1. Primary NZ Report on `/` (`"12 day trip to new zealand"`, `12` nights):**
  - `POST /api/solve` returned `200`; itinerary stops are strictly **Auckland** (6 nights) and **Queenstown** (6 nights). (Bora Bora appears only as an optional, quarantined `"Add Bora Bora side-stop"` card in Step 7 Extension Scout, not in itinerary stops.)
  - **Hotels (`.hotel`):** `6/6` rendered as text-only `Live Quote Pending` (`GAP`) cards (`REFRESH_PAUSED=true`) — `0` hotel thumbnails, `0` repeats, `0` broken images.
  - **Excursions (`.exc`):** `16/16` rendered cleanly (`8` Auckland, `8` Queenstown):
    - `10/10` photo-backed cards rendered **10 unique** sprite frames (`thumbs/d096.webp`, `exc/d096.webp`, `thumbs/d097.webp`, `exc/d097.webp` with distinct `backgroundPosition` values) — **`0` repeated photos** per stop and across the entire report.
    - `6/6` unphotographed cards rendered `.exc-no-photo` fallback cards (`"Verified details below · photo pending"`) cleanly with `0` broken icons.
  - **Sticky `.totalbar` & Excursions:** Toggling an excursion card updated `.totalbar` from `$5,926` to `$5,850`.
  - **Screenshots:** `screenshots/02-nz-report-hero-stops-desktop.png`, `screenshots/03-nz-report-hotels-desktop.png`, `screenshots/04-nz-report-excursions-desktop.png`, `screenshots/04b-nz-report-exc-no-photo.png`, `screenshots/05-nz-report-hero-stops-mobile.png`, `screenshots/06-nz-report-hotels-mobile.png`, `screenshots/07-nz-report-excursions-mobile.png`, `screenshots/14b-nz-luxury-preset-fixed.png`.
- **2. Explore 110 (`/explore` — `"New Zealand"`):**
  - Search `"New Zealand"` filtered to **Auckland** (`MISSING_HOTEL`) and **Queenstown** (`UNPRICED_BOTH`) with distinct city hero images (`screenshots/08-explore-nz-search.png`).
  - Both city sheets rendered functional **Leaflet** maps (`8/8` OSM tiles loaded in Auckland; `6/6` OSM tiles loaded in Queenstown).
  - After clicking `"Show all 9 excursions"` (Auckland) and `"Show all 10 excursions"` (Queenstown):
    - **Hotels (`.fc-hotel-pick`):** `0` in Auckland (`MISSING_HOTEL`), `0` in Queenstown (`UNPRICED_BOTH`). Checked aligned city **Rome** (`2` `.fc-hotel-pick` rows: text-only, `0` repeated thumbnails).
    - **Excursions (`.fc-exc-row`):**
      - **Auckland (`9` total):** `5/5` photo-backed rows used **5 unique** `spriteUrl + backgroundPosition` combinations (`0` repeats); `4/4` rendered `"Photo withheld"`.
      - **Queenstown (`10` total):** `6/6` photo-backed rows used **6 unique** `spriteUrl + backgroundPosition` combinations (`0` repeats); `4/4` rendered `"Photo withheld"`.
  - **Screenshots:** `screenshots/09-explore-auckland-sheet.png`, `screenshots/09b-explore-auckland-excs.png`, `screenshots/09-explore-queenstown-sheet.png`, `screenshots/09b-explore-queenstown-excs.png`.
- **3. Secondary Sanity Sweep (`/trips/lisbon-athens-summer-2027`, Theme & `390px` Mobile):**
  - `/trips/lisbon-athens-summer-2027` (`200`): `6/6` `.hotel` photos (`lis-value/mid/lux.jpg`, `ath-value/mid/lux.jpg`) and `4/4` `.exc` photos (`exc-sintra/alfama-food/acropolis/sounion.jpg`) loaded once scrolled into view (`loading="lazy"`) with **0 repeats** and **0 broken images** (`screenshots/11-lisbon-athens-desktop.png`, `screenshots/11b-lisbon-athens-hotels.png`, `screenshots/11c-lisbon-athens-excs.png`).
  - Dark/Light theme toggle worked cleanly on `/`, `/explore`, and `/trips/lisbon-athens-summer-2027` (`screenshots/04c-nz-report-theme-toggled.png`, `screenshots/10b-explore-light-mode.png`).
  - Mobile `390x844` horizontal overflow (`scrollWidth <= clientWidth`): `390 <= 390` (`0` overflow) on `/`, `/explore`, and `/trips/lisbon-athens-summer-2027`.

---

## Issues

### ISSUE-001: Preset tier buttons fail to synchronize per-stop hotel radio selections on GAP-hotel reports

| Field | Value |
|-------|-------|
| **Status** | Resolved & Verified |
| **Severity** | medium |
| **Category** | functional |
| **URL** | `http://127.0.0.1:3000/` (embedded New Zealand trip report) |
| **Repro Video** | N/A (state mismatch captured via sequential screenshots) |

**Description**

Originally, on the generated New Zealand trip report (`/`), where all per-stop hotel picks are `Live Quote Pending` (`GAP`) placeholders, clicking the **Mid-Range** or **High Cost (Luxury)** trip preset card updated the preset card's `SHOWING` badge, **but left the per-stop hotel radio selections stuck on Value** (`Auckland Value Hotel — Live Quote Pending` and `Queenstown Value Hotel — Live Quote Pending`).

**Fix Verification (2026-12-16 Re-check on Rebuilt Server)**

1. Submitted `"12 day trip to new zealand"` (`12` nights) on `http://127.0.0.1:3000/` (`POST /api/solve` `200`). Initial default (`Mid-Range`) had `auckland-mid` and `queenstown-mid` selected (`radioChecked: true`, `class="hotel selected"`).
2. Clicked **Mid-Range** → `auckland-mid` and `queenstown-mid` remained selected cleanly.
3. Clicked **High Cost (Luxury)** → per-stop hotel radios switched cleanly to `auckland-luxury` and `queenstown-luxury` (`radioChecked: true`, `class="hotel selected"`).
   ![Verified Luxury preset hotel selection](screenshots/14b-nz-luxury-preset-fixed.png)
4. Clicked **Low Cost (Value)** → per-stop hotel radios switched back cleanly to `auckland-value` and `queenstown-value` (`radioChecked: true`, `class="hotel selected"`), with `0` console/page/HTTP errors.

**Original Repro Steps (Historical)**

1. Navigate to `http://127.0.0.1:3000/`, enter `"12 day trip to new zealand"`, set `#dream-nights` to `12`, and click **Build Trip Report**.
   ![Step 1 - Initial NZ hotels state](screenshots/03-nz-report-hotels-desktop.png)

2. Scroll to Step 1 Stays and click **High Cost (Luxury)**. Observe the `SHOWING` badge moves to `High Cost (Luxury)`.
   ![Step 2 - High Cost Luxury preset showing](screenshots/05-nz-report-hero-stops-mobile.png)

3. Scroll down to **Hotel picks in Auckland** and **Hotel picks in Queenstown**.
   ![Step 3 - Value hotel still selected prior to fix](screenshots/14-nz-luxury-preset-hotel-state.png)

---

### ISSUE-002: `#dream-nights` silently clamps out-of-range values (`0`, `3`, `4`, `5`) to `7` without feedback, overriding short-trip prompts

| Field | Value |
|-------|-------|
| **Status** | Open |
| **Severity** | medium |
| **Category** | functional / ux |
| **URL** | `http://127.0.0.1:3000/` |
| **Repro Video** | N/A |

**Description**

The `#dream-nights` input (`min="7"`, `max="21"`, labeled `Nights (7–21)`) does not display any inline validation error when a user enters a value below `7` (such as `0` or `3`) and clicks **Build Trip Report**. Instead, the UI accepts the submission with `#dream-nights` displaying `0` or `3`, while the `POST /api/solve` payload silently overrides `nights` to `7` (`2027-06-03 -> 2027-06-10`). For `"3 day trip to Tokyo"`, even though `parsedIntent.nightsHint` is correctly parsed as `3` and `targetCities` is `["Tokyo"]`, the silent clamp to `7` causes the solver to return a multi-country 7-night itinerary (`Delhi & Agra & Tokyo & Hong Kong — 7 Nights (2027)`) instead of a 3-day Tokyo trip or an inline validation warning.

**Repro Steps**

1. Navigate to `http://127.0.0.1:3000/`.
   ![Step 1 - Home Dream Builder form](screenshots/01-home-initial-desktop.png)

2. Enter `"3 day trip to Tokyo"` in the dream prompt textarea and set `#dream-nights` to `0` (or `3`).

3. Click **Build Trip Report** and inspect the `POST /api/solve` payload and rendered report.
   ![Step 3 - Silent clamp produces 7-night Delhi, Agra, Tokyo, Hong Kong trip](screenshots/13-tokyo-zero-nights-bug.png)

4. **Observe:** No validation message is shown (unlike empty-prompt submit, which properly shows `"⚠ Describe your trip..."`), `POST /api/solve` silently sends `"nights": 7`, and the report renders `Delhi & Agra & Tokyo & Hong Kong — 7 Nights (2027)`.

---

### ISSUE-003: Waiheke Island excursion displays an off-topic "ducks crossing" road sign photo

| Field | Value |
|-------|-------|
| **Status** | Open |
| **Severity** | low |
| **Category** | content / visual |
| **URL** | `http://127.0.0.1:3000/` and `http://127.0.0.1:3000/explore` |
| **Repro Video** | N/A (static media asset issue) |

**Description**

The excursion **"Waiheke Island: ferry + winery/beach day"** renders a yellow diamond **"ducks crossing" traffic sign** photograph (`thumbs/d096.webp` at `backgroundPosition: 50% 50%`, attributed to `AlasdairW · CC BY-SA 3.0`) instead of a photograph depicting Waiheke Island, a ferry, vineyards, or beaches. This appears consistently on both the Dream Builder NZ report (`/`) and the Explore 110 Auckland sheet (`/explore`).

**Repro Steps**

1. Build `"12 day trip to new zealand"` (`12` nights) on `/` and scroll to **Excursions & sights → Auckland**.
   ![Step 1 - Waiheke Island card on NZ report](screenshots/04-nz-report-excursions-desktop.png)

2. Navigate to `/explore`, search `"New Zealand"`, click **Auckland**, and inspect **Excursions & sights**.
   ![Step 2 - Waiheke Island card in Explore 110 Auckland sheet](screenshots/09b-explore-auckland-excs.png)

3. **Observe:** Both views display the yellow "ducks crossing" road sign photo for `"Waiheke Island: ferry + winery/beach day"`.
