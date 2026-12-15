# Catalog expansion inputs — 23 places (Dec 15, 2026)

**All values are hand-set calibration priors, not measured.** A is on the v2
z-adjusted scale (Tokyo 9.5, Paris/London 9.4, Rome 9.1, Athens 8.4,
Prague 8.3, Macau 8.0 — UTILITY_V2_STATS.md), i.e. latent excursion quality
after platform×reviewer-origin×category adjustment, *not* raw stars.
τ is excursion tail-depth capacity (τ≈2.5 small, 4 mid, 6 deep;
N_eff ≈ soft count of high-z excursions implied by the v2 τ mapping).
Hotel $/night is a modeled mid-range room prior on the trips-1–5 scale
(London $210, Paris $220, Amsterdam $190, Rome $190, Prague $85,
Copenhagen $210, Stockholm $200), summer, 2 travelers sharing — quarantined
model dollars, never present as live prices. Purpose: unblock Europe-30 /
Asia corridor pools so expert-overlap failures stop being catalog gaps
(EXPERT_OVERLAP.md: Athens+Istanbul J=0.22 mostly pool gap; Prague-in-
Athens+Istanbul was corridor-pool failure, not utility).

## Inputs table

| Place | A prior | τ | N_eff≈ | Hotel $/n | Gateway / hop feasibility | Day-trip vs overnight | Established routes |
|---|---|---|---|---|---|---|---|
| Meteora (GR) | 8.2 | 2.2 | ~0.2 | 90 | Athens ~4h train/bus to Kalambaka; no useful airport. Long surface hop — corridor only with Athens/Thessaloniki | Overnight 1–2n (sunset/sunrise monasteries); Athens day-trip exists but ~8h round trip, penalize | Athens→Delphi→Meteora; Athens→Meteora→Thessaloniki |
| Delphi (GR) | 8.0 | 2.0 | ~0.1 | 95 | Athens ~2.5–3h bus | Day-trip arc from Athens, or 1n en route to Meteora | Athens→Delphi→Meteora; Athens→Delphi→Olympia (Peloponnese loop) |
| Nafplio (GR) | 7.8 | 2.5 | ~0.4 | 110 | Athens ~2h bus/car | Overnight 2n preferred; day-trip arc feasible | Athens→Nafplio (+Mycenae/Epidaurus day arcs)→Monemvasia/Mystras |
| Cappadocia (TR) | 8.8 | 3.5 | ~2 | 110 | Fly Istanbul→Kayseri/Nevşehir ~1.2h + transfer; overnight bus ~10h (avoid in model) | Overnight 2–3n, never day-trip (balloon dawn) | Istanbul→Cappadocia→Antalya; Istanbul→Cappadocia→Ephesus/Selçuk |
| Selçuk/Ephesus (TR) | 7.9 | 2.2 | ~0.2 | 80 | Izmir ~1h train; fly Istanbul→Izmir ~1h | Overnight 1–2n or day arc from Izmir/Kuşadası | Izmir→Selçuk→Pamukkale; Istanbul→Ephesus→Pamukkale→Antalya |
| Pamukkale (TR) | 7.7 | 2.0 | ~0.1 | 75 | Denizli airport + ~1h; Selçuk ~3h surface | Overnight 1n (travertines at open/close); day arc from Selçuk/Antalya long | Selçuk→Pamukkale→Antalya; Cappadocia→Pamukkale→Ephesus loop |
| Kanazawa (JP) | 8.3 | 3.0 | ~1.1 | 130 | Tokyo ~2.5h Hokuriku shinkansen; Kyoto ~2h | Overnight 2n | Tokyo→Kanazawa→Takayama/Shirakawa-go→Kyoto (Hokuriku arc); Tokyo→Kanazawa→Toyama |
| Takayama (JP) | 8.1 | 2.5 | ~0.4 | 120 | Nagoya ~2.5h rail; Kanazawa ~2.2h bus via Shirakawa-go | Overnight 1–2n | Kanazawa→Shirakawa-go (day arc)→Takayama→Nagoya/Kyoto |
| Kawaguchiko (JP) | 8.0 | 2.2 | ~0.2 | 150 | Tokyo ~2h bus/train | Overnight 1–2n (Fuji dawn view) or day arc from Tokyo | Tokyo→Kawaguchiko→Hakone→Kyoto; Tokyo day arc |
| Haeinsa (KR) | 7.6 | 1.8 | ~0 | 70 | Daegu ~1.5h bus; Busan ~2.5h | Day-trip arc from Daegu/Busan; 1n temple stay variant | Busan→Gyeongju→Haeinsa/Daegu→Seoul; Seoul→Haeinsa (long day, penalize) |
| Bruges (BE) | 8.4 | 2.8 | ~0.8 | 150 | Brussels ~1h rail; Eurostar London→Brussels ~2h | Overnight 2n preferred (day crowds); day arc from Brussels/Ghent | London→Brussels→Bruges→Amsterdam; Paris→Bruges→Amsterdam |
| Dresden (DE) | 8.0 | 3.0 | ~1.1 | 80 | Berlin ~2h rail, Prague ~2.5h — on-corridor | Overnight 2n; day arc from Berlin/Prague possible but wastes corridor position | Berlin→Dresden→Prague (classic rail corridor) |
| Lagos (PT, Algarve) | 7.9 | 2.8 | ~0.8 | 130 | Faro airport ~1h; Lisbon ~3.5h rail/bus | Overnight 2–3n (beach base), never day-trip | Lisbon→Lagos→Seville; Lisbon→Algarve (Lagos/Faro)→Seville→Granada |
| Suzhou (CN) | 8.2 | 2.8 | ~0.8 | 90 | Shanghai ~25–40min high-speed rail | Day-trip arc from Shanghai, or 1–2n (gardens at open) | Shanghai→Suzhou→Hangzhou; Beijing→Nanjing→Suzhou→Shanghai |
| Hualien/Taroko (TW) | 7.8 | 2.5 | ~0.4 | 90 | Taipei ~2–3h rail; no useful flight | Overnight 2n (Taroko day inside); not a Taipei day-trip in model | Taipei→Hualien→Taitung→Kenting/Kaohsiung (east-coast loop) |
| Vienna (AT) | 8.8 | 4.8 | ~7 | 120 | Own gateway (VIE); Prague ~4h rail, Budapest ~2.5h, Bratislava ~1h | Anchor, overnight 3–4n | Prague→Vienna→Budapest; Vienna→Salzburg→Munich; Danube Vienna→Bratislava (day arc)→Budapest |
| Budapest (HU) | 8.6 | 4.5 | ~5.4 | 85 | Own gateway (BUD); Vienna ~2.5h rail | Anchor, overnight 3–4n. Cheap-bed gravity watch: $85 hotel + high A is the Prague-9n profile — τ cap must bind | Vienna→Budapest→Krakow; Prague→Vienna→Budapest |
| Copenhagen (DK) | 8.7 | 4.2 | ~4.1 | 210 | Own gateway (CPH); Malmö ~40min rail (day arc), Hamburg ~4.5h | Anchor, overnight 3–4n | Copenhagen→Malmö (day arc)→Stockholm; Hamburg→Copenhagen→Stockholm |
| Stockholm (SE) | 8.7 | 4.5 | ~5.4 | 200 | Own gateway (ARN); Copenhagen ~5h rail; overnight ferries Tallinn/Helsinki | Anchor, overnight 3–4n | Copenhagen→Stockholm→Tallinn/Helsinki (ferry); Stockholm→Oslo |
| Dublin (IE) | 8.3 | 3.8 | ~2.8 | 180 | Own gateway (DUB); London ~1.2h flight, Edinburgh ~1h | Overnight 2–3n anchor/extension | Dublin→Galway→Cliffs (west loop); London→Dublin→Edinburgh |
| Edinburgh (UK) | 8.6 | 4.0 | ~3.4 | 170 | Own gateway (EDI); London ~4.5h rail / 1.2h flight | Overnight 2–4n | London→York→Edinburgh→Highlands; Dublin→Edinburgh |
| Florence (IT) | 8.9 | 4.2 | ~4.1 | 180 | Rome ~1.5h high-speed rail; own small airport (FLR) | Overnight 2–4n; Tuscany towns as day arcs from Florence | Rome→Florence→Venice; Florence→Siena/San Gimignano (day arcs) |
| Porto (PT) | 8.4 | 3.5 | ~2 | 120 | Own gateway (OPO); Lisbon ~3h rail | Overnight 2–3n | Lisbon→Porto→Douro (day arc)→Santiago de Compostela; Porto→Lisbon→Lagos |

