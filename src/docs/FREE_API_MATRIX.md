# TripBuilderPort — Legitimate Free Travel API Matrix & Jacob Signup Checklist

Verified: `2026-12-15` · Policy: **Zero scraping of Google Flights or prohibited sites · Zero account creation/payment by agent · Zero faked access · `REFRESH_PAUSED=true` default.**

Bookability Legend: `LB` = live bookable checkout total · `IL` = indicative cached/lead price (never headline bookable total) · `IO` = identity/schedule/discovery only (no price) · `META` = supporting FX/weather/photo data · `N/A` = closed/sunset/no free public API.

---

## 1. Exhaustive 11-Category Verified Matrix

| Category | Provider | Free Tier / Quota | Key / Signup | Commercial, Display & Storage Rights | Rate Limits | Bookability | Adapter Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Flights** | **Duffel (Offer Requests)** | Free fictional sandbox; prod 1,500 searches/order/mo (\$0.005/excess; \$3/order + 1% Managed); KYC+billing for live | Yes (free self-serve; KYC for prod) | **METASEARCH BAN §2.5(d):** comparison-display/redirect prohibited; verification/booking apps only (multi-source/AI booking carve-out); no calendar endpoint | ~10 req/60s + HTTP 429 | `LB` *(booking apps only)* | Implemented (`duffel-flights.ts`, key-gated) |
| **Flights** | **Travelpayouts / Aviasales Data v3** | Free affiliate token (Data API cached 48h–7d); **Live Flight Search & Kiwi API gated ≥50k MAU** | Yes (free affiliate) | Commercial affiliate OK; cached month-matrix (`48h–7d` old); cache `<=24h`; sparse on far-future US routes | 300–600 rpm Data API | `IL` *(cached lead only)* | Implemented (`flights-travelpayouts.ts`, key-gated) |
| **Flights** | Skyscanner Travel API | Indicative month queries + hotels (200 entities/req) | Yes (**≥100k MAU gate**; widgets ≥5k visitors) | Commercial case-by-case; **do not retry pre-100k MAU**; outbound links free | Partner-tier | `IL` | **Deferred (100k MAU gate)** |
| **Flights** | Google Flights / Booking.com | Outbound deep links only | No | **Outbound links ONLY — never scrape** (SerpApi/SearchApi/RapidAPI scrapers are prototype-grade only, not licensing-clean to sell on) | N/A | `IO` (outbound verify) | **Outbound links only** |
| **Flights** | Amadeus Self-Service | **SUNSET July 17, 2026** | N/A | Keys disabled; Enterprise contract only | N/A | `N/A` | **Excluded (sunset)** |
| **Flights** | Kiwi Tequila | **Closed May 2024** | N/A | Invite-only high-volume B2B partners | N/A | `N/A` | **Excluded (closed)** |
| **Flights** | Aviationstack / AeroDataBox | 500/mo / ltd units | Yes | **TRAP: Non-commercial on free tier**; attribution required | Plan-based | `IO` (status) | **Excluded (NC free tier)** |
| **Hotels** | **LiteAPI (Nuitee Connect)** | **Only free live no-MAU hotel API:** free sandbox; prod 5,000 searches/booking; beta Price Index `/prices/city` (`$0.05` vs `$0.02` doc discrepancy — verify) | Yes (free self-serve) | Commercial OK; confirm ToS cache/display & competitive-analysis clauses before prod; verify payable-at-property fees & `expiresAt` | 10/min beta + 429 | `LB` | Implemented (`hotels-liteapi.ts`, key-gated) |
| **Hotels** | **Hotelbeds Cache API** | Eval 50/day test only; hourly CSV bulk snapshots in prod | Yes (contract + certification) | **Production bulk hotel-grid answer**; net rates + markup + mandatory selling rates | Partner-tier | `LB` / `IL` | **Production later (contract)** |
| **Hotels** | Expedia Rapid / Agoda / Booking Demand | Free for vetted partners | Yes (manual vetting) | **TRAP: Not self-serve**; traffic/OTA vetting; PCI/display compliance | Partner-tier (`EG-Rate-Limit-Minute`) | `LB` / `IL` | Implemented (`hotel-rotating.ts`, key-gated) |
| **Hotels** | Xotelo / Makcorps | Xotelo free; Makcorps 15–30 | No / Yes | **TRAP: Xotelo = unofficial TripAdvisor scraper (BANNED)**; Makcorps paid (\$350+/mo) | Tiered | `N/A` | **Rejected (scraper / paid)** |
| **Excursions** | **Wikivoyage + OSM Nominatim + Wikidata** | 100% Free open APIs | **No** | CC-BY-SA / ODbL / CC0; commercial OK with attribution; `User-Agent` mandatory; **no heavy commercial load on public Overpass** | Nominatim `1 req/s`; Wikimedia `~500/hr` | `IO` (discovery + geocode) | **Implemented & live-smoked (`places-wikivoyage-osm.ts`)** |
| **Excursions** | Viator Partner / GetYourGuide / Tiqets | Viator Basic free (8%, 30d cookie, per-product until Full); **GYG Basic ≥100k visits/50k downloads** (Read ≥1M + 300/mo, anti-cache) | Yes (vetted/cert) | Commercial affiliate OK; Viator 3 concurrent/IP; GYG affiliate links (8%) pre-100k; Tiqets >=200 orders/mo for Booking API | 3 concurrent/IP (Viator) | `IL` / `LB` | Implemented (`excursion-catalog.ts`, key-gated) |
| **Excursions** | Foursquare Places / OpenTripMap | 500 Pro/mo (10k sbx) / ~5k/day NC | Yes | **TRAP: Foursquare forbids attribute caching (IDs only)**; OpenTripMap NC free tier | 5–10 req/s | `IO` | Env name added (`FOURSQUARE_API_KEY`); ID-only caveat noted |
| **Events** | **Ticketmaster Discovery v2** | **5,000 calls/day** free | Yes (instant free) | Commercial OK linking to official Ticketmaster checkout; temp cache; `<1,000` deep-page cap; **price ranges often sparse** | `5 req/s`, `5,000/day` | `IL` / `IO` | Implemented (`events-ticketmaster.ts`, key-gated) |
| **Events** | SeatGeek API | Free `client_id` | Yes (free) | Affiliate/display ToS; no scraping/reselling | ~1,000/hr | `IL` | Env name added (`SEATGEEK_CLIENT_ID`) |
| **Events** | Eventbrite / PredictHQ | Search deprecated / 14d trial only | Yes | Eventbrite global search removed; PredictHQ no free prod tier | Paid | `N/A` | **Excluded** |
| **Rail / Ground** | **Amtrak GTFS + Mobility Database** | 100% Free open feeds | **No** (GTFS) | Open GTFS schedule zips; license per transit agency; local caching encouraged | Static zip / open catalog | `IO` (schedules) | **Implemented (`rail-amtrak-mobility.ts`)** |
| **Rail / Ground** | **DB `transport.rest`** (community) | Free public wrapper | **No** | Community HAFAS/`db-vendo` wrapper; **no SLA**; some endpoints dropped; schedules only (no fares) | ~100/min | `IO` (schedules) | Optional non-SLA schedule helper (`rail-amtrak-mobility.ts`) |
| **Rail / Ground** | SNCF / Navitia & DB Open Data | 3–5k calls/day (~90k/mo) | Yes (free portal) | Official European rail timetables/disruptions; daily cap hard block | Daily cap | `IO` (schedules) | Env name added (`SNCF_API_KEY`) |
| **Rail / Ground** | Rome2rio | **Portal closed** | N/A | Consolidated into Omio B2B enterprise only | N/A | `N/A` | **Excluded (closed)** |
| **Car Rentals** | CarTrawler / DiscoverCars / Rentalcars | **No free public API** | Yes (B2B vetted) | Enterprise/managed affiliate contracts only; no self-serve free API | Partner-tier | `N/A` | **None — honest gap; outbound links only** |
| **Coupons** | **Rakuten Advertising Coupon & Offers API** | Free publisher account | Yes (affiliate) | Official merchant coupon feed & promo links; affiliate ToS | Publisher quota | `IL` (offers) | Env names added (`RAKUTEN_CLIENT_ID`, `RAKUTEN_CLIENT_SECRET`) |
| **Coupons** | RetailMeNot / Slickdeals | **No public self-serve API** | N/A | RetailMeNot has no public API; Slickdeals custom B2B only — **do not scrape** | N/A | `N/A` | **Honest gap — manual check only** |
| **Cashback** | Cashback Monitor / Rakuten consumer portal | **No public self-serve API** | N/A | Bookmarklet/manual web check only — **do not scrape** | N/A | `N/A` | **Honest gap — manual check only** |
| **Photos** | **Wikimedia Commons Action API** | 100% Free open API | **No** | CC0 / CC-BY / CC-BY-SA / PD per file; commercial OK with attribution; local caching OK; `User-Agent` required; **never link Wikipedia file pages as booking URLs** | Polite / ~500/hr | `META` (real photos) | **Implemented & live-smoked (`photos-wikimedia.ts`)** |
| **Photos** | **Unsplash API** | Free (`50 req/hr` demo, `5,000/hr` prod) | Yes (free) | Commercial OK; **MUST hotlink `photo.urls`, ping `download_location`, include photographer + Unsplash UTM attribution; NO bulk local mirror** | `50/hr` demo | `META` (real photos) | Implemented (`photos-unsplash.ts`, key-gated) |
| **Photos** | Pexels API | Free (`200 req/hr`) | Yes (free) | Commercial OK; response caching encouraged; no standalone resale / AI training | `200/hr` | `META` (real photos) | Env name added (`PEXELS_API_KEY`) |
| **Weather** | **NASA POWER Climatology API** | 100% Free (US Gov public domain) | **No** (opt `api.data.gov` key) | **Commercial OK** with NASA POWER citation; local caching/storage explicitly permitted | Moderate unauth / higher w/ free key | `META` (seasonality) | **Implemented & live-smoked (`weather-climate.ts`)** |
| **Weather** | Open-Meteo | Free **non-commercial only** | No (NC) / Yes (Comm) | **TRAP: Free tier is NON-COMMERCIAL ONLY**; commercial requires paid plan (`OPEN_METEO_API_KEY`) | 10k/day NC | `META` (forecast) | Gated in `weather-climate.ts` (defaults to commercial-safe NASA POWER) |
| **FX / Currency** | **Frankfurter API (ECB Reference Rates)** | 100% Free open API | **No** | **MIT License**, ECB official reference rates; commercial OK; local caching (`12–24h` TTL) explicitly encouraged | Polite / no hard key cap | `META` (FX) | **Implemented & live-smoked (`fx-frankfurter.ts`)** |

