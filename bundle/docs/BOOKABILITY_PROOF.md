# Bookability Proof — Trip Optimizer
Pre-registered: 2026-12-14 07:41 EST (America/New_York), BEFORE any live price verification in this run.
Coordinator: bookability-proof subagent. Checker independent from price agents.
Hard limits: NO bookings/purchases/holds/transfers/signups/payment entry. Stop at checkout total. Rate-limit stop per provider (Duffel 429 previously). Member prices disclosed. Unverified flagged.

## 1. Pre-registered protocol
Cities (none in five-city page London/NYC/Tokyo/Berlin/Sao Paulo): Lisbon, Marrakech, Cusco, Queenstown, Reykjavik. No swaps — spans Europe/Africa/S.America/Oceania/N.Atlantic, nonstop+1-stop+domestic-hop, riad/boutique/chain, timed-ticket sight (Machu Picchu).
Party: 2 travelers, Washington DC (WAS: IAD/DCA/BWI), economy, 7 nights, 1 room Twin/Double, location-first mid-range hotel.
Fixed dates (Mon–Mon, shoulder, inside ~330d flight / hotel booking windows from 2026-12-14):
- Lisbon Mon 2027-05-10 → Mon 2027-05-17
- Marrakech Mon 2027-04-12 → Mon 2027-04-19 (post-Ramadan)
- Cusco Mon 2027-05-17 → Mon 2027-05-24 (dry season; Machu Picchu 2027 tickets on sale 2026-12-15 per research file — excursion may be not-yet-bookable by 1 day, counts honestly)
- Queenstown Mon 2027-03-15 → Mon 2027-03-22 (autumn shoulder)
- Reykjavik Mon 2027-09-13 → Mon 2027-09-20 (aurora shoulder)

Line items per city (15 total): (a) round-trip flight for 2, (b) 7n hotel total, (c) one signature excursion for 2.
Bookable = ALL of: selectable specific option (named flight/property/ticket, dates, 2 pax); total incl taxes/fees for 2 shown; room/ticket type matches spec (Twin/Double, refundable-or-terms-stated; excursion date/entrance type); cancellation terms stated; reaches checkout/payment step (or official ticket selection step) without paying/signing up. Login-wall-only price = NOT bookable (taxonomy: login wall), member price disclosed separately.
Pass thresholds (pre-registered, checker target): PASS iff >=90% of 15 line items bookable (i.e. >=14/15) AND >=90% of bookable items within 2% of blind quote AND no P0 (phantom option, hidden-fee >5%, wrong room/ticket presented as match, dead link as sole path). Otherwise FAIL with P0 list. Price error = (verified-quoted)/quoted.
Failure taxonomy: sold out / not yet on sale, price drift >2%, wrong room/ticket, hidden fees, dead link, login wall, no selectable option in tool (band-only), rate-limited/unverifiable.
Totals recomputed second way by checker (component sum vs quoted total; per-person x2, per-night x7 + taxes).

## 2. Blind tool quotes (recorded 2026-12-14 07:41 EST, before verification)
Source: tool research bands in research-europe-100.md / research-africa-me-oceania-100.md / research-americas-100.md (Dec 13, 2026 snapshot model). Quote = band midpoint per component. Excursion = modeled allowance for 2, unverified. NOTE structural finding already: tool gives bands, not named selectable flight/property for these cities — verification therefore tests (i) band accuracy vs cheapest spec-matching bookable option, and (ii) flags band-only as builder P0 if no selectable option exists in artifact.
| City | Flight quote 2pax | Hotel quote 7n | Excursion quote 2pax | Quoted total |
|---|---|---|---|---|
| Lisbon | $1,550 ($775pp, band 550-1000) | $1,330 ($190/nt, 150-230, Baixa-Chiado/Principe Real) | $80 Sintra day | $2,960 |
| Marrakech | $1,730 ($865pp, 650-1080) | $980 ($140/nt, 80-200 Medina riad) | $60 Majorelle/YSL | $2,770 |
| Cusco | $1,790 ($895pp, 660-1130) | $700 ($100/nt, 60-140 San Blas/Plaza) | $94 Machu Picchu entry ($47pp) | $2,584 |
| Queenstown | $3,750 ($1,875pp, 1353-2335) | $1,295 ($185/nt, 150-215 CBD) | $300 Milford Sound day | $5,345 |
| Reykjavik | $1,450 ($725pp, 500-950) | $1,820 ($260/nt, 200-320 101/Old Harbour) | $180 Golden Circle | $3,450 |