## Reading notes / integration guidance

1. **Two classes.** Anchors (Vienna, Budapest, Copenhagen, Stockholm,
   Dublin, Edinburgh, Florence, Porto — A≥8.3, τ≥3.5, own gateway or
   ≤1.5h from one) can take anchor floors and open-jaw endpoints.
   Corridor extensions (the other 15) should enter pools only via their
   listed corridor — this is the constraint whose absence put Prague in
   Athens+Istanbul. Cappadocia is the exception: extension-class
   logistics, anchor-class A/τ.
2. **Day-trip arcs need utility credit, not just 1n permission**
   (UTILITY_V2_STATS finding 4). Delphi, Haeinsa, Suzhou, Bruges-from-
   Brussels, Malmö-style arcs: sight value without a bed. Until the
   credit exists, expect the optimizer to force 2n overnights here —
   flag, don't tune B/μ to compensate.
3. **Cheap-bed gravity watch:** Budapest ($85, A 8.6), Dresden ($80),
   Pamukkale/Selçuk/Haeinsa ($70–80) replicate the Prague profile.
   τ values above are deliberately not inflated; if any takes ≥6n in
   14n at re-anchored λ, that's a form failure to report, not a prior
   to quietly raise.
4. **Seasonality not modeled:** Lagos/Hualien beach value, Cappadocia
   balloons, Kawaguchiko Fuji visibility, Edinburgh August (Festival —
   hotel prior understates), Copenhagen/Stockholm winter daylight.
   Priors are summer; label any non-summer run.
5. **Z-offset cells:** GR/TR/BE/DE/PT/AT/HU/DK/SE/IE/UK/IT = EU baseline
   (+0) until measured; JP +0.5, KR +0.3, CN +0.2…+1.2 by city,
   TW +0.7 per asia-1/asia-2 mapping. A priors above already include
   the offset — do not add it again.
6. **Validation:** expert-overlap rerun is the test — Athens+Istanbul
   J should rise from 0.22 toward Asia's 0.65 with Meteora/Delphi/
   Cappadocia/Selçuk/Pamukkale in-pool + corridor constraint; if it
   doesn't, utility form is binding (EXPERT_OVERLAP falsifier).
   τ priors must eventually beat log-population on published itinerary
   nights or be dropped (CITY_QUALITY_ZSCORE gate).
