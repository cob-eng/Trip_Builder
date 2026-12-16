"""
build_static_demos.py — TripBuilderPort Offline Static HTML Demo Generator.

Reads the canonical CSS tokens directly from:
  - src/packages/ui/src/tokens/robbie.css
  - src/packages/ui/src/tokens/five-cities.css

Generates two 100% self-contained, interactive, offline-working HTML demos in src/dist/:
  1. src/dist/robbie-demo.html (complete 9-section Robbie single-trip report: Lisbon + Athens)
  2. src/dist/destinations-110-demo.html (Five Cities / 110 Destinations Summer 2027 grid: 17/110 aligned)

Truth, privacy, and offline invariants enforced:
  - Zero remote <img src="http...">, <script src="http...">, or <link rel="stylesheet" href="http...">
  - Zero AI imagery, zero dev panels, zero personal account data, zero bookable/least-money claims
  - Strict HTML escaping (esc) and safe JSON serialization (< -> \u003c)
  - RFC-4180 formula-injection-safe CSV export & lossless TBP1 Plan Code copy/load
"""
from __future__ import annotations

import html
import json
import sys
from pathlib import Path
from typing import Any

SRC_DIR = Path(__file__).resolve().parent.parent
TOKENS_DIR = SRC_DIR / "packages" / "ui" / "src" / "tokens"
DIST_DIR = SRC_DIR / "dist"


def esc(value: Any) -> str:
    if value is None:
        return ""
    return html.escape(str(value), quote=True)


def safe_url(raw: Any) -> str:
    if not raw or not isinstance(raw, str):
        return "#"
    trimmed = raw.strip()
    if trimmed.startswith("//"):
        return "#"
    if (
        trimmed.startswith("https://")
        or trimmed.startswith("http://")
        or trimmed.startswith("#")
        or trimmed.startswith("/")
        or trimmed.startswith("./")
    ):
        return trimmed
    return "#"