---

## 2. Exact Jacob Signup Checklist (Key-Required Free Tiers Only)

Only sign up for what you want to activate; **do not commit keys** (place in local `.env.local` or Vercel Project Settings). Keep `REFRESH_PAUSED=true` until explicitly authorizing live extraction.

### Tier A — Instant Free Self-Serve Keys (Highest ROI, <5 min each)
1. **Duffel (Flights — `LB`):**
   - URL: https://app.duffel.com/join
   - Env: `DUFFEL_API_KEY`
   - Free quota: Free test sandbox; production pay-as-you-go includes 1,500 searches/order/mo (\$0.005/excess).
   - Caveat: Read-only Offer Requests ONLY (`POST /air/offer_requests`); never enable order creation without explicit approval.
2. **LiteAPI / Nuitee (Hotels — `LB`):**
   - URL: https://connect.nuitee.com
   - Env: `LITEAPI_API_KEY`
   - Free quota: Free sandbox; prod 5,000 searches/booking (optional Price Index \$0.05/call).
   - Caveat: Always honor `expiresAt` and disclose payable-at-property fees.
3. **Ticketmaster Discovery API (Events — `IL`/`IO`):**
   - URL: https://developer.ticketmaster.com
   - Env: `TICKETMASTER_API_KEY`
   - Free quota: `5,000` calls/day, `5 req/s`.
   - Caveat: Link directly to official Ticketmaster URL; price ranges may be absent (`gap`).