## 3. Live verification (fetched 2026-12-14 07:42-07:44 EST, no bookings/payments, no 429s)
Full evidence + verbatim URLs + candidate logs: bookability/{lisbon,marrakech,cusco,queenstown,reykjavik}.md
| City | Flight verified/2 | Hotel verified/7n | Excursion verified/2 | Notes |
|---|---|---|---|---|
| Lisbon | $1,812.58 RAM via CMN (+16.94%, in-band) | $1,188.71 Borges Chiado MEMBER (-10.62%, in-band); free-cancel Twin $1,314.07 (-1.20%) | $78.87 nominal DIY Sintra (-1.41%), May slot NOT proven | total $3,080.16 vs $2,960 (+4.06%) |
| Marrakech | $1,511.58 AA/Iberia Basic (-12.63%, in-band) | $264.27 Riad Flouris public (-73.03%, BELOW band) | $60.57 Majorelle+YSL (+0.95%), Apr slot/login-to-pay unverified | total $1,836.42 vs $2,770 (-33.70%) |
| Cusco | $1,871.48 AA Main (+4.55%, in-band) | $249.48 Hostal Tu Hogar MEMBER-mode (-64.36%, BELOW band) | ~$93.95 Machu Picchu expected, NOT on sale for May until ~2026-12-22 | flight+hotel $2,120.96 |
| Queenstown | $2,717.98 AA/Qantas Basic (-26.30%, in-band barely) | $600.19 Reavers Lodge (-53.02%, BELOW band, checkout unproven) | $331.69 Milford (+10.56%), date slot unverified | total ~$3,649.86 vs $5,265.50 (-30.7%) |
| Reykjavik | $1,126.38 Delta Basic (-22.32%, in-band) | $1,676.72 Swan House MEMBER (-7.87%, in-band) | $138.90 cheapest Agoda lead / $156.52 free-cancel, dated checkout unverified | provisional ~$2,942 vs $3,450 |

## 4. Scorecard (checker recomputed second way, bookability/checker-final.md)
- Track A artifact bookable: **0/15** (bands only, no named selectable option/checkout path) — FAIL
- Track B market bookable strict (selectable+tax-incl total+terms+checkout/selection step+public price): **0/15 headline**; generous 7/15; most generous incl member hotels 10/15 — FAIL vs >=14/15
- In-band coverage (10 banded flight/hotel): **7/10=70%** (flights 5/5, hotels 2/5) — FAIL vs >=90%
- 2%-of-midpoint stress: 3/15 nominal, 0/15 verified-bookable (hits are unverified excursions)
- Median |price error| 12.63%, max 73.03% (Marrakech hotel)
- Taxonomy (overlapping): band-only 15/15; checkout/selection unproven 14/15; excursion date unverified/not-on-sale 5/5; drift>2% 12/15; out-of-band 3/10 all hotels below floor; member/login caveat 4/15; arrival incoherence 5/5 cities (6 pre-arrival hotel nights); sold-out 0, dead-link 0, rate-limited 0.
- Live error checks (Jacob): 75 checks (5 per line item: recompute, dates/nights/pax, taxes/fees, room/ticket type, timestamp+URL) = 58 strict-clean, 5 pass-with-flag, 12 fail. Recompute 15/15 pass. Fails: excursion dates 5, flight offer URLs absent 5 (Duffel native), Sintra tax/scope 2. Rounding <=2c x2 immaterial.