def safe_json_for_script(obj: Any) -> str:
    raw = json.dumps(obj, ensure_ascii=False)
    return (
        raw.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def build_robbie_sample_trip() -> dict[str, Any]:
    return {
        "id": "lisbon-athens-summer-2027",
        "title": "Lisbon & Athens — Summer 2027",
        "subtitle": (
            "8 nights across Atlantic hills and Aegean ruins, with verified stay picks, "
            "generic payment routing, lossless plan codes, and honest named gaps."
        ),
        "travelers": 2,
        "routePills": [
            {"stop": "Lisbon", "nightsLabel": "4 nights · Jun 3–7"},
            {"stop": "Athens", "nightsLabel": "4 nights · Jun 7–11"},
        ],
        "freshnessLabel": "Indicative cached & direct quotes; prices move",
        "checkedAt": "2026-12-15",
        "claimDisclaimer": (
            "Cheapest found on named sources at check time; manual portals contingent; "
            "checkout terms not verified."
        ),
        "defaultPreset": "value",
        "stops": [
            {
                "id": "lisbon",
                "city": "Lisbon",
                "country": "Portugal",
                "datesLabel": "Jun 3–7, 2027",
                "nights": 4,
                "defaultHotelByPreset": {
                    "value": "lis-value",
                    "mid": "lis-mid",
                    "luxury": "lis-lux",
                },
                "paymentNote": (
                    "Generic 2+2 split toggle demonstrates splitting 4 nights into two 2-night stays "
                    "where an annual 2-night hotel credit applies."
                ),
                "youtubeFeelUrl": "https://www.youtube.com/results?search_query=lisbon+baixa+chiado+walking+tour",
                "bookingUrl": "https://www.almalusahotels.com/",
                "hotels": [
                    {
                        "id": "lis-value",
                        "name": "AlmaLusa Baixa/Chiado",
                        "neighborhood": "Baixa · flat walkable core",
                        "tier": "value",
                        "nights": 4,
                        "grossUsd": 960,
                        "creditUsd": 200,
                        "creditLabel": "Generic 2+ night hotel credit",
                        "contingentCredit": False,
                        "nonEditCreditNote": "",
                        "splitEligible": True,
                        "splitGrossUsd": 980,
                        "splitCreditUsd": 400,
                        "splitLabel": "2+2 split stay",
                        "perks": ["Daily breakfast", "Walkable historic center"],
                        "cancellation": "Free cancellation until May 28, 2027",
                        "provenance": {
                            "source": "Hotel Direct Quote Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                    {
                        "id": "lis-mid",
                        "name": "The Ivens Autograph Collection",
                        "neighborhood": "Chiado · dining & tram hub",
                        "tier": "mid",
                        "nights": 4,
                        "grossUsd": 1460,
                        "creditUsd": 0,
                        "creditLabel": "",
                        "contingentCredit": False,
                        "nonEditCreditNote": "no Edit credit",
                        "splitEligible": True,
                        "splitGrossUsd": 1490,
                        "splitCreditUsd": 0,
                        "splitLabel": "2+2 split stay (no Edit credit)",
                        "perks": ["Boutique design", "Prime Chiado location"],
                        "cancellation": "Free cancellation until May 30, 2027",
                        "provenance": {
                            "source": "Hotel Direct Quote Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                    {
                        "id": "lis-lux",
                        "name": "Four Seasons Hotel Ritz Lisbon",
                        "neighborhood": "Parque Eduardo VII",
                        "tier": "luxury",
                        "nights": 4,
                        "grossUsd": 2680,
                        "creditUsd": 250,
                        "creditLabel": "Luxury collection credit",
                        "contingentCredit": True,
                        "nonEditCreditNote": "",
                        "splitEligible": False,
                        "perks": ["Full breakfast", "Rooftop track & spa"],
                        "cancellation": "Free cancellation until May 27, 2027",
                        "provenance": {
                            "source": "Preferred Partner Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                ],
            },
            {
                "id": "athens",
                "city": "Athens",
                "country": "Greece",
                "datesLabel": "Jun 7–11, 2027",
                "nights": 4,
                "defaultHotelByPreset": {
                    "value": "ath-value",
                    "mid": "ath-mid",
                    "luxury": "ath-lux",
                },
                "paymentNote": "Direct refundable stays; summer peak dates fluctuate rapidly.",
                "youtubeFeelUrl": "https://www.youtube.com/results?search_query=athens+plaka+acropolis+walking+tour",
                "bookingUrl": "https://house.ergonfoods.com/",
                "hotels": [
                    {
                        "id": "ath-value",
                        "name": "Ergon House Athens",
                        "neighborhood": "Plaka / Syntagma",
                        "tier": "value",
                        "nights": 4,
                        "grossUsd": 890,
                        "creditUsd": 0,
                        "creditLabel": "",
                        "contingentCredit": False,
                        "nonEditCreditNote": "",
                        "splitEligible": False,
                        "perks": ["Artisan food market courtyard", "8 min walk to Acropolis"],
                        "cancellation": "Free cancellation until Jun 1, 2027",
                        "provenance": {
                            "source": "Hotel Direct Quote Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                    {
                        "id": "ath-mid",
                        "name": "The Dolli at Acropolis",
                        "neighborhood": "Mitropoleos · Acropolis rooftop",
                        "tier": "mid",
                        "nights": 4,
                        "grossUsd": 1620,
                        "creditUsd": 0,
                        "creditLabel": "",
                        "contingentCredit": False,
                        "nonEditCreditNote": "no Edit credit",
                        "splitEligible": False,
                        "perks": ["Acropolis rooftop pool", "Breakfast included"],
                        "cancellation": "Free cancellation until May 31, 2027",
                        "provenance": {
                            "source": "Hotel Direct Quote Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                    {
                        "id": "ath-lux",
                        "name": "Hotel Grande Bretagne",
                        "neighborhood": "Syntagma Square",
                        "tier": "luxury",
                        "nights": 4,
                        "grossUsd": 2440,
                        "creditUsd": 250,
                        "creditLabel": "Luxury collection credit",
                        "contingentCredit": True,
                        "nonEditCreditNote": "",
                        "splitEligible": False,
                        "perks": ["Roof Garden breakfast", "Thermal suite access"],
                        "cancellation": "Free cancellation until Jun 1, 2027",
                        "provenance": {
                            "source": "Preferred Partner Cache",
                            "checkedAt": "2026-12-15",
                            "truthLabel": "cached",
                        },
                    },
                ],
            },
        ],
        "shapes": [
            {
                "id": "shape-baseline",
                "mode": "baseline",
                "title": "Balanced 4n Lisbon + 4n Athens",
                "summary": "8 nights split evenly across two walkable anchor capitals.",
                "giveUp": "Skips Porto and overnight Peloponnese / island stays.",
                "deltaUsd": 0,
                "unpricedNights": 0,
                "truthLabel": "cached",
                "sourceNote": "All 8 nights priced in stop cards above.",
            },
            {
                "id": "shape-stretch",
                "mode": "stretch",
                "title": "Stretch: Early-June Midweek Shift",
                "summary": "Shift departure 1 day earlier to trim Friday hotel surge.",
                "giveUp": "Requires midweek departure from home gateway.",
                "deltaUsd": -115,
                "unpricedNights": 0,
                "truthLabel": "cached",
                "sourceNote": "Cached hotel calendar comparison for Jun 2–10.",
            },
            {
                "id": "shape-slow-deep",
                "mode": "slow_deep",
                "title": "Slow & Deep: +2 Nights Nafplio Coast",
                "summary": "Add 2 nights in Nafplio (Peloponnese) after Athens.",
                "giveUp": "Extends trip to 10 nights; Nafplio stays are unpriced.",
                "deltaUsd": None,
                "unpricedNights": 2,
                "truthLabel": "gap",
                "sourceNote": "Selecting unpriced nights triggers Partial Total relabeling automatically.",
            },
        ],
        "paymentRouting": [
            {
                "stopId": "lisbon",
                "stopLabel": "Lisbon (4 nights)",
                "strategy": "Apply generic 2+ night hotel credit (or 2+2 split if two credits are held)",
                "creditUsd": 200,
                "contingent": False,
                "contingentReason": "",
            },
            {
                "stopId": "athens",
                "stopLabel": "Athens (4 nights)",
                "strategy": "Direct refundable stay unless manual portal matches direct rate within 2%",
                "creditUsd": 0,
                "contingent": True,
                "contingentReason": "Verify offer tile terms manually before committing points or credits",
            },
        ],
        "eraserOption": {
            "label": "Generic Flexible Travel Eraser Offset",
            "description": "User-entered points redeemed at 1.0c against remaining verified spend",
            "maxOffsetUsd": 350,
            "contingent": True,
            "note": "Generic illustrative rule — verify issuer redemption terms; zero personal account data",
        },
        "excursions": [
            {
                "id": "exc-sintra",
                "stopId": "lisbon",
                "city": "Lisbon",
                "title": "Sintra, Pena Palace & Cabo da Roca Small-Group Day",
                "summary": "Early-entry small van departing central Lisbon ahead of tour buses.",
                "category": "anchor",
                "defaultEnabled": True,
                "priceUsd": 188,
                "perGroupNote": "for 2 travelers",
                "durationLabel": "8h",
                "source": "GetYourGuide (verified listing)",
                "sourceUrl": "https://www.getyourguide.com/lisbon-l42/",
                "checkedAt": "2026-12-15",
                "truthLabel": "cached",
            },
            {
                "id": "exc-alfama-food",
                "stopId": "lisbon",
                "city": "Lisbon",
                "title": "Baixa & Mouraria Evening Petiscos & Wine Walk",
                "summary": "4 family-run tascas covering bifanas, tinned fish, and Douro reds.",
                "category": "addon",
                "defaultEnabled": False,
                "priceUsd": 164,
                "perGroupNote": "for 2 travelers",
                "durationLabel": "3.5h",
                "source": "Devour Tours Lisbon",
                "sourceUrl": "https://devourtours.com/destinations/portugal/lisbon/",
                "checkedAt": "2026-12-15",
                "truthLabel": "cached",
            },
            {
                "id": "exc-acropolis",
                "stopId": "athens",
                "city": "Athens",
                "title": "Early-Morning Acropolis & Acropolis Museum Guided Walk",
                "summary": "8:00 AM south-slope entry ahead of midday heat and large groups.",
                "category": "anchor",
                "defaultEnabled": True,
                "priceUsd": 156,
                "perGroupNote": "for 2 travelers (tickets + guide)",
                "durationLabel": "4h",
                "source": "GetYourGuide (verified listing)",
                "sourceUrl": "https://www.getyourguide.com/athens-l91/",
                "checkedAt": "2026-12-15",
                "truthLabel": "cached",
            },
            {
                "id": "exc-sounion",
                "stopId": "athens",
                "city": "Athens",
                "title": "Cape Sounion Temple of Poseidon Sunset Private Car",
                "summary": "Coastal Riviera drive with unhurried sunset overlook.",
                "category": "luxury_addon",
                "defaultEnabled": False,
                "priceUsd": 310,
                "perGroupNote": "rough estimate (quarantined — not in total)",
                "durationLabel": "5h",
                "source": "Local operator rough estimate",
                "sourceUrl": "https://www.visitgreece.gr/",
                "checkedAt": "2026-12-15",
                "truthLabel": "estimate",
            },
        ],
        "hops": [
            {
                "id": "hop-lis-ath",
                "fromCity": "Lisbon",
                "toCity": "Athens",
                "mode": "flight",
                "durationLabel": "4h 05m nonstop",
                "datesLabel": "Jun 7, 2027",
                "fareUsd": 348,
                "truthLabel": "cached",
                "source": "Airline Direct Fare Cache (2 travelers, cabin bag)",
                "checkedAt": "2026-12-15",
                "gapReason": "",
                "leads": [
                    "Aegean nonstop LIS-ATH",
                    "Verify checked-bag fee before ticketing",
                ],
            },
            {
                "id": "hop-openjaw",
                "fromCity": "Home Gateway",
                "toCity": "Lisbon / return from Athens",
                "mode": "flight",
                "durationLabel": "Open-jaw transatlantic",
                "datesLabel": "Jun 2–11, 2027",
                "fareUsd": None,
                "truthLabel": "gap",
                "source": "Manual origin airline / award search required",
                "checkedAt": "2026-12-15",
                "gapReason": "Long-haul open-jaw depends on departure city and award space",
                "leads": [
                    "Compare open-jaw cash fare vs two one-way awards",
                    "Sample all weekdays (avoid Tuesday bias)",
                ],
            },
        ],
        "extensions": [
            {
                "id": "ext-porto",
                "title": "Add 2 nights in Porto (Alfa Pendular rail from Lisbon)",
                "kind": "within_trip_swap",
                "transitLabel": "2h 50m direct rail",
                "giveUp": "Cuts Lisbon from 4n to 2n or extends total trip length",
                "estimatedDeltaNote": "Modeled ~$240 hotels + ~$70 rail for 2 (excluded from totals)",
                "truthLabel": "gap",
                "gapReason": "June 2027 CP rail booking window opens 60 days prior",
            },
            {
                "id": "ext-delphi",
                "title": "Delphi Classical Sanctuary Day Arc from Athens",
                "kind": "day_trip",
                "transitLabel": "2h 40m each way surface",
                "giveUp": "Full day away from Athens neighborhoods (no extra hotel night)",
                "estimatedDeltaNote": "Modeled ~$130 for 2 (excluded from totals)",
                "truthLabel": "estimate",
                "gapReason": "2027 summer operator schedule not yet released",
            },
            {
                "id": "ext-meteora",
                "title": "Meteora Monasteries Overnight (+2n surface loop)",
                "kind": "contingent_flight_change",
                "transitLabel": "4h surface each way from Athens",
                "giveUp": "Requires shifting return flight out by 2 days",
                "estimatedDeltaNote": "Unpriced summer hotel + flight-change fee (excluded)",
                "truthLabel": "gap",
                "gapReason": "Contingent on long-haul return flight change rules",
            },
        ],
        "gaps": [
            {
                "id": "gap-openjaw",
                "code": "UNPRICED_HOP",
                "title": "Transatlantic open-jaw long-haul flights",
                "detail": "Origin-dependent long-haul fares are named here and excluded from the regional ledger.",
                "affectedItem": "Home -> LIS / ATH -> Home",
                "actionHint": "Search your exact origin airport across all weekdays before ticketing",
            },
            {
                "id": "gap-offer-terms",
                "code": "UNVERIFIED_OFFER_TERMS",
                "title": "Issuer hotel-collection offer tile terms",
                "detail": "General program benefits never settle offer-specific credit stacking or portal parity.",
                "affectedItem": "Hotel collection credits & optional eraser offset",
                "actionHint": "Verify exact portal checkout terms before paying or transferring points",
            },
        ],
    }


def build_110_destinations() -> list[dict[str, Any]]:
    # 17 same-date aligned destinations (Cheapest: Medellín $1,107 Aug 10 5n; median best-date: $1,604)
    aligned_17: list[dict[str, Any]] = [
        {"id": "medellin", "city": "Medellín", "country": "Colombia", "region": "Americas", "sensoryLine": "Eternal-spring mountain valley, metrocable views, coffee fincas.", "bestSeason": "Jun–Aug", "alignedHeadlineUsd": 1107, "alignedDate": "Aug 10, 2027", "sampledFlightPp": 273.5, "cachedHotelNightly": 112.0, "flightUsd": 547, "flightDate": "Aug 10, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 560, "hotelDate": "Aug 10, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Guatapé", "Cartagena"]},
        {"id": "mexico-city", "city": "Mexico City", "country": "Mexico", "region": "Americas", "sensoryLine": "Leafy Roma/Condesa boulevards, world-class street tacos, Frida Kahlo museum.", "bestSeason": "Mar–May / Oct", "alignedHeadlineUsd": 1218, "alignedDate": "Jun 15, 2027", "sampledFlightPp": 249.0, "cachedHotelNightly": 144.0, "flightUsd": 498, "flightDate": "Jun 15, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 720, "hotelDate": "Jun 15, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Oaxaca", "Puebla"]},
        {"id": "cartagena", "city": "Cartagena", "country": "Colombia", "region": "Americas", "sensoryLine": "Walled colonial plazas, Caribbean sunset ramparts, ceviche bars.", "bestSeason": "Dec–Apr", "alignedHeadlineUsd": 1284, "alignedDate": "Aug 10, 2027", "sampledFlightPp": 282.0, "cachedHotelNightly": 144.0, "flightUsd": 564, "flightDate": "Aug 10, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 720, "hotelDate": "Aug 10, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Medellín", "Rosario Islands"]},
        {"id": "budapest", "city": "Budapest", "country": "Hungary", "region": "Europe", "sensoryLine": "Thermal bathhouses, Danube bridges glowing at dusk, ruin-bar courtyards.", "bestSeason": "May–Jun / Sep", "alignedHeadlineUsd": 1396, "alignedDate": "Jun 1, 2027", "sampledFlightPp": 448.0, "cachedHotelNightly": 100.0, "flightUsd": 896, "flightDate": "Jun 1, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 500, "hotelDate": "Jun 1, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Vienna", "Prague"]},
        {"id": "prague", "city": "Prague", "country": "Czechia", "region": "Europe", "sensoryLine": "Gothic spires over the Vltava, cobblestone dawn walks, historic beer halls.", "bestSeason": "May–Jun / Sep", "alignedHeadlineUsd": 1442, "alignedDate": "Jun 1, 2027", "sampledFlightPp": 456.0, "cachedHotelNightly": 106.0, "flightUsd": 912, "flightDate": "Jun 1, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 530, "hotelDate": "Jun 1, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Dresden", "Vienna"]},
        {"id": "lima", "city": "Lima", "country": "Peru", "region": "Americas", "sensoryLine": "Cliffside Miraflores parks, Nikkei and ceviche tasting menus, Barranco art.", "bestSeason": "Jan–Apr", "alignedHeadlineUsd": 1495, "alignedDate": "Jul 27, 2027", "sampledFlightPp": 417.5, "cachedHotelNightly": 132.0, "flightUsd": 835, "flightDate": "Jul 27, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 660, "hotelDate": "Jul 27, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Cusco", "Arequipa"]},
        {"id": "porto", "city": "Porto", "country": "Portugal", "region": "Europe", "sensoryLine": "Azulejo facades, Douro river terraces, terraced port lodges.", "bestSeason": "May–Sep", "alignedHeadlineUsd": 1538, "alignedDate": "Jun 1, 2027", "sampledFlightPp": 434.0, "cachedHotelNightly": 134.0, "flightUsd": 868, "flightDate": "Jun 1, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 670, "hotelDate": "Jun 1, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Lisbon", "Douro Valley"]},
        {"id": "lisbon", "city": "Lisbon", "country": "Portugal", "region": "Europe", "sensoryLine": "Hilltop miradouros, warm pastéis de nata, Atlantic tram corridors.", "bestSeason": "May–Jun / Sep", "alignedHeadlineUsd": 1582, "alignedDate": "Jun 1, 2027", "sampledFlightPp": 411.0, "cachedHotelNightly": 152.0, "flightUsd": 822, "flightDate": "Jun 1, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 760, "hotelDate": "Jun 1, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Sintra", "Porto", "Lagos"]},
        {"id": "madrid", "city": "Madrid", "country": "Spain", "region": "Europe", "sensoryLine": "Prado masterpieces, late-night tapas plazas, Retiro park shade.", "bestSeason": "Apr–Jun / Sep–Oct", "alignedHeadlineUsd": 1604, "alignedDate": "Jun 1, 2027", "sampledFlightPp": 422.0, "cachedHotelNightly": 152.0, "flightUsd": 844, "flightDate": "Jun 1, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 760, "hotelDate": "Jun 1, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Toledo", "Seville", "Lisbon"]},
        {"id": "athens", "city": "Athens", "country": "Greece", "region": "Europe", "sensoryLine": "Acropolis glow at sunset, Plaka tavernas, Aegean ferry gateway.", "bestSeason": "May–Jun / Sep–Oct", "alignedHeadlineUsd": 1665, "alignedDate": "Jun 15, 2027", "sampledFlightPp": 467.5, "cachedHotelNightly": 146.0, "flightUsd": 935, "flightDate": "Jun 15, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 730, "hotelDate": "Jun 15, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Nafplio", "Delphi", "Santorini"]},
        {"id": "istanbul", "city": "Istanbul", "country": "Turkey", "region": "Europe", "sensoryLine": "Bosphorus ferries, spice-market alleys, Byzantine domes and meze tables.", "bestSeason": "Apr–Jun / Sep–Oct", "alignedHeadlineUsd": 1690, "alignedDate": "Jun 15, 2027", "sampledFlightPp": 505.0, "cachedHotelNightly": 136.0, "flightUsd": 1010, "flightDate": "Jun 15, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 680, "hotelDate": "Jun 15, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Cappadocia", "Ephesus"]},
        {"id": "vienna", "city": "Vienna", "country": "Austria", "region": "Europe", "sensoryLine": "Coffeehouse salons, imperial concert halls, Danube wine taverns.", "bestSeason": "May–Sep", "alignedHeadlineUsd": 1745, "alignedDate": "Jun 29, 2027", "sampledFlightPp": 492.5, "cachedHotelNightly": 152.0, "flightUsd": 985, "flightDate": "Jun 29, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 760, "hotelDate": "Jun 29, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Bratislava", "Budapest", "Prague"]},
        {"id": "barcelona", "city": "Barcelona", "country": "Spain", "region": "Europe", "sensoryLine": "Gaudí stonework, Mediterranean beachfront walks, vermouth bars.", "bestSeason": "May–Jun / Sep", "alignedHeadlineUsd": 1812, "alignedDate": "Jun 15, 2027", "sampledFlightPp": 446.0, "cachedHotelNightly": 184.0, "flightUsd": 892, "flightDate": "Jun 15, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 920, "hotelDate": "Jun 15, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Girona", "Madrid", "Valencia"]},
        {"id": "rome", "city": "Rome", "country": "Italy", "region": "Europe", "sensoryLine": "Ancient travertine piazzas, cacio e pepe trattorias, golden evening light.", "bestSeason": "Apr–Jun / Sep–Oct", "alignedHeadlineUsd": 1878, "alignedDate": "Jun 15, 2027", "sampledFlightPp": 464.0, "cachedHotelNightly": 190.0, "flightUsd": 928, "flightDate": "Jun 15, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 950, "hotelDate": "Jun 15, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Florence", "Naples"]},
        {"id": "dublin", "city": "Dublin", "country": "Ireland", "region": "Europe", "sensoryLine": "Georgian squares, live trad pubs, coastal cliff rail escapes.", "bestSeason": "Jun–Aug", "alignedHeadlineUsd": 1924, "alignedDate": "Jul 13, 2027", "sampledFlightPp": 457.0, "cachedHotelNightly": 202.0, "flightUsd": 914, "flightDate": "Jul 13, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 1010, "hotelDate": "Jul 13, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Galway", "Edinburgh"]},
        {"id": "paris", "city": "Paris", "country": "France", "region": "Europe", "sensoryLine": "Seine bookstalls, Marais boulangeries, twilight museum courtyards.", "bestSeason": "May–Jun / Sep", "alignedHeadlineUsd": 2045, "alignedDate": "Aug 10, 2027", "sampledFlightPp": 447.5, "cachedHotelNightly": 230.0, "flightUsd": 895, "flightDate": "Aug 10, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 1150, "hotelDate": "Aug 10, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Bruges", "London", "Lyon"]},
        {"id": "london", "city": "London", "country": "United Kingdom", "region": "Europe", "sensoryLine": "Borough Market grazing, free national museums, Thames footbridges.", "bestSeason": "Jun–Sep", "alignedHeadlineUsd": 2110, "alignedDate": "Aug 10, 2027", "sampledFlightPp": 455.0, "cachedHotelNightly": 240.0, "flightUsd": 910, "flightDate": "Aug 10, 2027", "flightSource": "Flight Cache", "hotel5nUsd": 1200, "hotelDate": "Aug 10, 2027", "hotelSource": "Hotel Cache", "checkedAt": "2026-12-15", "truthLabel": "cached", "nearbyCorridors": ["Edinburgh", "Bath", "Paris"]},
    ]

    unaligned_93_specs = [
        ("Tokyo", "Japan", "Asia", "Lantern alleys, counter sushi, serene shrine forests.", "Apr–May / Oct–Nov", "DATE_MISMATCH"),
        ("Kyoto", "Japan", "Asia", "Cedar temples, bamboo groves, kaiseki riverside dining.", "Apr / Nov", "DATE_MISMATCH"),
        ("Osaka", "Japan", "Asia", "Neon street-food canals, takoyaki stalls, day-trip rail hub.", "Apr–May / Oct", "DATE_MISMATCH"),
        ("Kanazawa", "Japan", "Asia", "Kenroku-en garden, samurai lanes, Sea of Japan seafood.", "Apr–Jun / Oct", "MISSING_HOTEL"),
        ("Takayama", "Japan", "Asia", "Alpine timber streets, morning markets, mountain onsen.", "May–Oct", "MISSING_HOTEL"),
        ("Seoul", "South Korea", "Asia", "Palace courtyards, late-night markets, sleek cafes.", "Apr–Jun / Sep–Oct", "DATE_MISMATCH"),
        ("Busan", "South Korea", "Asia", "Coastal temples, fish markets, hillside pastel villages.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Taipei", "Taiwan", "Asia", "Night-market dumplings, tea mountains, high-speed rail base.", "Oct–Apr", "DATE_MISMATCH"),
        ("Hong Kong", "China", "Asia", "Victoria Peak trams, harbor ferries, dim sum parlors.", "Oct–Dec / Mar", "DATE_MISMATCH"),
        ("Singapore", "Singapore", "Asia", "Hawker-center classics, rainforest domes, waterfront promenades.", "Feb–Aug", "DATE_MISMATCH"),
        ("Bangkok", "Thailand", "Asia", "River longtails, gilded temples, charcoal-wok street kitchens.", "Nov–Feb", "DATE_MISMATCH"),
        ("Chiang Mai", "Thailand", "Asia", "Moat-ringed old town, mountain temples, khao soi stalls.", "Nov–Feb", "MISSING_HOTEL"),
        ("Hanoi", "Vietnam", "Asia", "Old Quarter espresso stools, French-era lakes, pho steam.", "Oct–Apr", "DATE_MISMATCH"),
        ("Ho Chi Minh City", "Vietnam", "Asia", "Scooter boulevards, rooftop cafés, Mekong delta excursions.", "Dec–Apr", "MISSING_HOTEL"),
        ("Da Nang", "Vietnam", "Asia", "Long white beaches, marble caves, gateway to Hoi An.", "Mar–Aug", "MISSING_HOTEL"),
        ("Bali (Ubud)", "Indonesia", "Asia", "Emerald rice terraces, jungle pools, temple gamelan dusk.", "May–Sep", "DATE_MISMATCH"),
        ("Kuala Lumpur", "Malaysia", "Asia", "Twin-tower skyline, banana-leaf curries, heritage shophouses.", "May–Jul", "DATE_MISMATCH"),
        ("Penang", "Malaysia", "Asia", "George Town street murals, Peranakan mansions, hawker alleys.", "Dec–Mar / Jun", "MISSING_HOTEL"),
        ("Beijing", "China", "Asia", "Hutong courtyards, Great Wall ridges, imperial palaces.", "Apr–May / Sep–Oct", "DATE_MISMATCH"),
        ("Shanghai", "China", "Asia", "Bund skyline glow, tree-lined concessions, soup dumplings.", "Apr–May / Oct", "DATE_MISMATCH"),
        ("Chengdu", "China", "Asia", "Bamboo teahouses, panda reserves, Sichuan peppercorn kitchens.", "Apr–Jun / Sep", "MISSING_HOTEL"),
        ("Chongqing", "China", "Asia", "Layered hillside skyline, river cableways, spicy hotpot.", "Apr–Jun / Sep", "MISSING_HOTEL"),
        ("Xi’an", "China", "Asia", "Ming city walls, Terracotta Warriors, Muslim Quarter snacks.", "Apr–May / Sep–Oct", "MISSING_HOTEL"),
        ("Zhangjiajie", "China", "Asia", "Quartz sandstone pillars, misty canyon glass bridges.", "Apr–Jun / Sep–Oct", "MISSING_FLIGHT"),
        ("Guilin", "China", "Asia", "Karst limestone peaks reflecting over bamboo Li River rafts.", "Apr–Jun / Sep–Oct", "MISSING_FLIGHT"),
        ("Macau", "China", "Asia", "Portuguese tiled lanes, egg tarts, harbor fortresses.", "Oct–Dec", "MISSING_HOTEL"),
        ("Manila", "Philippines", "Asia", "Intramuros stone walls, sunset bay walks, island flight hub.", "Dec–May", "MISSING_HOTEL"),
        ("Cebu", "Philippines", "Asia", "Coral reefs, waterfalls, Visayan island-hopping base.", "Jan–May", "MISSING_FLIGHT"),
        ("Jaipur", "India", "Asia", "Pink sandstone palaces, hilltop forts, textile bazaars.", "Nov–Feb", "MISSING_HOTEL"),
        ("Mumbai", "India", "Asia", "Art Deco seafront, spice bazaars, vibrant café culture.", "Nov–Feb", "DATE_MISMATCH"),
        ("Colombo", "Sri Lanka", "Asia", "Indian Ocean promenade, Dutch hospital courtyard, rail hub.", "Dec–Mar", "MISSING_HOTEL"),
        ("Kathmandu", "Nepal", "Asia", "Prayer-flag stupas, carved wooden squares, Himalayan views.", "Oct–Nov / Mar–Apr", "MISSING_FLIGHT"),
        ("Florence", "Italy", "Europe", "Renaissance domes, Oltrarno workshops, Tuscan hill day trips.", "Apr–Jun / Sep–Oct", "DATE_MISMATCH"),
        ("Venice", "Italy", "Europe", "Car-free lagoon canals, cicchetti bars, dawn San Marco.", "Apr–May / Sep–Oct", "DATE_MISMATCH"),
        ("Milan", "Italy", "Europe", "Marble Duomo spires, aperitivo canals, northern lakes rail.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Naples", "Italy", "Europe", "Wood-fired pizza alleys, Pompeii access, Bay of Naples ferries.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Amalfi Coast", "Italy", "Europe", "Lemon-grove cliffs, Positano ferries, Tyrrhenian coves.", "May–Jun / Sep", "MISSING_HOTEL"),
        ("Bologna", "Italy", "Europe", "Porticoed streets, handmade tortellini, Emilia rail hub.", "May–Jun / Sep–Oct", "DATE_MISMATCH"),
        ("Palermo", "Italy", "Europe", "Arab-Norman mosaics, open-air street markets, Sicilian coast.", "May–Jun / Sep–Oct", "MISSING_HOTEL"),
        ("Amsterdam", "Netherlands", "Europe", "Ring canals by bike, Rijksmuseum masters, brown cafés.", "May–Aug", "DATE_MISMATCH"),
        ("Bruges", "Belgium", "Europe", "Medieval brick canals, belfry chimes, quiet twilight lanes.", "May–Sep", "MISSING_HOTEL"),
        ("Brussels", "Belgium", "Europe", "Grand-Place guilds, comic murals, Eurostar crossroads.", "May–Sep", "DATE_MISMATCH"),
        ("Berlin", "Germany", "Europe", "Museum Island, leafy neighborhood parks, bold food scene.", "May–Sep", "DATE_MISMATCH"),
        ("Munich", "Germany", "Europe", "Bavarian beer gardens, Alpine rail access, river surfing.", "May–Sep", "DATE_MISMATCH"),
        ("Dresden", "Germany", "Europe", "Baroque Elbe skyline, green vaults, Prague rail corridor.", "May–Sep", "MISSING_HOTEL"),
        ("Zurich", "Switzerland", "Europe", "Alpine lake swims, clean tramways, mountain train hub.", "Jun–Sep", "DATE_MISMATCH"),
        ("Lucerne", "Switzerland", "Europe", "Covered wooden bridges, lake steamers, Pilatus peaks.", "Jun–Sep", "MISSING_HOTEL"),
        ("Copenhagen", "Denmark", "Europe", "Harbor baths, Nordic bakeries, colorful Nyhavn quays.", "Jun–Aug", "DATE_MISMATCH"),
        ("Stockholm", "Sweden", "Europe", "Archipelago ferries, Gamla Stan cobblestones, sunlit islands.", "Jun–Aug", "DATE_MISMATCH"),
        ("Oslo", "Norway", "Europe", "Fjord saunas, sculptural opera roof, forest tram trails.", "Jun–Aug", "DATE_MISMATCH"),
        ("Bergen", "Norway", "Europe", "Bryggen timber wharves, funicular ridge, fjord cruises.", "Jun–Aug", "MISSING_HOTEL"),
        ("Reykjavik", "Iceland", "Europe", "Geothermal pools, midnight summer sun, volcanic ring road.", "Jun–Aug", "DATE_MISMATCH"),
        ("Edinburgh", "United Kingdom", "Europe", "Volcanic castle crag, stone closes, Highland rail gateway.", "Jun–Aug", "DATE_MISMATCH"),
        ("Seville", "Spain", "Europe", "Orange-tree courtyards, Moorish tilework, flamenco nights.", "Mar–May / Oct", "DATE_MISMATCH"),
        ("Granada", "Spain", "Europe", "Alhambra palaces under Sierra Nevada, free tapas alleys.", "Apr–Jun / Sep–Oct", "MISSING_HOTEL"),
        ("San Sebastián", "Spain", "Europe", "Crescent bay beach, pintxos bar crawl, Basque coastline.", "Jun–Sep", "MISSING_HOTEL"),
        ("Valencia", "Spain", "Europe", "Turia garden riverbed, original paella, Mediterranean sand.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Lagos (Algarve)", "Portugal", "Europe", "Golden sea-arch cliffs, Atlantic grottos, walkable old town.", "Jun–Sep", "MISSING_HOTEL"),
        ("Nice", "France", "Europe", "Azure pebble bay, Cours Saleya markets, Riviera rail line.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Lyon", "France", "Europe", "Traboule passageways, classic bouchons, riverfront hills.", "May–Sep", "MISSING_HOTEL"),
        ("Kraków", "Poland", "Europe", "Vast medieval market square, Kazimierz cafes, Wawel castle.", "May–Sep", "DATE_MISMATCH"),
        ("Dubrovnik", "Croatia", "Europe", "Adriatic limestone walls, cliff swims, Elaphiti boats.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Split", "Croatia", "Europe", "Roman palace alleys, Dalmatian ferry hub, Marjan pine hill.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Ljubljana", "Slovenia", "Europe", "Car-free willow riverbank, hilltop castle, Lake Bled access.", "May–Sep", "MISSING_HOTEL"),
        ("Santorini", "Greece", "Europe", "Caldera sunset ledges, volcanic paths, Cycladic ferries.", "May–Jun / Sep", "DATE_MISMATCH"),
        ("Crete (Chania)", "Greece", "Europe", "Venetian harbor lanterns, gorge hikes, Cretan olive kitchens.", "May–Oct", "DATE_MISMATCH"),
        ("Nafplio", "Greece", "Europe", "Neoclassical Peloponnese harbor, hilltop Venetian fort.", "May–Oct", "MISSING_FLIGHT"),
        ("Meteora", "Greece", "Europe", "Clifftop stone monasteries above Thessaly plains.", "May–Jun / Sep", "MISSING_FLIGHT"),
        ("Cappadocia", "Turkey", "Europe", "Fairy-chimney valleys, dawn balloons, rock-cut chapels.", "Apr–Jun / Sep–Oct", "MISSING_HOTEL"),
        ("Tallinn", "Estonia", "Europe", "Hanseatic towers, Baltic ferries, creative timber quarters.", "Jun–Aug", "DATE_MISMATCH"),
        ("Helsinki", "Finland", "Europe", "Design district, island fortress ferries, waterfront saunas.", "Jun–Aug", "DATE_MISMATCH"),
        ("Montreal", "Canada", "Americas", "Old Port cobbles, wood-fired bagels, summer street festivals.", "Jun–Sep", "DATE_MISMATCH"),
        ("Quebec City", "Canada", "Americas", "Walled St. Lawrence bluff, European-style lanes, bistros.", "Jun–Sep", "MISSING_HOTEL"),
        ("Vancouver", "Canada", "Americas", "Seawall bike loops, Pacific seafood, mountain gondola views.", "Jun–Sep", "DATE_MISMATCH"),
        ("Banff", "Canada", "Americas", "Glacial turquoise lakes, alpine passes, wildlife valleys.", "Jul–Sep", "MISSING_FLIGHT"),
        ("Oaxaca", "Mexico", "Americas", "Seven-mole kitchens, artisan mezcal palenques, colonial stone.", "Oct–Apr", "MISSING_HOTEL"),
        ("San José (Costa Rica)", "Costa Rica", "Americas", "Cloud-forest volcano gateway, coffee valleys, Pacific drives.", "Dec–Apr / Jul", "DATE_MISMATCH"),
        ("Panama City", "Panama", "Americas", "Casco Viejo rooftops, canal locks, San Blas island jumps.", "Dec–Apr", "DATE_MISMATCH"),
        ("Bogotá", "Colombia", "Americas", "Andean gold museum, La Candelaria murals, mountain coffee.", "Jun–Aug", "DATE_MISMATCH"),
        ("Quito", "Ecuador", "Americas", "High-altitude colonial domes, Andean volcanoes, Galápagos hub.", "Jun–Sep", "DATE_MISMATCH"),
        ("Cusco", "Peru", "Americas", "Inca stonework alleys, Sacred Valley rail, Machu Picchu base.", "May–Sep", "MISSING_HOTEL"),
        ("Buenos Aires", "Argentina", "Americas", "Palermo parrillas, bookstore theaters, Recoleta boulevards.", "Oct–Nov / Mar–Apr", "DATE_MISMATCH"),
        ("Santiago", "Chile", "Americas", "Snow-capped Andes backdrop, Maipo vineyards, coastal Valparaíso.", "Nov–Mar", "DATE_MISMATCH"),
        ("Rio de Janeiro", "Brazil", "Americas", "Granite peaks over Ipanema surf, samba street corners.", "May–Sep", "DATE_MISMATCH"),
        ("Marrakech", "Morocco", "Middle East & Africa", "Courtyard riads, lantern-lit souks, Atlas mountain views.", "Mar–May / Oct–Nov", "DATE_MISMATCH"),
        ("Cairo", "Egypt", "Middle East & Africa", "Giza plateau dawn, Nile feluccas, historic bazaar lanes.", "Oct–Apr", "DATE_MISMATCH"),
        ("Cape Town", "South Africa", "Middle East & Africa", "Table Mountain cableway, peninsula penguins, Winelands drives.", "Nov–Mar", "DATE_MISMATCH"),
        ("Dubai", "UAE", "Middle East & Africa", "Desert dunes, spice-creek abras, futuristic skyline towers.", "Nov–Mar", "DATE_MISMATCH"),
        ("Amman", "Jordan", "Middle East & Africa", "Limestone hills, Levantine bakeries, Petra & Wadi Rum base.", "Mar–May / Sep–Nov", "MISSING_HOTEL"),
        ("Zanzibar", "Tanzania", "Middle East & Africa", "Stone Town carved doors, turquoise Indian Ocean reefs.", "Jun–Oct", "MISSING_HOTEL"),
        ("Sydney", "Australia", "Oceania", "Harbor bridge ferries, Bondi-to-Coogee cliff walk, coastal dining.", "Oct–Apr", "DATE_MISMATCH"),
        ("Melbourne", "Australia", "Oceania", "Espresso laneways, art galleries, Great Ocean Road trips.", "Oct–Apr", "DATE_MISMATCH"),
        ("Auckland", "New Zealand", "Oceania", "Volcanic harbor cones, Waiheke wine ferries, North Island hub.", "Dec–Mar", "DATE_MISMATCH"),
    ]

    sampled_dates = [
        "Jun 1, 2027",
        "Jun 15, 2027",
        "Jun 29, 2027",
        "Jul 13, 2027",
        "Jul 27, 2027",
        "Aug 10, 2027",
    ]

    all_dests = list(aligned_17)
    for idx, (city, country, region, sensory, season, gap_code) in enumerate(unaligned_93_specs):
        slug = "".join(ch if ch.isalnum() else "-" for ch in city.lower()).strip("-")
        f_date = sampled_dates[idx % len(sampled_dates)]
        h_date = sampled_dates[(idx + 2) % len(sampled_dates)]
        flight_usd = None if gap_code == "MISSING_FLIGHT" else 740 + ((idx * 47) % 620)
        hotel_5n = None if gap_code == "MISSING_HOTEL" else 580 + ((idx * 53) % 720)
        if gap_code == "DATE_MISMATCH":
            gap_reason = f"Flight sampled {f_date} while hotel sampled {h_date} — unaligned components are not summed."
        elif gap_code == "MISSING_HOTEL":
            gap_reason = f"Flight sampled {f_date}, but no same-date 5n hotel quote was captured."
        else:
            gap_reason = f"Hotel sampled {h_date}, but no direct sampled flight quote was captured."

        all_dests.append(
            {
                "id": slug,
                "city": city,
                "country": country,
                "region": region,
                "sensoryLine": sensory,
                "bestSeason": season,
                "alignedHeadlineUsd": None,
                "alignedDate": None,
                "sampledFlightPp": round(flight_usd / 2, 2) if flight_usd is not None else None,
                "cachedHotelNightly": round(hotel_5n / 5, 2) if hotel_5n is not None else None,
                "flightUsd": flight_usd,
                "flightDate": f_date if flight_usd is not None else None,
                "flightSource": "Flight Cache" if flight_usd is not None else "Not sampled",
                "hotel5nUsd": hotel_5n,
                "hotelDate": h_date if hotel_5n is not None else None,
                "hotelSource": "Hotel Cache" if hotel_5n is not None else "Not sampled",
                "checkedAt": "2026-12-15",
                "truthLabel": "gap",
                "gapCode": gap_code,
                "gapReason": gap_reason,
                "nearbyCorridors": [],
            }
        )

    assert len(all_dests) == 110, f"Expected 110 destinations, got {len(all_dests)}"
    aligned_count = sum(1 for d in all_dests if d["alignedHeadlineUsd"] is not None)
    assert aligned_count == 17, f"Expected 17/110 aligned destinations, got {aligned_count}"
    return all_dests


def render_robbie_demo(trip: dict[str, Any], css_text: str) -> str:
    stops_chunks: list[str] = []
    for stop in trip["stops"]:
        default_id = stop["defaultHotelByPreset"][trip["defaultPreset"]]
        hotel_chunks: list[str] = []
        has_split = any(h.get("splitEligible") for h in stop["hotels"])
        for h in stop["hotels"]:
            checked = " checked" if h["id"] == default_id else ""
            verified = h["provenance"]["truthLabel"] in ("live", "cached", "manual") and h["grossUsd"] is not None
            gross_str = f"${h['grossUsd']:,}" if verified else f"{h['provenance']['truthLabel'].upper()} (excluded)"
            cap_credit = min(h["creditUsd"], h["grossUsd"]) if verified else 0
            net_val = max(0, h["grossUsd"] - cap_credit) if verified else None
            net_str = (
                f"Net ${net_val:,}" + (f" (−${cap_credit:,})" if cap_credit > 0 else "")
                if net_val is not None
                else "Not in total"
            )
            tags = f'<span class="tag">{esc(h["tier"])}</span> <span class="tag {"good" if verified else "warn"}">{esc(h["provenance"]["truthLabel"])}</span>'
            if h.get("contingentCredit"):
                tags += ' <span class="tag warn">contingent</span>'
            if h.get("nonEditCreditNote"):
                tags += f' <span class="tag warn">{esc(h["nonEditCreditNote"])}</span>'

            if verified:
                if cap_credit > 0:
                    price_html = (
                        f'<div class="hprice-breakdown">\n'
                        f'      <div class="gross">Gross ${h["grossUsd"]:,}</div>\n'
                        f'      <div class="credit-line">Credit −${cap_credit:,}</div>\n'
                        f'    </div>\n'
                        f'    <div class="net">Net ${net_val:,}</div>'
                    )
                else:
                    price_html = (
                        f'<div class="gross no-credit">${h["grossUsd"]:,}</div>\n'
                        f'    <div class="no-credit-sub">No credit applied</div>'
                    )
            else:
                price_html = (
                    f'<div class="gross">{esc(gross_str)}</div>\n'
                    f'    <div class="net excluded">{esc(net_str)}</div>'
                )

            hotel_chunks.append(
                f"""<label class="hotel" data-stop="{esc(stop['id'])}" data-hotel="{esc(h['id'])}">
  <input type="radio" name="hotel-{esc(stop['id'])}" value="{esc(h['id'])}"{checked}>
  <div class="grow">
    <div class="hname">{esc(h['name'])} {tags}</div>
    <div class="hmeta">{esc(h['neighborhood'])} · {esc(h['cancellation'])} · {esc(' · '.join(h['perks']))}</div>
    <div class="hmeta">Source: {esc(h['provenance']['source'])} · Checked {esc(h['provenance']['checkedAt'])}</div>
  </div>
  <div class="hprice">
    {price_html}
  </div>
</label>"""
            )

        split_html = ""
        if has_split:
            split_html = f"""<div class="nights-split-grid" role="group" aria-label="Stay split controls for {esc(stop['city'])}">
  <button type="button" class="js-split-off" data-stop="{esc(stop['id'])}" aria-pressed="true">{esc(stop['nights'])}n single</button>
  <button type="button" class="js-split-on" data-stop="{esc(stop['id'])}" aria-pressed="false">2+2 split</button>
  <button type="button" disabled>{esc(stop['nights'])} nights</button>
  <button type="button" class="js-split-btn" data-stop="{esc(stop['id'])}" aria-pressed="false">Split OFF</button>
</div>"""

        links_bits: list[str] = []
        if stop.get("youtubeFeelUrl"):
            links_bits.append(
                f'<a href="{esc(safe_url(stop["youtubeFeelUrl"]))}" rel="noopener noreferrer">Watch neighborhood feel on YouTube</a>'
            )
        if stop.get("bookingUrl"):
            links_bits.append(
                f'<a href="{esc(safe_url(stop["bookingUrl"]))}" rel="noopener noreferrer">Direct stay page</a>'
            )
        links_suffix = (" · " + " · ".join(links_bits)) if links_bits else ""

        stops_chunks.append(
            f"""<section class="stop" id="stop-{esc(stop['id'])}">
  <div class="stop-head">
    <div class="eyebrow">{esc(stop['country'])}</div>
    <h2>{esc(stop['city'])}</h2>
    <div class="dates">{esc(stop['datesLabel'])} · {esc(stop['nights'])} nights</div>
  </div>
  <div class="card">
    <h3>Hotel picks in {esc(stop['city'])}</h3>
    <div class="hotels">{''.join(hotel_chunks)}</div>
    {split_html}
    <p class="small">{esc(stop['paymentNote'])}{links_suffix}</p>
  </div>
</section>"""
        )

    shapes_chunks: list[str] = []
    for idx, sh in enumerate(trip["shapes"]):
        pressed = "true" if idx == 0 else "false"
        unpriced = sh["unpricedNights"] > 0 or sh["truthLabel"] not in ("live", "cached", "manual") or sh["deltaUsd"] is None
        if unpriced:
            impact = f"Excluded ({sh['unpricedNights']} unpriced nights — relabels Partial Total)"
        elif sh["deltaUsd"] == 0:
            impact = "Baseline ($0 delta)"
        else:
            delta_abs = abs(sh["deltaUsd"])
            sign = "+" if sh["deltaUsd"] > 0 else "−"
            impact = f"{sign}${delta_abs:,} ({sh['truthLabel']})"
        shapes_chunks.append(
            f"""<button type="button" class="shape-btn js-shape-btn" data-shape="{esc(sh['id'])}" aria-pressed="{pressed}">
  <span class="shape-title">{esc(sh['title'])} <span class="tag {'warn' if unpriced else 'good'}">{esc(sh['truthLabel'])}</span></span>
  <span class="small">{esc(sh['summary'])}</span>
  <span class="shape-giveup"><strong>Give-up:</strong> {esc(sh['giveUp'])}</span>
  <span class="small"><strong>Price impact:</strong> {esc(impact)}</span>
</button>"""
        )

    pay_chunks = [
        f"""<div class="pay-row">
  <div>
    <strong>{esc(r['stopLabel'])}</strong>{' <span class="tag warn">contingent</span>' if r['contingent'] else ''}
    <div class="small">{esc(r['strategy'])}{(' — ' + esc(r['contingentReason'])) if r.get('contingentReason') else ''}</div>
  </div>
  <div class="r"><strong>{'−$' + format(r['creditUsd'], ',') if r['creditUsd'] > 0 else '$0'}</strong></div>
</div>"""
        for r in trip["paymentRouting"]
    ]

    er = trip["eraserOption"]
    eraser_html = f"""<label class="toggle-line">
  <input type="checkbox" id="js-eraser-toggle">
  <div>
    <strong>{esc(er['label'])}</strong> <span class="tag warn">contingent</span>
    <div class="small">{esc(er['description'])} (up to ${esc(format(er['maxOffsetUsd'], ','))} offset · {esc(er['note'])})</div>
  </div>
</label>"""

    exc_group_chunks: list[str] = []
    for stop in trip["stops"]:
        items = [e for e in trip["excursions"] if e["stopId"] == stop["id"]]
        cards: list[str] = []
        for e in items:
            pressed = "true" if e["defaultEnabled"] else "false"
            verified = e["truthLabel"] in ("live", "cached", "manual") and e["priceUsd"] is not None
            price_str = f"${e['priceUsd']:,}" if verified else "Excluded"
            cards.append(
                f"""<div>
  <button type="button" class="exc js-exc-btn" data-exc="{esc(e['id'])}" aria-pressed="{pressed}">
    <div class="exc-no-photo">
      <span class="city-kicker">{esc(e['city'])} · {esc(e['category'].replace('_', ' '))}</span>
      <span class="card-lead">{esc(e['durationLabel'])} · {esc(e['perGroupNote'])}</span>
      <span class="no-photo-note">Verified details below · photo pending</span>
    </div>
    <div class="exc-body">
      <span class="state">{'✓ On' if e['defaultEnabled'] else 'Off'}</span>
      <div class="grow">
        <div class="ename">{esc(e['title'])}</div>
        <div class="small">{esc(e['summary'])} · {esc(e['durationLabel'])} ({esc(e['perGroupNote'])})</div>
      </div>
      <div class="eprice">{esc(price_str)}</div>
    </div>
  </button>
  <div class="exc-src">Source: <a href="{esc(safe_url(e['sourceUrl']))}" rel="noopener noreferrer">{esc(e['source'])}</a> · Checked {esc(e['checkedAt'])} · Label: {esc(e['truthLabel'])}</div>
</div>"""
            )
        exc_group_chunks.append(
            f"""<div class="exc-group">
  <h3>{esc(stop['city'])}</h3>
  <div class="exc-grid">{''.join(cards)}</div>
</div>"""
        )

    hop_chunks: list[str] = []
    for hop in trip["hops"]:
        verified = hop["truthLabel"] in ("live", "cached", "manual") and hop["fareUsd"] is not None
        body = (
            f"<strong>${hop['fareUsd']:,}</strong> ({esc(hop['source'])}, checked {esc(hop['checkedAt'])})"
            if verified
            else f"<strong>Named gap (not in total):</strong> {esc(hop['gapReason'])}"
        )
        hop_chunks.append(
            f"""<div class="{'hop' if verified else 'gap'}">
  <div class="route-line">{esc(hop['fromCity'])} → {esc(hop['toCity'])} <span class="tag {'good' if verified else 'warn'}">{esc(hop['truthLabel'])}</span></div>
  <div class="small">{esc(hop['datesLabel'])} · {esc(hop['mode'])} · {esc(hop['durationLabel'])}</div>
  <p>{body}</p>
  <div class="small">Documented leads: {esc(' · '.join(hop['leads']))}</div>
</div>"""
        )

    ext_chunks = [
        f"""<div class="gap">
  <label class="toggle-line" style="margin-top:0">
    <input type="checkbox" class="js-ext-toggle" data-ext="{esc(ext['id'])}">
    <div>
      <strong>{esc(ext['title'])}</strong> <span class="tag warn">{esc(ext['kind'].replace('_', ' '))}</span> <span class="tag warn">not in total</span>
      <div class="small">{esc(ext['transitLabel'])} · <strong>Give-up:</strong> {esc(ext['giveUp'])}</div>
      <div class="small"><strong>Gap:</strong> {esc(ext['gapReason'])} ({esc(ext['estimatedDeltaNote'])})</div>
    </div>
  </label>
</div>"""
        for ext in trip["extensions"]
    ]

    gap_chunks = [
        f"""<div class="gap">
  <div class="gap-head"><strong>{esc(g['title'])}</strong> <span class="tag warn">{esc(g['code'])}</span></div>
  <p class="small">{esc(g['detail'])} — <em>Affected:</em> {esc(g['affectedItem'])}. <em>Next step:</em> {esc(g['actionHint'])}</p>
</div>"""
        for g in trip["gaps"]
    ]

    payload_json = safe_json_for_script(trip)

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>{esc(trip['title'])}</title>
<style>
{css_text}
</style>
</head>
<body class="robbie-page">
<a href="#main-content" class="skip-link">Skip to main content</a>
<main id="main-content" tabindex="-1" class="robbie-main">
  <!-- 1. Hero + Route Pills + Freshness Banner + Section Nav -->
  <header class="hero" id="top">
    <div class="eyebrow">Verified Trip Snapshot · {esc(trip['travelers'])} Travelers</div>
    <h1>{esc(trip['title'])}</h1>
    <p class="sub">{esc(trip['subtitle'])}</p>
    <ul class="route">
      {''.join(f"<li>{esc(p['stop'])} <span>{esc(p['nightsLabel'])}</span></li>" for p in trip['routePills'])}
    </ul>
    <div class="banner">
      <strong>Freshness &amp; truth scope:</strong> {esc(trip['freshnessLabel'])} (checked {esc(trip['checkedAt'])}). {esc(trip['claimDisclaimer'])} Estimates and gaps are strictly excluded from totals and CSV exports.
    </div>
    <nav class="nav" aria-label="Trip sections">
      <a href="#stops">Hotels &amp; presets</a>
      <a href="#shape">Worth deciding</a>
      <a href="#payment">Payment routing</a>
      <a href="#excursions">Excursions &amp; sights</a>
      <a href="#hops">Getting between stops</a>
      <a href="#breakdown">Breakdown &amp; CSV</a>
      <a href="#extensions">Extension scout</a>
      <a href="#gaps">Named gaps</a>
    </nav>
  </header>

  <!-- 2. Value / Mid / Luxury Presets + Stops -->
  <section class="section-block" id="stops">
    <div class="section-head">
      <div class="eyebrow">Step 1 · Stays</div>
      <h2>Choose a preset or pick per stop</h2>
      <p class="sub">Compact full-width rows on phone with a Showing badge; credits are capped cleanly at room gross.</p>
    </div>
    <div class="presets" role="group" aria-label="Hotel tier presets">
      <button type="button" class="preset js-preset-btn" data-preset="value" aria-pressed="true">
        <span class="preset-main"><span class="name">Value <span class="showing-badge">Showing</span></span><span class="note">Smart baseline, lower outlay</span></span>
        <span class="price" id="preset-price-value">--</span>
      </button>
      <button type="button" class="preset js-preset-btn" data-preset="mid" aria-pressed="false">
        <span class="preset-main"><span class="name">Mid-Range <span class="showing-badge">Showing</span></span><span class="note">Premium feel (no Edit credit)</span></span>
        <span class="price" id="preset-price-mid">--</span>
      </button>
      <button type="button" class="preset js-preset-btn" data-preset="luxury" aria-pressed="false">
        <span class="preset-main"><span class="name">Luxury <span class="showing-badge">Showing</span></span><span class="note">Flagship hotels &amp; perks</span></span>
        <span class="price" id="preset-price-luxury">--</span>
      </button>
    </div>
    {''.join(stops_chunks)}
  </section>

  <!-- 3. Ways to Shape It (Worth Deciding) -->
  <section class="section-block" id="shape">
    <div class="section-head">
      <div class="eyebrow">Step 2 · Worth Deciding</div>
      <h2>Ways to shape it</h2>
      <p class="sub">Each option names its explicit give-up. Selecting unpriced nights immediately relabels the total bar as a Partial Total and excludes unpriced nights.</p>
    </div>
    <div class="shape-grid">{''.join(shapes_chunks)}</div>
  </section>

  <!-- 4. Payment Routing -->
  <section class="section-block" id="payment">
    <div class="section-head">
      <div class="eyebrow">Step 3 · Generic Payment Routing</div>
      <h2>Credits, contingent flags &amp; eraser toggle</h2>
      <p class="sub">Generic traveler-entered rules only. Zero personal account data or balances. Offer-specific terms must be checked before checkout.</p>
    </div>
    <div class="card">
      {''.join(pay_chunks)}
      {eraser_html}
    </div>
  </section>

  <!-- 5. Excursions & Sights -->
  <section class="section-block" id="excursions">
    <div class="section-head">
      <div class="eyebrow">Step 4 · Experiences</div>
      <h2>Excursions &amp; sights</h2>
      <p class="sub">Anchors default on; optional add-ons default off. Rough estimates are quarantined out of verified totals.</p>
    </div>
    {''.join(exc_group_chunks)}
  </section>

  <!-- 6. Getting Between Stops -->
  <section class="section-block" id="hops">
    <div class="section-head">
      <div class="eyebrow">Step 5 · Transfers</div>
      <h2>Getting between stops</h2>
      <p class="sub">Verified fares enter the ledger; unpriced long-haul open-jaw segments remain named gaps.</p>
    </div>
    {''.join(hop_chunks)}
  </section>

  <!-- 7. Breakdown + CSV / Copy Summary / Print / Lossless Plan Code -->
  <section class="section-block" id="breakdown">
    <div class="section-head">
      <div class="eyebrow">Step 6 · Truth Ledger</div>
      <h2>Selected breakdown &amp; exports</h2>
      <p class="sub" id="js-breakdown-subtitle">Recalculates live on every toggle.</p>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table class="ledger-table">
          <thead>
            <tr><th>Item</th><th>Truth</th><th class="r">Gross USD</th><th class="r">Credits</th><th class="r">Net USD</th></tr>
          </thead>
          <tbody id="js-ledger-body"></tbody>
        </table>
      </div>
      <div class="actions">
        <button type="button" id="js-csv-btn">Download RFC-4180 CSV</button>
        <button type="button" class="secondary" id="js-copy-btn">Copy Plain Summary</button>
        <button type="button" class="secondary" id="js-print-btn">Print / PDF</button>
        <button type="button" class="secondary" id="js-copy-code-btn">Copy Plan Code</button>
      </div>
      <div class="plan-code-box">
        <input type="text" id="js-plan-code-input" aria-label="Lossless Plan Code" placeholder="Paste TBP1 Plan Code to restore exact selections...">
        <button type="button" class="secondary" id="js-load-code-btn">Load Plan Code</button>
      </div>
      <p id="js-export-feedback" hidden></p>
    </div>
  </section>

  <!-- 8. Extension Scout at Bottom -->
  <section class="section-block" id="extensions">
    <div class="section-head">
      <div class="eyebrow">Step 7 · Optional Ideas</div>
      <h2>Extension scout</h2>
      <p class="sub">Within-trip swaps, day trips, or contingent flight changes. Unpriced extensions stay strictly excluded from totals.</p>
    </div>
    {''.join(ext_chunks)}
  </section>

  <!-- 9. Named Gaps & Source Provenance -->
  <section class="section-block" id="gaps">
    <div class="section-head">
      <div class="eyebrow">Step 8 · Honesty Ledger</div>
      <h2>Named gaps &amp; quarantined items</h2>
      <p class="sub">Every missing quote or rough estimate is named below and excluded from numeric totals and CSV sums.</p>
    </div>
    {''.join(gap_chunks)}
    <div id="js-dynamic-quarantine"></div>
  </section>

  <footer class="robbie-footer">
    <p>100% offline static HTML demo generated by TripBuilderPort · Checked {esc(trip['checkedAt'])} · No automated checkout or booking performed.</p>
  </footer>
</main>

<aside class="totalbar" aria-label="Selected total bar">
  <div class="inner">
    <div class="total-live" aria-live="polite" aria-atomic="true">
      <div class="label" id="js-total-label">Calculating verified total...</div>
      <div class="amount" id="js-total-amount">--</div>
    </div>
    <a href="#breakdown">Ledger ↓</a>
  </div>
</aside>

<script>
(function(){{
  const TRIP = {payload_json};
  const VERIFIED = new Set(["live","cached","manual"]);
  const state = {{
    preset: TRIP.defaultPreset || "value",
    selectedHotelByStop: {{}},
    splitByStop: {{}},
    selectedShapeId: TRIP.shapes[0].id,
    eraserEnabled: false,
    enabledExcursionIds: new Set(TRIP.excursions.filter(function(e){{return e.defaultEnabled;}}).map(function(e){{return e.id;}})),
    selectedExtensionIds: new Set()
  }};
  TRIP.stops.forEach(function(s){{
    state.selectedHotelByStop[s.id] = s.defaultHotelByPreset[state.preset] || s.hotels[0].id;
    state.splitByStop[s.id] = false;
  }});

  function roundUsd(n){{ return Math.round(n * 100) / 100; }}
  function fmtUsd(n){{
    var num = Number(n);
    var abs = Math.abs(num);
    var s = abs.toLocaleString("en-US", {{ minimumFractionDigits: Number.isInteger(abs) ? 0 : 2, maximumFractionDigits: 2 }});
    return num < 0 ? "−$" + s : "$" + s;
  }}
  function setFeedback(msg, isError){{
    var el = document.getElementById("js-export-feedback");
    if(!el) return;
    el.hidden = !msg;
    el.className = isError ? "feedback-alert" : "feedback-ok";
    el.setAttribute("role", isError ? "alert" : "status");
    el.setAttribute("aria-live", isError ? "assertive" : "polite");
    el.textContent = isError ? "⚠ " + msg : msg;
  }}
  function esc(s){{
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }}
  function csvCell(v){{
    if(v === null || v === undefined) return "";
    var s = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : String(v);
    if(typeof v === "string"){{
      var t = s.replace(/^ +/, "");
      var c = t.charAt(0);
      if(c==="=" || c==="+" || c==="-" || c==="@" || c==="\\t" || c==="\\r" || s.charAt(0)==="\\t" || s.charAt(0)==="\\r"){{ s = "'" + s; }}
    }}
    if(/[",\\r\\n]/.test(s)) return '"' + s.replace(/"/g,'""') + '"';
    return s;
  }}
  function resolveHotel(stop, map){{
    var id = map[stop.id];
    return stop.hotels.find(function(h){{return h.id === id;}}) || stop.hotels[0];
  }}

  function computeTotals(customMap){{
    var map = customMap || state.selectedHotelByStop;
    var hGross = 0, hCred = 0, hopsUsd = 0, excUsd = 0, shapeDelta = 0;
    var unpriced = [], shortExcl = [], quarantined = [], rows = [];

    TRIP.stops.forEach(function(stop){{
      var h = resolveHotel(stop, map);
      var useSplit = Boolean(state.splitByStop[stop.id] && h.splitEligible);
      var gross = useSplit && typeof h.splitGrossUsd === "number" ? h.splitGrossUsd : h.grossUsd;
      var rawCredit = useSplit && typeof h.splitCreditUsd === "number" ? h.splitCreditUsd : h.creditUsd;
      if(!VERIFIED.has(h.provenance.truthLabel) || gross === null){{
        unpriced.push(stop.city + " hotel excluded (" + h.provenance.truthLabel + ")");
        shortExcl.push(stop.city + " hotel");
        quarantined.push({{label: stop.city + " — " + h.name, truth: h.provenance.truthLabel, reason: "Not in verified total"}});
        rows.push({{item: stop.city + " · " + h.name, status: "EXCLUDED", gross: null, credit: null, net: null}});
        return;
      }}
      var cap = Math.max(0, Math.min(rawCredit, gross));
      hGross += gross;
      hCred += cap;
      rows.push({{item: stop.city + " · " + h.name + (useSplit ? " (2+2 split)" : ""), status: h.provenance.truthLabel, gross: gross, credit: cap, net: roundUsd(gross - cap)}});
    }});

    var sh = TRIP.shapes.find(function(s){{return s.id === state.selectedShapeId;}});
    if(sh && sh.mode !== "baseline"){{
      if(sh.unpricedNights > 0 || !VERIFIED.has(sh.truthLabel) || sh.deltaUsd === null){{
        var msg = sh.unpricedNights > 0 ? sh.title + " adds " + sh.unpricedNights + " unpriced night(s)" : sh.title + " excluded";
        unpriced.push(msg);
        var m = sh.title.match(/nights?\\s+(.+)$/i);
        shortExcl.push(sh.unpricedNights > 0 ? "+" + sh.unpricedNights + "n " + (m ? m[1].trim() : "shape") : sh.title.split(":")[0].trim());
        quarantined.push({{label: "Shape: " + sh.title, truth: sh.truthLabel, reason: msg}});
        rows.push({{item: "Shape · " + sh.title, status: "GAP (not in total)", gross: null, credit: null, net: null}});
      }} else {{
        shapeDelta = sh.deltaUsd;
        rows.push({{item: "Shape · " + sh.title, status: sh.truthLabel, gross: shapeDelta, credit: 0, net: shapeDelta}});
      }}
    }}

    TRIP.hops.forEach(function(hop){{
      if(!VERIFIED.has(hop.truthLabel) || hop.fareUsd === null){{
        unpriced.push("Hop " + hop.fromCity + " -> " + hop.toCity + " (" + (hop.gapReason || "gap") + ")");
        shortExcl.push(hop.fromCity.toLowerCase().indexOf("home") !== -1 ? "open-jaw flight" : hop.fromCity + "→" + hop.toCity);
        quarantined.push({{label: "Hop: " + hop.fromCity + " -> " + hop.toCity, truth: hop.truthLabel, reason: hop.gapReason || "Unpriced"}});
        rows.push({{item: "Hop · " + hop.fromCity + " -> " + hop.toCity, status: "GAP (not in total)", gross: null, credit: null, net: null}});
      }} else {{
        hopsUsd += hop.fareUsd;
        rows.push({{item: "Hop · " + hop.fromCity + " -> " + hop.toCity, status: hop.truthLabel, gross: hop.fareUsd, credit: 0, net: hop.fareUsd}});
      }}
    }});

    TRIP.excursions.forEach(function(e){{
      if(!state.enabledExcursionIds.has(e.id)) return;
      if(!VERIFIED.has(e.truthLabel) || e.priceUsd === null){{
        unpriced.push("Excursion " + e.title + " (" + e.truthLabel + ")");
        shortExcl.push(e.city + " excursion");
        quarantined.push({{label: "Excursion: " + e.title, truth: e.truthLabel, reason: "Quarantined (" + e.truthLabel + ") — not in total"}});
        rows.push({{item: "Excursion · " + e.title, status: "EXCLUDED (" + e.truthLabel + ")", gross: null, credit: null, net: null}});
      }} else {{
        excUsd += e.priceUsd;
        rows.push({{item: "Excursion · " + e.title, status: e.truthLabel, gross: e.priceUsd, credit: 0, net: e.priceUsd}});
      }}
    }});

    TRIP.extensions.forEach(function(ext){{
      if(!state.selectedExtensionIds.has(ext.id)) return;
      unpriced.push("Extension " + ext.title + " (" + ext.gapReason + ")");
      shortExcl.push(ext.title.split("(")[0].trim().slice(0, 26));
      quarantined.push({{label: "Extension: " + ext.title, truth: ext.truthLabel, reason: ext.gapReason}});
      rows.push({{item: "Extension · " + ext.title, status: "GAP (not in total)", gross: null, credit: null, net: null}});
    }});

    var vGross = roundUsd(hGross + hopsUsd + excUsd + shapeDelta);
    var preEraser = Math.max(0, roundUsd(vGross - hCred));
    var eraser = state.eraserEnabled && TRIP.eraserOption ? roundUsd(Math.min(TRIP.eraserOption.maxOffsetUsd, preEraser)) : 0;
    if(eraser > 0){{
      rows.push({{item: TRIP.eraserOption.label, status: "contingent offset", gross: 0, credit: eraser, net: -eraser}});
    }}
    var vCred = roundUsd(hCred + eraser);
    var vNet = Math.max(0, roundUsd(vGross - vCred));
    var isPartial = unpriced.length > 0;
    var exclSummary = shortExcl.length ? " (" + shortExcl.slice(0,2).join(", ") + (shortExcl.length > 2 ? ", +" + (shortExcl.length - 2) + " more" : "") + ")" : "";
    return {{
      verifiedGross: vGross,
      verifiedCredits: vCred,
      verifiedNet: vNet,
      isPartial: isPartial,
      label: isPartial ? ("Partial total · " + unpriced.length + " unpriced " + (unpriced.length === 1 ? "item" : "items") + " excluded" + exclSummary) : "Verified selected total (net after capped credits)",
      quarantined: quarantined,
      rows: rows
    }};
  }}

  function render(){{
    var t = computeTotals();
    document.getElementById("js-total-amount").textContent = fmtUsd(t.verifiedNet);
    document.getElementById("js-total-label").textContent = t.label;
    document.getElementById("js-breakdown-subtitle").textContent = t.label;

    var tbody = document.getElementById("js-ledger-body");
    var html = t.rows.map(function(r){{
      return "<tr><td data-label='Item'>" + esc(r.item) + "</td><td data-label='Truth'>" + esc(r.status) + "</td><td class='r' data-label='Gross'>" +
        (r.gross === null ? "—" : esc(fmtUsd(r.gross))) + "</td><td class='r' data-label='Credits'>" +
        (r.credit === null ? "—" : (r.credit > 0 ? "−" + esc(fmtUsd(r.credit)) : "$0")) + "</td><td class='r' data-label='Net USD'>" +
        (r.net === null ? "Excluded" : esc(fmtUsd(r.net))) + "</td></tr>";
    }}).join("");
    html += "<tr class='total'><td colspan='2' data-label='Total'>" + esc(t.label) + "</td><td class='r' data-label='Gross'>" + esc(fmtUsd(t.verifiedGross)) +
      "</td><td class='r' data-label='Credits'>−" + esc(fmtUsd(t.verifiedCredits)) + "</td><td class='r' data-label='Net USD'>" + esc(fmtUsd(t.verifiedNet)) + "</td></tr>";
    tbody.innerHTML = html;

    document.getElementById("js-dynamic-quarantine").innerHTML = t.quarantined.map(function(q){{
      return "<div class='gap'><div class='gap-head'><strong>" + esc(q.label) + "</strong> <span class='tag warn'>" + esc(q.truth) + " quarantined</span></div><div class='small'>" + esc(q.reason) + "</div></div>";
    }}).join("");

    ["value","mid","luxury"].forEach(function(tier){{
      var map = {{}};
      TRIP.stops.forEach(function(s){{ map[s.id] = s.defaultHotelByPreset[tier] || s.hotels[0].id; }});
      var pt = computeTotals(map);
      var el = document.getElementById("preset-price-" + tier);
      if(el) el.textContent = fmtUsd(pt.verifiedNet) + (pt.isPartial ? " partial" : "");
    }});
  }}

  function buildCsv(){{
    var t = computeTotals();
    var rows = [["Stop","Dates","Hotel","Gross USD","Credits","Note"]];
    TRIP.stops.forEach(function(stop){{
      var h = resolveHotel(stop, state.selectedHotelByStop);
      var useSplit = Boolean(state.splitByStop[stop.id] && h.splitEligible);
      var gross = useSplit && typeof h.splitGrossUsd === "number" ? h.splitGrossUsd : h.grossUsd;
      var credit = useSplit && typeof h.splitCreditUsd === "number" ? h.splitCreditUsd : h.creditUsd;
      if(!VERIFIED.has(h.provenance.truthLabel) || gross === null){{
        rows.push(["Gap", stop.datesLabel, "Gap: " + h.name, "", "", "EXCLUDED (not in total)"]);
      }} else {{
        var cap = Math.max(0, Math.min(credit, gross));
        rows.push([stop.city, stop.datesLabel, h.name, gross, cap, "Truth: " + h.provenance.truthLabel + " | Source: " + h.provenance.source + " | Checked: " + h.provenance.checkedAt + (useSplit ? " | 2+2 split active" : "")]);
      }}
    }});
    TRIP.hops.forEach(function(hop){{
      if(!VERIFIED.has(hop.truthLabel) || hop.fareUsd === null){{
        rows.push(["Gap", hop.datesLabel, "Hop: " + hop.fromCity + " -> " + hop.toCity, "", "", "GAP (not in total): " + (hop.gapReason || "unpriced")]);
      }} else {{
        rows.push([hop.fromCity + " -> " + hop.toCity, hop.datesLabel, hop.mode + " transfer", hop.fareUsd, 0, "Truth: " + hop.truthLabel + " | Source: " + hop.source + " | Checked: " + hop.checkedAt]);
      }}
    }});
    TRIP.excursions.forEach(function(e){{
      if(!state.enabledExcursionIds.has(e.id)) return;
      var meta = "Source: " + e.source + " | URL: " + e.sourceUrl + " | Checked: " + e.checkedAt;
      if(!VERIFIED.has(e.truthLabel) || e.priceUsd === null){{
        rows.push(["Gap", e.city, "Excursion: " + e.title, "", "", "EXCLUDED (not in total) | " + meta]);
      }} else {{
        rows.push([e.city, "Excursion", e.title, e.priceUsd, 0, "Truth: " + e.truthLabel + " | " + meta]);
      }}
    }});
    TRIP.gaps.forEach(function(g){{ rows.push(["Gap", g.code, g.title, "", "", "GAP (not in total): " + g.detail]); }});
    rows.push([t.isPartial ? "PARTIAL TOTAL (gaps excluded)" : "VERIFIED TOTAL", TRIP.checkedAt, "Net USD: " + t.verifiedNet, t.verifiedGross, t.verifiedCredits, t.label]);
    return rows.map(function(r){{ return r.map(csvCell).join(","); }}).join("\\r\\n") + "\\r\\n";
  }}

  function setSplit(stopId, on){{
    state.splitByStop[stopId] = Boolean(on);
    var offBtn = document.querySelector('.js-split-off[data-stop="' + stopId + '"]');
    var onBtn = document.querySelector('.js-split-on[data-stop="' + stopId + '"]');
    var togBtn = document.querySelector('.js-split-btn[data-stop="' + stopId + '"]');
    if(offBtn) offBtn.setAttribute("aria-pressed", String(!state.splitByStop[stopId]));
    if(onBtn) onBtn.setAttribute("aria-pressed", String(state.splitByStop[stopId]));
    if(togBtn){{
      togBtn.setAttribute("aria-pressed", String(state.splitByStop[stopId]));
      togBtn.textContent = state.splitByStop[stopId] ? "Split ON" : "Split OFF";
    }}
    render();
  }}

  document.querySelectorAll(".js-preset-btn").forEach(function(btn){{
    btn.addEventListener("click", function(){{
      var tier = btn.getAttribute("data-preset");
      state.preset = tier;
      document.querySelectorAll(".js-preset-btn").forEach(function(b){{ b.setAttribute("aria-pressed", String(b === btn)); }});
      TRIP.stops.forEach(function(s){{
        var pick = s.defaultHotelByPreset[tier] || s.hotels[0].id;
        state.selectedHotelByStop[s.id] = pick;
        var radio = document.querySelector('input[name="hotel-' + s.id + '"][value="' + pick + '"]');
        if(radio) radio.checked = true;
      }});
      render();
    }});
  }});

  document.querySelectorAll('label.hotel input[type="radio"]').forEach(function(inp){{
    inp.addEventListener("change", function(){{
      var stopId = inp.closest("label.hotel").getAttribute("data-stop");
      state.selectedHotelByStop[stopId] = inp.value;
      render();
    }});
  }});

  document.querySelectorAll(".js-split-off").forEach(function(btn){{
    btn.addEventListener("click", function(){{ setSplit(btn.getAttribute("data-stop"), false); }});
  }});
  document.querySelectorAll(".js-split-on").forEach(function(btn){{
    btn.addEventListener("click", function(){{ setSplit(btn.getAttribute("data-stop"), true); }});
  }});
  document.querySelectorAll(".js-split-btn").forEach(function(btn){{
    btn.addEventListener("click", function(){{ setSplit(btn.getAttribute("data-stop"), !state.splitByStop[btn.getAttribute("data-stop")]); }});
  }});

  document.querySelectorAll(".js-shape-btn").forEach(function(btn){{
    btn.addEventListener("click", function(){{
      state.selectedShapeId = btn.getAttribute("data-shape");
      document.querySelectorAll(".js-shape-btn").forEach(function(b){{ b.setAttribute("aria-pressed", String(b === btn)); }});
      render();
    }});
  }});

  document.getElementById("js-eraser-toggle").addEventListener("change", function(e){{
    state.eraserEnabled = e.target.checked;
    render();
  }});

  document.querySelectorAll(".js-exc-btn").forEach(function(btn){{
    btn.addEventListener("click", function(){{
      var id = btn.getAttribute("data-exc");
      if(state.enabledExcursionIds.has(id)){{
        state.enabledExcursionIds.delete(id);
        btn.setAttribute("aria-pressed", "false");
        btn.querySelector(".state").textContent = "Off";
      }} else {{
        state.enabledExcursionIds.add(id);
        btn.setAttribute("aria-pressed", "true");
        btn.querySelector(".state").textContent = "✓ On";
      }}
      render();
    }});
  }});

  document.querySelectorAll(".js-ext-toggle").forEach(function(inp){{
    inp.addEventListener("change", function(){{
      var id = inp.getAttribute("data-ext");
      if(inp.checked) state.selectedExtensionIds.add(id);
      else state.selectedExtensionIds.delete(id);
      render();
    }});
  }});

  document.getElementById("js-csv-btn").addEventListener("click", function(){{
    var csv = buildCsv();
    var blob = new Blob([csv], {{type: "text/csv;charset=utf-8"}});
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = TRIP.id + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback("Downloaded RFC-4180 CSV with gaps & estimates quarantined.", false);
  }});

  document.getElementById("js-copy-btn").addEventListener("click", function(){{
    var t = computeTotals();
    var text = TRIP.title + "\\n" + t.label + ": " + fmtUsd(t.verifiedNet) + " (Gross " + fmtUsd(t.verifiedGross) + ", Credits -" + fmtUsd(t.verifiedCredits) + ")\\nChecked: " + TRIP.checkedAt;
    if(navigator.clipboard && navigator.clipboard.writeText){{
      navigator.clipboard.writeText(text).then(function(){{
        setFeedback("Copied plain summary to clipboard.", false);
      }});
    }} else {{
      setFeedback(text, false);
    }}
  }});

  document.getElementById("js-print-btn").addEventListener("click", function(){{ window.print(); }});

  document.getElementById("js-copy-code-btn").addEventListener("click", function(){{
    var env = {{
      v: 1,
      kind: "robbie",
      payload: {{
        preset: state.preset,
        selectedHotelByStop: state.selectedHotelByStop,
        splitByStop: state.splitByStop,
        selectedShapeId: state.selectedShapeId,
        eraserEnabled: state.eraserEnabled,
        enabledExcursionIds: Array.from(state.enabledExcursionIds),
        selectedExtensionIds: Array.from(state.selectedExtensionIds)
      }}
    }};
    var code = "TBP1." + btoa(unescape(encodeURIComponent(JSON.stringify(env)))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
    document.getElementById("js-plan-code-input").value = code;
    if(navigator.clipboard && navigator.clipboard.writeText){{
      navigator.clipboard.writeText(code).then(function(){{
        setFeedback("Copied lossless Plan Code to clipboard.", false);
      }});
    }} else {{
      setFeedback("Generated lossless Plan Code.", false);
    }}
  }});

  document.getElementById("js-load-code-btn").addEventListener("click", function(){{
    var raw = (document.getElementById("js-plan-code-input").value || "").trim();
    if(!raw.startsWith("TBP1.")){{ setFeedback("Invalid Plan Code — please paste a valid TBP1 code.", true); return; }}
    try {{
      var b64 = raw.slice(5).replace(/-/g,"+").replace(/_/g,"/");
      while(b64.length % 4) b64 += "=";
      var env = JSON.parse(decodeURIComponent(escape(atob(b64))));
      if(!env || env.v !== 1 || env.kind !== "robbie" || !env.payload) throw new Error("bad");
      var p = env.payload;
      state.preset = p.preset || state.preset;
      state.selectedHotelByStop = p.selectedHotelByStop || state.selectedHotelByStop;
      state.splitByStop = p.splitByStop || state.splitByStop;
      state.selectedShapeId = p.selectedShapeId || state.selectedShapeId;
      state.eraserEnabled = Boolean(p.eraserEnabled);
      state.enabledExcursionIds = new Set(p.enabledExcursionIds || []);
      state.selectedExtensionIds = new Set(p.selectedExtensionIds || []);
      render();
      setFeedback("Restored Plan Code losslessly.", false);
    }} catch(err){{
      setFeedback("Invalid Plan Code — please paste a valid TBP1 code.", true);
    }}
  }});

  render();
}})();
</script>
</body>
</html>
"""


def render_destinations_110_demo(destinations: list[dict[str, Any]], css_text: str) -> str:
    total = len(destinations)
    aligned = sum(1 for d in destinations if d["alignedHeadlineUsd"] is not None)
    payload_json = safe_json_for_script(destinations)

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>110 Destinations Summer 2027 — {aligned}/{total} Same-Date Aligned</title>
<style>
{css_text}
</style>
</head>
<body class="five-cities-page">
<a href="#main-content" class="skip-link">Skip to main content</a>
<main id="main-content" tabindex="-1" class="fc-wrap">
  <header class="fc-hero">
    <div class="fc-kicker">Summer 2027 · Truth-Labeled Explorer</div>
    <h1>{total} Destinations, Honest Same-Date Totals</h1>
    <p class="fc-lede">Headline totals appear strictly where a checked flight and a checked hotel align on the exact same sampled departure date ({aligned}/{total}: cheapest Medellín $1,107 Aug 10 5n, median best-date $1,604). The other {total - aligned} destinations name their gap instead of inventing a sum.</p>
    <hr class="motif" aria-hidden="true">
  </header>

  <section class="fc-truth-note" aria-label="Truth methodology">
    <strong>Truth discipline:</strong> Sampled across 6 summer 2027 departures (Jun 1, Jun 15, Jun 29, Jul 13, Jul 27, Aug 10). Only same-date flight + hotel pairs receive a headline total. Unaligned destinations list individual components and explicit gap reasons (excluded — not in total). Indicative snapshot only; fares move and checkout terms are not verified.
  </section>

  <section class="fc-controls" aria-label="Filters and stay length">
    <div class="fc-search-row">
      <input id="js-search" class="fc-search" type="search" placeholder="Search city, country, or region..." aria-label="Search destinations">
    </div>
    <div class="fc-chips" id="js-region-chips" role="group" aria-label="Region filters">
      <button type="button" class="fc-chip" data-region="ALL" aria-pressed="true">All regions</button>
      <button type="button" class="fc-chip" data-region="Europe" aria-pressed="false">Europe</button>
      <button type="button" class="fc-chip" data-region="Asia" aria-pressed="false">Asia</button>
      <button type="button" class="fc-chip" data-region="Americas" aria-pressed="false">Americas</button>
      <button type="button" class="fc-chip" data-region="Middle East &amp; Africa" aria-pressed="false">Middle East &amp; Africa</button>
      <button type="button" class="fc-chip" data-region="Oceania" aria-pressed="false">Oceania</button>
      <button type="button" class="fc-chip" id="js-aligned-only" aria-pressed="false">Aligned only ({aligned})</button>
    </div>
    <div class="fc-nights-bar">
      <div class="fc-nights-group" role="group" aria-label="Stay length toggle">
        <span><strong>Stay length:</strong></span>
        <button type="button" class="js-night-btn" data-nights="5" aria-pressed="true">5 nights (sampled)</button>
        <button type="button" class="js-night-btn" data-nights="7" aria-pressed="false">7 nights</button>
        <button type="button" class="js-night-btn" data-nights="10" aria-pressed="false">10 nights</button>
        <button type="button" class="js-night-btn" data-nights="14" aria-pressed="false">14 nights</button>
      </div>
      <div class="fc-meta-count" id="js-live-count" aria-live="polite" aria-atomic="true">{total} shown · {aligned} aligned</div>
    </div>
    <div class="fc-dates-strip" aria-label="Sampled departure dates">
      <span>Sampled dates:</span>
      <span class="fc-date-pill">Jun 1, 2027</span>
      <span class="fc-date-pill">Jun 15, 2027</span>
      <span class="fc-date-pill">Jun 29, 2027</span>
      <span class="fc-date-pill">Jul 13, 2027</span>
      <span class="fc-date-pill">Jul 27, 2027</span>
      <span class="fc-date-pill">Aug 10, 2027</span>
    </div>
    <div class="fc-extrap-banner" id="js-extrap-banner" hidden>
      <strong>Hotel-nightly extrapolation:</strong> Computed via exact formula <code>2 * sampled_flight_pp + nights * cached_hotel_nightly</code> from the 5-night sampled baseline. Stays longer than 5 nights are labeled hotel-nightly extrapolation — never mixed into direct 5-night quotes.
    </div>
  </section>

  <section class="fc-grid" id="js-grid" aria-label="Destinations list"></section>
</main>

<div class="fc-sheet-backdrop" id="js-sheet" hidden>
  <div class="fc-sheet" role="dialog" aria-modal="true" aria-labelledby="js-sheet-title">
    <div class="fc-sheet-bar">
      <button type="button" class="fc-sheet-close" id="js-sheet-close" aria-label="Close city detail">Close</button>
    </div>
    <div class="fc-sheet-head">
      <div class="fc-kicker" id="js-sheet-region"></div>
      <h2 id="js-sheet-title"></h2>
      <p class="fc-lede" id="js-sheet-sensory"></p>
      <hr class="motif" aria-hidden="true">
    </div>
    <div id="js-sheet-body"></div>
  </div>
</div>

<aside class="fc-sticky" aria-label="Grid truth summary">
  <div class="fc-sticky-inner">
    <span id="js-sticky-summary" aria-live="polite" aria-atomic="true">{aligned}/{total} same-date aligned headline totals · {total - aligned} named gaps excluded</span>
    <span>Baseline: 5n summer 2027</span>
  </div>
</aside>

<script>
(function(){{
  const DESTINATIONS = {payload_json};
  var state = {{ query: "", region: "ALL", alignedOnly: false, nights: 5 }};
  var lastSheetTrigger = null;

  function esc(s){{
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }}
  function fmtUsd(n){{
    return "$" + Math.round(n).toLocaleString("en-US");
  }}
  function calcDisplayPrice(d){{
    if(d.alignedHeadlineUsd === null) return null;
    if(state.nights === 5) return d.alignedHeadlineUsd;
    if(d.sampledFlightPp === null || d.cachedHotelNightly === null) return null;
    return Math.round(2 * d.sampledFlightPp + state.nights * d.cachedHotelNightly);
  }}

  function closeSheet(){{
    var sheet = document.getElementById("js-sheet");
    if(!sheet || sheet.hidden) return;
    sheet.hidden = true;
    if(lastSheetTrigger && lastSheetTrigger.isConnected){{ lastSheetTrigger.focus(); }}
  }}

  function openSheet(d, triggerEl){{
    lastSheetTrigger = triggerEl || document.activeElement;
    var price = calcDisplayPrice(d);
    document.getElementById("js-sheet-region").textContent = d.region + " · " + d.country;
    document.getElementById("js-sheet-title").textContent = d.city;
    document.getElementById("js-sheet-sensory").textContent = d.sensoryLine;
    var body = "";
    if(price !== null){{
      body += "<p><strong>" + (state.nights === 5 ? "Same-date aligned 5n headline total: " : "Hotel-nightly extrapolation (" + state.nights + "n): ") + esc(fmtUsd(price)) + "</strong> · Departure " + esc(d.alignedDate) + " (" + esc(d.truthLabel) + ")</p>";
    }} else {{
      body += "<p style='color:var(--warn)'><strong>Named Gap (excluded — not in total):</strong> " + esc(d.gapReason || "Flight and hotel dates do not align on the same sampled departure.") + "</p>";
    }}
    body += "<table class='fc-ledger'><thead><tr><th>Component</th><th>Date / Source</th><th class='num'>Amount</th></tr></thead><tbody>";
    body += "<tr><td>Flight (2 × sampled per-person)</td><td>" + esc(d.flightDate || "Unchecked") + " · " + esc(d.flightSource) + "</td><td class='num'>" + (d.flightUsd !== null ? esc(fmtUsd(d.flightUsd)) : "Gap") + "</td></tr>";
    body += "<tr><td>Hotel (" + state.nights + "n" + (state.nights > 5 ? " hotel-nightly extrapolation" : " sampled") + ")</td><td>" + esc(d.hotelDate || "Unchecked") + " · " + esc(d.hotelSource) + "</td><td class='num'>" + (d.cachedHotelNightly !== null ? esc(fmtUsd(state.nights * d.cachedHotelNightly)) : "Gap") + "</td></tr>";
    body += "</tbody></table>";
    body += "<p style='margin-top:12px;font-size:13px;color:var(--mut)'><strong>Best season:</strong> " + esc(d.bestSeason) + "<br><strong>Checked:</strong> " + esc(d.checkedAt) + "<br><strong>Nearby corridors:</strong> " + esc((d.nearbyCorridors || []).join(", ") || "Standalone gateway") + "</p>";
    document.getElementById("js-sheet-body").innerHTML = body;
    document.getElementById("js-sheet").hidden = false;
    document.getElementById("js-sheet-close").focus();
  }}

  function render(){{
    var q = state.query.trim().toLowerCase();
    var filtered = DESTINATIONS.filter(function(d){{
      if(state.region !== "ALL" && d.region !== state.region) return false;
      if(state.alignedOnly && d.alignedHeadlineUsd === null) return false;
      if(q && !(d.city + " " + d.country + " " + d.region + " " + d.sensoryLine).toLowerCase().includes(q)) return false;
      return true;
    }});
    var alignedVis = filtered.filter(function(d){{ return d.alignedHeadlineUsd !== null; }}).length;
    document.getElementById("js-live-count").textContent = filtered.length + " shown · " + alignedVis + " aligned";
    document.getElementById("js-extrap-banner").hidden = state.nights === 5;
    document.getElementById("js-sticky-summary").textContent =
      alignedVis + "/" + filtered.length + " shown have same-date aligned totals · " +
      (filtered.length - alignedVis) + " named gaps excluded";

    var grid = document.getElementById("js-grid");
    if(filtered.length === 0){{
      grid.style.display = "block";
      grid.innerHTML = "<div class='fc-empty-state' role='status'><h3>No destinations match these filters</h3><p>Reset your search or region filters to view all " + DESTINATIONS.length + " destinations.</p><button type='button' class='fc-btn-primary' id='js-reset-filters'>Reset all filters</button></div>";
      var resetBtn = document.getElementById("js-reset-filters");
      if(resetBtn){{
        resetBtn.addEventListener("click", function(){{
          state.query = ""; state.region = "ALL"; state.alignedOnly = false;
          document.getElementById("js-search").value = "";
          document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(b){{ b.setAttribute("aria-pressed", String(b.getAttribute("data-region") === "ALL")); }});
          document.getElementById("js-aligned-only").setAttribute("aria-pressed", "false");
          render();
          document.getElementById("js-search").focus();
        }});
      }}
      return;
    }}
    grid.style.display = "";
    grid.innerHTML = filtered.map(function(d){{
      var price = calcDisplayPrice(d);
      var priceHtml = price !== null
        ? "<div class='fc-price-big'>" + esc(fmtUsd(price)) + "</div><div class='fc-price-sub'>" + esc(d.alignedDate) + (state.nights > 5 ? " · extrap." : " · 5n") + "</div>"
        : "<div class='fc-price-gap'>Named gap</div><div class='fc-price-sub'>" + esc(d.gapCode || "UNALIGNED") + "</div>";
      var badgeHtml = price !== null
        ? "<span class='fc-badge aligned'>" + (state.nights === 5 ? "Aligned · " + esc(d.truthLabel) : "Hotel-nightly extrapolation (" + state.nights + "n)") + "</span>"
        : "<span class='fc-badge gap'>Excluded · " + esc(d.gapCode || "GAP") + "</span>";
      return "<button type='button' class='fc-card' data-id='" + esc(d.id) + "'>" +
        "<div class='fc-card-top'><div class='fc-card-title'><div class='fc-city-name'>" + esc(d.city) + "</div><div class='fc-city-sub'>" + esc(d.country) + " · " + esc(d.region) + "</div></div>" +
        "<div class='fc-price-col'>" + priceHtml + "</div></div>" +
        "<p class='fc-sensory'>" + esc(d.sensoryLine) + "</p>" +
        "<div class='fc-badges'>" + badgeHtml + "<span class='fc-badge'>" + esc(d.bestSeason) + "</span></div>" +
      "</button>";
    }}).join("");

    grid.querySelectorAll(".fc-card").forEach(function(card){{
      card.addEventListener("click", function(){{
        var id = card.getAttribute("data-id");
        var found = DESTINATIONS.find(function(x){{ return x.id === id; }});
        if(found) openSheet(found, card);
      }});
    }});
  }}

  document.getElementById("js-search").addEventListener("input", function(e){{
    state.query = e.target.value;
    render();
  }});
  document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(btn){{
    btn.addEventListener("click", function(){{
      state.region = btn.getAttribute("data-region");
      document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(b){{ b.setAttribute("aria-pressed", String(b === btn)); }});
      render();
    }});
  }});
  document.getElementById("js-aligned-only").addEventListener("click", function(e){{
    state.alignedOnly = !state.alignedOnly;
    e.currentTarget.setAttribute("aria-pressed", String(state.alignedOnly));
    render();
  }});
  document.querySelectorAll(".js-night-btn").forEach(function(btn){{
    btn.addEventListener("click", function(){{
      state.nights = Number(btn.getAttribute("data-nights"));
      document.querySelectorAll(".js-night-btn").forEach(function(b){{ b.setAttribute("aria-pressed", String(b === btn)); }});
      render();
    }});
  }});
  document.getElementById("js-sheet-close").addEventListener("click", closeSheet);
  document.getElementById("js-sheet").addEventListener("click", function(e){{ if(e.target.id === "js-sheet") closeSheet(); }});
  document.addEventListener("keydown", function(e){{ if(e.key === "Escape") closeSheet(); }});

  render();
}})();
</script>
</body>
</html>
"""


def main() -> int:
    robbie_css_path = TOKENS_DIR / "robbie.css"
    five_cities_css_path = TOKENS_DIR / "five-cities.css"

    if not robbie_css_path.exists():
        print(f"ERROR: Missing {robbie_css_path}", file=sys.stderr)
        return 1
    if not five_cities_css_path.exists():
        print(f"ERROR: Missing {five_cities_css_path}", file=sys.stderr)
        return 1

    robbie_css = robbie_css_path.read_text(encoding="utf-8")
    five_cities_css = five_cities_css_path.read_text(encoding="utf-8")

    DIST_DIR.mkdir(parents=True, exist_ok=True)

    robbie_trip = build_robbie_sample_trip()
    robbie_html = render_robbie_demo(robbie_trip, robbie_css)
    robbie_out = DIST_DIR / "robbie-demo.html"
    robbie_out.write_text(robbie_html, encoding="utf-8")

    destinations = build_110_destinations()
    grid_html = render_destinations_110_demo(destinations, five_cities_css)
    grid_out = DIST_DIR / "destinations-110-demo.html"
    grid_out.write_text(grid_html, encoding="utf-8")

    print(f"Generated {robbie_out} ({len(robbie_html) // 1024} KB)")
    print(
        f"Generated {grid_out} ({len(grid_html) // 1024} KB, "
        f"{sum(1 for d in destinations if d['alignedHeadlineUsd'] is not None)}/{len(destinations)} aligned)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