4. **Unsplash & Pexels (Licensed Real Photos — `META`):**
   - URLs: https://unsplash.com/developers (`UNSPLASH_ACCESS_KEY`, `50/hr` demo) · https://www.pexels.com/api/ (`PEXELS_API_KEY`, `200/hr`)
   - Caveat: Unsplash **must hotlink `photo.urls`** + UTM attribution + `download_location` ping (use Wikimedia Commons for local offline HTML embedding).

### Tier B — Free Affiliate / Open-Portal Keys (1–3 days review or instant portal)
5. **Travelpayouts / Aviasales Data API (Flight Deal Radar — `IL` cached leads):**
   - URL: https://www.travelpayouts.com
   - Env: `TRAVELPAYOUTS_API_TOKEN`
   - Caveat: Historical cached prices (`<=7d` old) — strictly quarantined as `cached` indicative leads, NEVER `live_bookable` checkout totals.
6. **SNCF / Navitia (European Rail Timetables — `IO`):**
   - URL: https://www.digital.sncf.com/startup/api
   - Env: `SNCF_API_KEY`
   - Free quota: `3,000–5,000` calls/day (~90k/mo).
7. **Rakuten Advertising Developer Portal (Merchant Coupons/Offers — `IL`):**
   - URL: https://developers.rakutenadvertising.com
   - Env: `RAKUTEN_CLIENT_ID`, `RAKUTEN_CLIENT_SECRET`
   - Caveat: Publisher approval required; verify offer-specific tile terms before surfacing.
8. **SeatGeek (`SEATGEEK_CLIENT_ID`) & NASA `api.data.gov` (`NASA_DATA_GOV_API_KEY`):**
   - URLs: https://seatgeek.com/account/develop · https://api.data.gov/signup/

### Tier C — Vetted Commercial Partner Portals & Dead Ends (Do Not Retry Pre-Gate)
- **Production later (traffic/contract gates):** Skyscanner Travel API (`>=100k MAU`; widgets `>=5k` visitors), Travelpayouts Live Flight Search & Kiwi API (`>=50k MAU`), GetYourGuide API (`>=100k` visits / `50k` downloads), Hotelbeds Cache API (contract + certification), RateHawk (agreement + deposit), Expedia Rapid / Booking Demand (partner contract; comparison-use restrictions), seats.aero commercial (written agreement).
- **Dead / excluded (do not re-derive):** Amadeus Self-Service (decommissioned Jul 17, 2026), Kiwi Tequila (invite-only since May 2024), TripAdvisor Content API (retired Aug 31, 2026), Rome2rio (portal down post-Omio), Lonely Planet Thorn Tree (closed), Car Rentals / RetailMeNot / CashbackMonitor / Slickdeals (no free self-serve API), RapidAPI/SerpApi/SearchApi scrapers (prototype-only, ToS/breakage risk, not licensing-clean to sell on), Google Flights & Booking.com (outbound links only — never scrape).
- **Sourcing Archive Reference:** Prior research archived at `docs/sourcing/README.md` (read on demand only).