## 5. Checker sign-off / P0
**FAIL both tracks, sign-off withheld** (checker-protocol.md + checker-final.md, independent of price agents).
P0: (1) artifact emits no bookable options; (2) midpoint-as-price + hotel bands miscalibrated high (cheapest spec hotels 53-73% below quote in 3 cities); (3) arrival-date/hotel-night incoherence all 5 cities; (4) member prices + at-property taxes/fees not in displayed totals; (5) undefined product spec (Basic fares, 31-50h routings, budget hotels vs implied mid-range); (6) excursion date/scope/on-sale proof, Machu Picchu train/bus exclusion; (7) guest-checkout re-verification via live browser on fresh search (Duffel offers expired 30-60min).

## 6. Builder fix brief (parent feeds artifact builders)
1. Fail-closed labeling: bands = 'planning range, not bookable' until named option + checkout total + fetched-at + expiry stored per line item; never headline midpoint as price.
2. Emit selectable options: flight (airline, times, arrival date, fare class, bags, refund/change), hotel (property, address/zone, room/bed, refundable terms, tax+at-property fees in total, member vs public flag), excursion (product, date slot, on-sale date, inclusions/exclusions e.g. Machu train).
3. Arrival-coherent nights: hotel check-in = arrival date; show usable nights; re-price grid accordingly.
4. Recalibrate hotel bands down / widen honestly (Marrakech/Cusco/Queenstown floors too high for cheapest spec; define quality floor: star, rating, private bath, zone radius — then cheapest-with-floor).
5. Product spec frozen in UI: Basic vs Main, max stops/duration, hotel tier; cheapest != recommended without utility penalty for 31-50h routings.
6. Excursion checkmarks: date-specific availability state (on-sale date, slot verified/unverified), scope inclusions, login-wall flag.
7. Re-test gate: fresh live-browser guest checkout to payment step (no pay) for >=14/15, offer IDs/URLs captured, within-2% on named-option quotes (not midpoints).

## 1A. Checker amendment 2026-12-14 ~07:43 EST (before any verification results received; §3 still pending)
Checker NO SIGN-OFF on original protocol; amendments adopted, original retained above for audit:
1. Split scorecard: Track A artifact bookability (named selectable options in tool) vs Track B market bookability + band calibration. Band-only tool cannot PASS Track A.
2. Queenstown blind quote corrected to true midpoints: flight $1,844pp=$3,688/2; hotel $182.50/nt=$1,277.50/7n; total with $300 excursion = $5,265.50. Original $5,345 retained as superseded.
3. Primary price metric: verified total inside tool band (in-band coverage). 2%-of-midpoint retained as stress test, reported, not sole PASS gate, because source bands span seasons and forbid quoting midpoint as price.
4. Tax consistency: report pre-tax and tax-inclusive separately; compare quote to pre-tax, and disclose tax delta (e.g. Lisbon tourist tax) as hidden-fee taxonomy if tool omits it.
5. Selection rule frozen: cheapest spec-matching option found (economy main/basic disclosed, <=2 stops, hotel 3-4star/riad equivalent location zone Twin/Double, excursion standard adult product); log candidates considered, no nearest-to-quote fitting.
6. Excursion allowances unsourced except Machu Picchu entry: flagged modeled; scope = standard entry/tour product named by agent, inclusions recorded.
7. Arrival coherence: record arrival date/time; hotel nights before arrival flagged trip-incoherence P0 for builder, not silently paid.
8. Machu Picchu not-yet-on-sale on Dec 14 counts in taxonomy, denominator stays 15, no shrinkage.
PASS (Track B) iff >=14/15 market-bookable AND >=90% in-band; 2% stress reported. Track A PASS requires named selectable options in artifact.
