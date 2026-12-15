# Guilin route pricing — live-ish check (Dec 15, 2026)

Analysis only, no booking. Jacob + brother, twin room, Jacob pays both.
**Truth label: NOT exact-night live quotes.** April 2027 China rail tickets
are not on sale (12306 sells ~15 days out; Hong Kong direct trains cited
below open 15 days ahead), and no exact-night hotel inventory was pulled
for Apr 2027. Figures are Dec 2026 published fares/ranges from named
sources, fetched Dec 15, 2026. Treat as planning ranges, re-price when
booking windows open. FX ~¥6.7–7.0/$ per sources.

## Variants (exact nights, 21n Mar 31–Apr 21, 2027)

| Variant | Itinerary | Guilin nights/dates | Modeled total |
|---|---|---|---:|
| A. Keep Zhangjiajie + Guilin | Beijing 4 (Mar31–Apr4) → Xi'an 2 → Chengdu 3 → Chongqing 3 → Zhangjiajie 3 (Apr12–15) → Guilin/Yangshuo 3 (Apr15–18) → Hong Kong 3 | 3n Apr 15–18 | $3,340 |
| B. Drop Zhangjiajie (no must-hits) | Beijing 5 → Chengdu 4 → Chongqing 4 → Guilin/Yangshuo 4 (Apr13–17) → Hong Kong 4 | 4n Apr 13–17 | $3,502 |
| C. Expert canonical | Beijing 5 → Xi'an 4 → Chengdu 5 → Guilin/Yangshuo 5 (Apr14–19) → Hong Kong 2 | 5n Apr 14–19 | $3,374 |

Modeled totals from CHINA_UTILITY.md / china-rankings.csv (quarantined
model dollars, 2 travelers, excl. long-haul/food/excursions/visas).

## Hotels Guilin/Yangshuo, twin mid-range

Model input was $85/night. Published ranges (fetched Dec 15, 2026):

- Central Guilin mid-range ¥430–720 / $60–100/night; city budget
  ¥180–320; Sheraton-class ¥400–600 (insiderchinatravel.com,
  duanwai.com guides, updated Dec 2026).
- Yangshuo West Street ¥250–580 / $35–80; Yulong River boutique
  ¥800–2,000 / $110–280 (insiderchinatravel.com).
- Booking.com sample read Dec 7, 2026 for Mar 16/20, 2027, room for
  two: central Guilin comfortable ¥250–590, Yangshuo town ¥280–950,
  Yulong ¥300–700 (greatwideopen.blog). April is shoulder/cruise
  season; expect upper half, not May Day doubling.
- Named mid-range: Guilin Bravo ¥400–650 ($60–97), Hilton Garden Inn
  Yangshuo ¥550–900 ($82–134), voco Yangshuo ¥600–1,000 ($90–149)
  (opentravelguide.com).

Planning number: **$60–100/night twin** (Guilin city or Yangshuo town),
vs $85 modeled — model is fair, slightly high for city, low for
riverside boutique. Segment: A 3n $180–300 (modeled $255);
B 4n $240–400 (modeled $340); C 5n $300–500 (modeled $425).
Gap: exact Apr 15–18 / 13–17 / 14–19 twin availability and taxes/fees
not verified; foreigner-registration and twin-bed configuration to
confirm per property.

## Hops (fares per person, 2nd class/economy; door hours incl. buffers)

Door = access + buffer (90 min domestic flight; rail station ~45–60 min
incl. security; Hong Kong West Kowloon immigration) + ride + egress.
Yangshuo egress adds ~1–1.5h vs Guilin city (~40 min from Guilin West).

| Hop | Mode | Ride | Fare pp | ×2 | Door hrs |
|---|---|---:|---:|---:|---:|
| Zhangjiajie West → Guilin North | Direct bullet D3967 daily | ~7h | ¥342–345 (~$51) | ~$102 | ~8.5 Guilin / ~9.5 Yangshuo |
| Zhangjiajie → Guilin via Changsha | G-train transfer | ~5h45–7h30 | ¥359–485 ($54–72) | $108–144 | ~7.5–9 |
| Zhangjiajie → Guilin | Flight | no direct; 1-stop | ¥1,800+ | $540+ | 7–9, dominated — do not fly |
| Chongqing West → Guilin West | G/D train, ~4/day | 3h45–3h57 | ¥340–370 ($51–55) | $102–110 | ~5.5 Guilin / ~6.5 Yangshuo |
| Chengdu → Guilin | Direct flight ~3/day | ~1h50 | ¥500–1,100 ($75–164) | $150–328 | ~5.3 (1h access+1.5h buffer+egress) |
| Chengdu East → Guilin | G/D train ~22/day | 5–7.5h | ¥420–538 ($63–80) | $126–160 | ~6.5–8.5 |
| Guilin West → Hong Kong West Kowloon | Direct G905/907/917, 3/day | 3h11–3h16 | ¥415–450 ($62–67) | $124–134 | ~5.0–5.5 |
| Guilin → Guangzhou South | G train frequent | ~2h10 | ¥200–235 ($30–35) | $60–70 | ~3.5 |
| Guangzhou South → Hong Kong | G train | ~47–60m | ¥215 ($32) | $64 | transfer route total ~5.5–6 |

Sources fetched Dec 15, 2026: travelchinaguide.com Zhangjiajie–Guilin
(updated Jun 2, 2026), Chengdu–Guilin, Hong Kong–Guilin (Jul 7, 2026);
chinatravel.city Guilin–Hong Kong verified vs 12306 Oct 14, 2026
listing (¥415–450, 3h11–16); chinahighlights.com HK–Guilin schedule
updated Feb 10, 2026; rome2rio Chongqing West–Guilin (crawled ~Dec 15,
2026). Gaps: Apr 2027 timetables/fares not published; D3967 single
daily departure (~07:12) is a schedule risk; Hong Kong direct trains
sell out fast in season per insideguilin.com — Guangzhou transfer is
the fallback at similar fare.

## Comparison vs modeled

- **Variant A ($3,340 modeled):** Guilin segment live-ish = hotel
  $180–300 + ZJJ→Guilin ~$102–144 + Guilin→HK $124–134 =
  **$406–578 cash, ~13.5–15 door-hours for the two hops.** Model's
  ~8h ZJJ→Guilin door estimate is confirmed (8.5–9.5h to Yangshuo);
  geometry verdict stands. Hotel input fair.
- **Variant B ($3,502 modeled):** segment = hotel $240–400 +
  Chongqing→Guilin $102–110 + Guilin→HK $124–134 = **$466–644,
  ~10.5–12 door-hours.** Cheapest hops of the three; modeled total is
  highest only because Hong Kong gets 4 expensive nights.
- **Variant C ($3,374 modeled):** segment = hotel $300–500 +
  Chengdu→Guilin $126–160 train (or $150–328 flight) + Guilin→HK
  $124–134 = **$550–794 train, ~11.5–14 door-hours.**

No variant's Guilin segment breaks the modeled ranking: A remains
hop-penalized, B's cost is Hong Kong beds not Guilin, C pays an extra
hotel night + longest inbound. If Guilin is added, B-shape
(Chongqing→Guilin train 3h45, Guilin→HK direct 3h11) is the efficient
geometry; keeping Zhangjiajie AND Guilin costs a full travel day
(~7h train) for the swap. Re-price exact nights when 12306 opens
(~15 days out) and hotel inventory for Apr 2027 is pulled live.
