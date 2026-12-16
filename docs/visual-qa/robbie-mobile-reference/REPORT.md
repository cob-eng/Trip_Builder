# Robbie Mobile Reference (390x844)

- **Source:** `static-examples/robbie-honeymoon-trip.html`
- **Viewport:** `390x844` (DPR 2, mobile)
- **Document Size:** `390x43466px` (horizontal overflow: `0px`)
- **Rendered Images:** `25` total, `0` broken

## Captured Reference Views

| Section | Scroll Y | File |
| --- | ---: | --- |
| Hero | 0px | `docs/visual-qa/robbie-mobile-reference/01-hero.png` |
| Stops & Hotels | 1910px | `docs/visual-qa/robbie-mobile-reference/02-stops-hotels.png` |
| Excursions | 22849px | `docs/visual-qa/robbie-mobile-reference/03-excursions.png` |
| Transport | 21423px | `docs/visual-qa/robbie-mobile-reference/04-transport.png` |
| Breakdown & Sticky Total | 35940px | `docs/visual-qa/robbie-mobile-reference/05-breakdown-sticky.png` |
| Extensions & Export | 40487px | `docs/visual-qa/robbie-mobile-reference/06-extensions.png` |

## Photo Features to Mirror

1. **Prominent Real Hero & Stop/Hotel Imagery:** Full-bleed or full-width (`width: 100%`) real location photos with `object-fit: cover`, crisp rounded corners, and zero horizontal overflow at `390px`.
2. **16:10 Excursion Cards:** Landscape `16:10` (`aspect-ratio: 16 / 10`) photo frames on excursion cards with `object-fit: cover` and `loading="lazy"` + explicit `width`/`height` attributes to prevent CLS.
3. **Experience-Conveying Captions & Alt Text:** Captions describe the sensory experience of being there (recognizable landmark/streetscape/activity), never Wikipedia photo-page links or generic stock labels.
4. **Zero Repeats / Honest Named Gaps:** Every city and excursion renders a distinct, accurate cached real image; if an accurate licensed image is unavailable, render a clean named-gap text card instead of a duplicate or generic image.
5. **Sticky Total Unaffected:** Sticky total bar remains compact, unobtrusive, and non-overlapping while scrolling past photo-rich cards on `390x844`.

## Observed Image Geometry Sample (first 12)

| # | Render Size | Ratio | Object-Fit | Parent Class | Alt (truncated) |
| ---: | --- | ---: | --- | --- | --- |
| 0 | 354x266 | 1.33 | cover | `stop` | The Acropolis and Parthenon above Athens at golden hour |
| 1 | 354x266 | 1.33 | cover | `stop` | Chania's Venetian harbor with colorful waterfront buildings and boats |
| 2 | 354x266 | 1.33 | cover | `stop` | The Venetian Koules Fortress at the entrance to Heraklion harbor |
| 3 | 354x266 | 1.33 | cover | `stop` | Whitewashed cliffside buildings of Oia above the Santorini caldera |
| 4 | 354x266 | 1.33 | cover | `stop` | The Eiffel Tower and the Seine in Paris at dusk |
| 5 | 352x220 | 1.6 | cover | `exc` | The Parthenon's Doric columns seen from below on the Acropolis |
| 6 | 352x220 | 1.6 | cover | `exc` | The original Caryatid statues displayed in the Acropolis Museum |
| 7 | 352x220 | 1.6 | cover | `exc` | The Temple of Poseidon columns at Cape Sounion at sunset over the Aegean |
| 8 | 352x220 | 1.6 | cover | `exc` | Spice and dry-goods stalls on Evripidou Street in Athens |
| 9 | 352x220 | 1.6 | cover | `exc` | Chania's Egyptian Lighthouse on the harbour breakwater at sunset |
| 10 | 352x220 | 1.6 | cover | `exc` | Aerial view of Balos Lagoon's turquoise water and sandbar below Gramvousa |
| 11 | 352x220 | 1.6 | cover | `exc` | Pink-tinged sand and shallow turquoise water at Elafonissi Beach |
