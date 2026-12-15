# UI Template — Robbie Honeymoon Snapshot (Jacob: best UI so far, Dec 14, 2026 22:40 EST)

Reference artifact: `robbie-honeymoon-trip` (shared https://muse.ai/s/robbie-honeymoon-trip-xhxx6xqxlxjg1xqxqxb/GpOk86WInWWicFHNFbdpgKOy-Tk7OGRKk699PoEoudI)
Use as template for trip reports/snapshots going forward. Supersedes Five Cities as UI template for single-trip reports; Five Cities remains grid/city template.

## Layout
- Clean centered hero: title, route pills (stop · nights), freshness banner (prices checked date, will move)
- Section nav in hero (Excursions & sights / Getting between stops visible above fold mobile)
- Sticky total bar: selected total always visible, recalculates live on every toggle
- Centered display text/headings, body left for scanning; soft single accent, no pink/blue segmented border, pink text accent liked
- Mobile-first: full-width cards, no overflow, 44px touch targets, date pills stacked full-width

## Sections in order
1. Hero + route pills + freshness + nav + sticky total
2. Stops with hotel picks: value/luxury preset toggle, per-stop picks, 2+2 split toggles, gross/credit/net, perks, cancellation
3. Ways to shape it: Stretch / Live large / Slow & deep modes with give-up stated; itinerary-shape alternatives (unpriced = out of total, partial-total relabel)
4. Payment routing per stop: credits, contingent stacking flagged, eraser/points toggles
5. Excursions & sights: prominent, grouped by stop, anchors on (couple across trip), luxury/unusual add-ons off, full browsable list
6. Getting between stops: hops with verified fare or named gap + documented leads
7. Breakdown + CSV/copy-summary/PDF export, one truth ledger
8. Extension scout at bottom: within-trip swaps/day trips vs contingent flight-change, give-up each, unpriced gaps out of totals
9. Gaps named reason-coded, estimate quarantined out of totals/exports

## Photos
- Real photos depicting actual place/experience, 16:10 large cards, full-width phone / two-across desktop
- No repeats, no AI imagery, no Wikipedia/illustrative/caption text; no-photo clean card beats wrong photo
- Locally stored assets, no expiring remote URLs

## Interaction rules
- Every toggle recalculates total + breakdown live; credits capped correctly
- Truth labels: source + fetched-at, contingent flagged, gaps never estimated into totals
- Static snapshot renders once, no refresh loop, no dev/verification/live controls, no account data
