// Auto-generated from docs/cards/cards.json (53 generic public cards; zero personal balances/accounts).
// Re-generate deterministically whenever docs/cards/cards.json updates.

export const RAW_CARD_CATALOG = {
  "generated": "2026-12-15",
  "privacy": "generic product terms only; no balances/IDs/endings/dates",
  "count": 53,
  "cards": [
    {
      "id": "chase-sapphire-reserve",
      "name": "Chase Sapphire Reserve",
      "issuer": "Chase",
      "annual_fee_usd": 795,
      "earn": "8x Chase Travel; 4x flights/hotels direct; 3x dining; 1x else",
      "credits": [
        {
          "name": "Travel credit",
          "amount_usd": 300,
          "cadence": "anniversary",
          "constraints": "broad travel, automatic",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "The Edit hotel credit",
          "amount_usd": 250,
          "cadence": "calendar x2 (max 500/yr)",
          "constraints": "prepaid Pay Now, 2+ nights, Edit collection, 1/booking, split 2+2 allowed, reversal on cancel, credited portion earns 0",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": true,
            "prepaid_required": true,
            "min_nights": 2,
            "reversal_on_cancel": true
          }
        },
        {
          "name": "Select hotels credit",
          "amount_usd": 250,
          "cadence": "calendar",
          "constraints": "prepaid select brands, stacking w/ Edit unverified",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Dining/StubHub/Apple/DashPass credits",
          "amount_usd": null,
          "cadence": "calendar/semiannual",
          "constraints": "enrollment, category fences — verify current",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass + Sapphire lounges",
      "baggage": "—",
      "transfer_partners": "UR 1:1 United/Hyatt/BA/Air France etc; NOT AA",
      "portal_value": "Points Boost up to 2c; floor 1c",
      "foreign_transaction_fee": "0%",
      "protections": "trip cancel/interrupt, delay, baggage, primary CDW",
      "source": "ROBBIE_EDIT_PULL/deal-payment Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-sapphire-preferred",
      "name": "Chase Sapphire Preferred",
      "issuer": "Chase",
      "annual_fee_usd": 95,
      "earn": "5x Chase Travel; 3x dining/streaming/online grocery; 2x travel",
      "credits": [
        {
          "name": "Chase Travel hotel credit",
          "amount_usd": 100,
          "cadence": "anniversary",
          "constraints": "non-Edit hotel via Chase Travel",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "UR 1:1 same partners",
      "portal_value": "1.25c portal (Points Boost varies)",
      "foreign_transaction_fee": "0%",
      "protections": "trip cancel/interrupt, delay, primary CDW",
      "source": "memory Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-freedom-flex",
      "name": "Chase Freedom Flex",
      "issuer": "Chase",
      "annual_fee_usd": 0,
      "earn": "5x rotating quarterly (activate, cap); 5x Chase Travel; 3x dining/drugstore; 1x",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "UR pooled w/ Sapphire only",
      "portal_value": "1c",
      "foreign_transaction_fee": "3%",
      "protections": "purchase protections",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-freedom-unlimited",
      "name": "Chase Freedom Unlimited",
      "issuer": "Chase",
      "annual_fee_usd": 0,
      "earn": "1.5x all; 5x Chase Travel; 3x dining/drugstore",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "UR pooled w/ Sapphire",
      "portal_value": "1c",
      "foreign_transaction_fee": "3%",
      "protections": "—",
      "source": "memory Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-world-of-hyatt",
      "name": "Chase World of Hyatt",
      "issuer": "Chase",
      "annual_fee_usd": 95,
      "earn": "4x Hyatt; 2x dining/flights/transit/gym",
      "credits": [
        {
          "name": "Free night Cat1-4",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "certificate, expiry ~12mo",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Hyatt points",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-ihg-one-rewards-premier",
      "name": "Chase IHG One Rewards Premier",
      "issuer": "Chase",
      "annual_fee_usd": 99,
      "earn": "10x IHG; 5x travel/dining/gas",
      "credits": [
        {
          "name": "Free night (40k cap)",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "certificate",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 120,
          "cadence": "4yr",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "IHG points",
      "portal_value": "4th night free on points",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "prototype/memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-marriott-bonvoy-boundless",
      "name": "Chase Marriott Bonvoy Boundless",
      "issuer": "Chase",
      "annual_fee_usd": 95,
      "earn": "6x Marriott; 3x gas/grocery/dining (cap)",
      "credits": [
        {
          "name": "Free night 35k",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "certificate",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Marriott 3:1 airlines incl AA (no 5k AA bonus)",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-united-explorer",
      "name": "Chase United Explorer",
      "issuer": "Chase",
      "annual_fee_usd": 150,
      "earn": "2x United/dining/hotels; 1x",
      "credits": [
        {
          "name": "United Hotels credit",
          "amount_usd": 50,
          "cadence": "anniversary x2 stays",
          "constraints": "prepaid United Hotels, first two stays",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 120,
          "cadence": "4yr",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "2 United Club passes/yr",
      "baggage": "1st checked bag free (cardholder+companion, United)",
      "transfer_partners": "United miles",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "trip delay/cancel, baggage",
      "source": "memory Nov2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-united-quest",
      "name": "Chase United Quest",
      "issuer": "Chase",
      "annual_fee_usd": 350,
      "earn": "3x United; 2x travel/dining",
      "credits": [
        {
          "name": "United travel credit",
          "amount_usd": 200,
          "cadence": "anniversary",
          "constraints": "United purchases",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Renowned Hotels credit",
          "amount_usd": 150,
          "cadence": "anniversary",
          "constraints": "prepaid 2+ nights",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": 2,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st+2nd checked bags free",
      "transfer_partners": "United",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "protections",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-united-gateway",
      "name": "Chase United Gateway",
      "issuer": "Chase",
      "annual_fee_usd": 0,
      "earn": "2x United/gas/transit",
      "credits": [],
      "lounge": "—",
      "baggage": "— (bag benefit removed)",
      "transfer_partners": "United (limited)",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-united-club-infinite",
      "name": "Chase United Club Infinite",
      "issuer": "Chase",
      "annual_fee_usd": 695,
      "earn": "4x United; 2x travel/dining",
      "credits": [
        {
          "name": "Renowned Hotels credit",
          "amount_usd": 200,
          "cadence": "anniversary",
          "constraints": "prepaid",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "United Club membership",
      "baggage": "1st+2nd bags free",
      "transfer_partners": "United",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "protections",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-southwest-plus",
      "name": "Chase Southwest Plus",
      "issuer": "Chase",
      "annual_fee_usd": 99,
      "earn": "2x Southwest/transit/internet",
      "credits": [
        {
          "name": "Anniversary points 3000",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st checked bag free (any Southwest card)",
      "transfer_partners": "Southwest points",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-southwest-premier",
      "name": "Chase Southwest Premier",
      "issuer": "Chase",
      "annual_fee_usd": 149,
      "earn": "3x Southwest",
      "credits": [
        {
          "name": "Anniversary points 6000",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free",
      "transfer_partners": "Southwest",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "chase-southwest-priority",
      "name": "Chase Southwest Priority",
      "issuer": "Chase",
      "annual_fee_usd": 229,
      "earn": "4x Southwest",
      "credits": [
        {
          "name": "Anniversary points 7500",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Seat upgrades 4/yr",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free",
      "transfer_partners": "Southwest",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "capital-one-venture-x",
      "name": "Capital One Venture X",
      "issuer": "Capital One",
      "annual_fee_usd": 395,
      "earn": "10x hotels/cars portal; 5x flights portal; 2x all",
      "credits": [
        {
          "name": "Capital One Travel credit",
          "amount_usd": 300,
          "cadence": "anniversary",
          "constraints": "portal only, fungible—no double count",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Anniversary miles 10000",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass + Capital One lounges (guest rules changing)",
      "baggage": "—",
      "transfer_partners": "1:1 many (Air France, BA, etc); NOT AA/United",
      "portal_value": "Eraser 1c; portal 1c",
      "foreign_transaction_fee": "0%",
      "protections": "trip delay/cancel, CDW",
      "source": "memory/deal-payment",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "capital-one-venture",
      "name": "Capital One Venture",
      "issuer": "Capital One",
      "annual_fee_usd": 95,
      "earn": "5x portal hotels/cars; 2x all",
      "credits": [
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 120,
          "cadence": "4yr",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "1:1 partners",
      "portal_value": "Eraser 1c",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "capital-one-quicksilver",
      "name": "Capital One Quicksilver",
      "issuer": "Capital One",
      "annual_fee_usd": 0,
      "earn": "1.5% cash back",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "cash",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "capital-one-savor",
      "name": "Capital One Savor",
      "issuer": "Capital One",
      "annual_fee_usd": 0,
      "earn": "3% dining/grocery/entertainment/streaming",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "cash (convertible w/ Venture)",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-platinum",
      "name": "Amex Platinum",
      "issuer": "Amex",
      "annual_fee_usd": 895,
      "earn": "5x flights direct/Amex Travel (cap); 5x prepaid hotels portal; 1x",
      "credits": [
        {
          "name": "Hotel credit FHR/THC",
          "amount_usd": 300,
          "cadence": "semiannual calendar (600/yr)",
          "constraints": "prepaid Amex Travel; THC 2+ nights; FHR min reportedly 2027",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": 2,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Airline fee credit",
          "amount_usd": 200,
          "cadence": "calendar",
          "constraints": "incidental, 1 selected airline, enroll",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Uber/digital entertainment/etc",
          "amount_usd": null,
          "cadence": "monthly/calendar",
          "constraints": "enrollment fences",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Centurion + Priority Pass + Delta SkyClub (when flying Delta, visit caps)",
      "baggage": "—",
      "transfer_partners": "MR 1:1 many; NOT AA/United",
      "portal_value": "1c portal flights",
      "foreign_transaction_fee": "0%",
      "protections": "trip delay/cancel (round-trip rule), baggage",
      "source": "deal-payment Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-gold",
      "name": "Amex Gold",
      "issuer": "Amex",
      "annual_fee_usd": 325,
      "earn": "4x dining (cap) + US grocery (cap); 3x flights; 1x",
      "credits": [
        {
          "name": "Dining credit",
          "amount_usd": 10,
          "cadence": "monthly",
          "constraints": "enrolled merchants",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Resy credit",
          "amount_usd": 50,
          "cadence": "semiannual",
          "constraints": "enroll",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Dunkin credit",
          "amount_usd": 7,
          "cadence": "monthly",
          "constraints": "enroll",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "MR 1:1",
      "portal_value": "1c",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-green",
      "name": "Amex Green",
      "issuer": "Amex",
      "annual_fee_usd": 150,
      "earn": "3x travel/transit/dining",
      "credits": [
        {
          "name": "CLEAR credit",
          "amount_usd": 189,
          "cadence": "calendar",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "MR",
      "portal_value": "1c",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory (inferred family)",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-everyday",
      "name": "Amex EveryDay",
      "issuer": "Amex",
      "annual_fee_usd": 0,
      "earn": "2x US grocery (cap); 1x; MR parking",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "MR",
      "portal_value": "—",
      "foreign_transaction_fee": "2.7%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-delta-gold",
      "name": "Amex Delta Gold",
      "issuer": "Amex",
      "annual_fee_usd": 150,
      "earn": "2x Delta/dining/grocery",
      "credits": [
        {
          "name": "Delta flight credit",
          "amount_usd": 200,
          "cadence": "calendar after 10k spend",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free Delta",
      "transfer_partners": "SkyMiles",
      "portal_value": "TakeOff 15% award discount",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory Nov2026",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-delta-platinum",
      "name": "Amex Delta Platinum",
      "issuer": "Amex",
      "annual_fee_usd": 350,
      "earn": "3x Delta/hotels; 2x dining/grocery",
      "credits": [
        {
          "name": "Companion certificate",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "main cabin, restrictions",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Resy/rideshare credits",
          "amount_usd": null,
          "cadence": "monthly",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free",
      "transfer_partners": "SkyMiles",
      "portal_value": "TakeOff 15%",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-delta-reserve",
      "name": "Amex Delta Reserve",
      "issuer": "Amex",
      "annual_fee_usd": 650,
      "earn": "3x Delta; 1x",
      "credits": [
        {
          "name": "Companion certificate FC",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Resy/rideshare credits",
          "amount_usd": null,
          "cadence": "monthly",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "SkyClub (visit caps) + Centurion when flying Delta",
      "baggage": "1st bag free",
      "transfer_partners": "SkyMiles",
      "portal_value": "TakeOff 15%",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-hilton-honors",
      "name": "Amex Hilton Honors",
      "issuer": "Amex",
      "annual_fee_usd": 0,
      "earn": "7x Hilton; 5x dining/grocery/gas",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Hilton ~0.5c",
      "portal_value": "5th night free points",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-hilton-surpass",
      "name": "Amex Hilton Surpass",
      "issuer": "Amex",
      "annual_fee_usd": 150,
      "earn": "12x Hilton; 6x dining/grocery/gas",
      "credits": [
        {
          "name": "Hilton credit",
          "amount_usd": 50,
          "cadence": "quarterly calendar (200/yr)",
          "constraints": "Hilton purchases",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass 10 visits",
      "baggage": "—",
      "transfer_partners": "Hilton",
      "portal_value": "free night after 15k spend",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-hilton-aspire",
      "name": "Amex Hilton Aspire",
      "issuer": "Amex",
      "annual_fee_usd": 550,
      "earn": "14x Hilton; 7x flights/car/dining",
      "credits": [
        {
          "name": "Resort credit",
          "amount_usd": 200,
          "cadence": "semiannual (400/yr)",
          "constraints": "participating resorts",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Airline credit",
          "amount_usd": 50,
          "cadence": "quarterly (200/yr)",
          "constraints": "airline purchases",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Free night",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "certificate",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass",
      "baggage": "—",
      "transfer_partners": "Hilton Diamond status",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory Nov2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-marriott-bevy",
      "name": "Amex Marriott Bevy",
      "issuer": "Amex",
      "annual_fee_usd": 250,
      "earn": "6x Marriott; 4x dining/grocery (cap)",
      "credits": [
        {
          "name": "Free night 50k after 15k spend",
          "amount_usd": null,
          "cadence": "spend-triggered",
          "constraints": "certificate",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Marriott",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "amex-marriott-brilliant",
      "name": "Amex Marriott Brilliant",
      "issuer": "Amex",
      "annual_fee_usd": 650,
      "earn": "6x Marriott; 3x dining/flights",
      "credits": [
        {
          "name": "Dining credit",
          "amount_usd": 25,
          "cadence": "monthly (300/yr)",
          "constraints": "restaurants worldwide",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Free night 85k",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "certificate",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass",
      "baggage": "—",
      "transfer_partners": "Marriott Platinum status",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-aadvantage-platinum-select",
      "name": "Citi AAdvantage Platinum Select",
      "issuer": "Citi",
      "annual_fee_usd": 99,
      "earn": "2x AA/dining/gas; 1x",
      "credits": [
        {
          "name": "Walmart+ membership",
          "amount_usd": 98,
          "cadence": "annual (from Jan2027 per memory)",
          "constraints": "enroll",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Inflight credits",
          "amount_usd": 100,
          "cadence": "calendar (from 2027)",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 120,
          "cadence": "4yr (from 2027)",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free AA domestic",
      "transfer_partners": "AA miles",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "MEMORY (AF rising to 150 at renewal)",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-aadvantage-globe",
      "name": "Citi AAdvantage Globe",
      "issuer": "Citi",
      "annual_fee_usd": 350,
      "earn": "3x AA; 2x dining etc (verify)",
      "credits": [
        {
          "name": "Flight/AA credits",
          "amount_usd": null,
          "cadence": "calendar",
          "constraints": "verify — new product",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Admirals Club passes (verify)",
      "baggage": "1st bag free",
      "transfer_partners": "AA",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-aadvantage-executive",
      "name": "Citi AAdvantage Executive",
      "issuer": "Citi",
      "annual_fee_usd": 695,
      "earn": "4x AA; 1x (verify tiers)",
      "credits": [
        {
          "name": "Avis/Grubhub/Lyft credits",
          "amount_usd": null,
          "cadence": "calendar",
          "constraints": "enrollment fences",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Admirals Club membership",
      "baggage": "1st bag free",
      "transfer_partners": "AA Loyalty Points earn",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "protections",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-aadvantage-mileup",
      "name": "Citi AAdvantage MileUp",
      "issuer": "Citi",
      "annual_fee_usd": 0,
      "earn": "2x AA/grocery",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "AA",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-strata-elite",
      "name": "Citi Strata Elite",
      "issuer": "Citi",
      "annual_fee_usd": 595,
      "earn": "12x hotels/attractions Citi Travel; 6x air portal; 3x dining etc",
      "credits": [
        {
          "name": "Hotel credit",
          "amount_usd": 300,
          "cadence": "calendar",
          "constraints": "prepaid 2+ nights Citi Travel",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": true,
            "min_nights": 2,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Splurge credit",
          "amount_usd": 200,
          "cadence": "calendar",
          "constraints": "enrolled merchants",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Blacklane credit",
          "amount_usd": 100,
          "cadence": "semiannual",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass + Admirals passes",
      "baggage": "—",
      "transfer_partners": "ThankYou 1:1 AA + others",
      "portal_value": "1c portal",
      "foreign_transaction_fee": "0%",
      "protections": "protections",
      "source": "cards-banks-money Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-strata-premier",
      "name": "Citi Strata Premier",
      "issuer": "Citi",
      "annual_fee_usd": 95,
      "earn": "10x hotels/car/attractions portal; 3x air/hotel/dining/grocery/gas/EV",
      "credits": [
        {
          "name": "Hotel benefit",
          "amount_usd": 100,
          "cadence": "calendar",
          "constraints": "single hotel stay $500+ via Citi Travel",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "ThankYou 1:1 AA etc",
      "portal_value": "1c",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory Dec2026",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-strata-(base)",
      "name": "Citi Strata (base)",
      "issuer": "Citi",
      "annual_fee_usd": 0,
      "earn": "5x portal hotels; 3x grocery/gas/transit etc",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "ThankYou 1:0.7 AA",
      "portal_value": "1c",
      "foreign_transaction_fee": "3%",
      "protections": "—",
      "source": "memory transfer ratios",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-double-cash",
      "name": "Citi Double Cash",
      "issuer": "Citi",
      "annual_fee_usd": 0,
      "earn": "2% (1+1)",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "ThankYou 1:0.7 AA w/ premium card",
      "portal_value": "1c",
      "foreign_transaction_fee": "3%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "citi-custom-cash",
      "name": "Citi Custom Cash",
      "issuer": "Citi",
      "annual_fee_usd": 0,
      "earn": "5% top category (cap/mo); 1%",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "ThankYou 1:0.7 AA",
      "portal_value": "1c",
      "foreign_transaction_fee": "3%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "barclays-aadvantage-aviator-red",
      "name": "Barclays AAdvantage Aviator Red",
      "issuer": "Barclays",
      "annual_fee_usd": 99,
      "earn": "2x AA; 1x — CLOSED to new apps Sep2025 per memory",
      "credits": [
        {
          "name": "Companion cert after spend",
          "amount_usd": null,
          "cadence": "spend",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free",
      "transfer_partners": "AA",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory (dead)",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "barclays-jetblue-plus",
      "name": "Barclays JetBlue Plus",
      "issuer": "Barclays",
      "annual_fee_usd": 99,
      "earn": "6x JetBlue; 2x dining/grocery",
      "credits": [
        {
          "name": "Anniversary points 5000",
          "amount_usd": null,
          "cadence": "anniversary",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free JetBlue",
      "transfer_partners": "TrueBlue",
      "portal_value": "10% points back",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "barclays-luxury-card-black",
      "name": "Barclays Luxury Card Black",
      "issuer": "Barclays",
      "annual_fee_usd": 495,
      "earn": "2x air; 1.5x else (verify)",
      "credits": [
        {
          "name": "Airline credit",
          "amount_usd": 100,
          "cadence": "calendar",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass",
      "baggage": "—",
      "transfer_partners": "points 1c air",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory mention only",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "bofa-premium-rewards",
      "name": "BofA Premium Rewards",
      "issuer": "Bank of America",
      "annual_fee_usd": 95,
      "earn": "2x travel/dining; 1.5x else (Preferred Rewards boosts)",
      "credits": [
        {
          "name": "Airline incidental credit",
          "amount_usd": 100,
          "cadence": "calendar",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 100,
          "cadence": "4yr",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "cash/points 1c",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "bofa-atmos-ascent-(alaska)",
      "name": "BofA Atmos Ascent (Alaska)",
      "issuer": "Bank of America",
      "annual_fee_usd": 95,
      "earn": "3x Alaska/Hawaiian; 2x gas/transit/streaming",
      "credits": [
        {
          "name": "Companion fare $99+tax after 6k spend",
          "amount_usd": null,
          "cadence": "anniversary/spend",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "1st bag free Alaska",
      "transfer_partners": "Atmos points",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "bilt-blue",
      "name": "Bilt Blue",
      "issuer": "Bilt/Wells Fargo→transition",
      "annual_fee_usd": 0,
      "earn": "1x rent (caps/rules changing 2026); 2x travel etc verify",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "1:1 Hyatt (→4:3 Jan2027 per memory), AA? verify, United etc",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "bilt-palladium",
      "name": "Bilt Palladium",
      "issuer": "Bilt",
      "annual_fee_usd": 495,
      "earn": "verify — new tier mentioned once",
      "credits": [],
      "lounge": "Priority Pass (verify)",
      "baggage": "—",
      "transfer_partners": "Bilt points",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory mention",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "wells-fargo-autograph",
      "name": "Wells Fargo Autograph",
      "issuer": "Wells Fargo",
      "annual_fee_usd": 0,
      "earn": "3x travel/transit/dining/gas/streaming/phone",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "points 1c; transfers limited",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "prototype",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "wells-fargo-active-cash",
      "name": "Wells Fargo Active Cash",
      "issuer": "Wells Fargo",
      "annual_fee_usd": 0,
      "earn": "2% all",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "cash",
      "portal_value": "—",
      "foreign_transaction_fee": "3%",
      "protections": "—",
      "source": "goals grep",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "us-bank-altitude-reserve",
      "name": "US Bank Altitude Reserve",
      "issuer": "US Bank",
      "annual_fee_usd": 400,
      "earn": "5x portal hotels/car; 3x travel/mobile wallet",
      "credits": [
        {
          "name": "Travel/dining credit",
          "amount_usd": 325,
          "cadence": "anniversary",
          "constraints": "broad",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "Priority Pass 8 visits",
      "baggage": "—",
      "transfer_partners": "points 1.5c portal",
      "portal_value": "1.5c",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory mention",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "wyndham-earner",
      "name": "Wyndham Earner",
      "issuer": "Barclays",
      "annual_fee_usd": 0,
      "earn": "5x Wyndham/gas; 2x dining/grocery",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Wyndham→Caesars etc",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "prototype",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "apple-card",
      "name": "Apple Card",
      "issuer": "Goldman/Apple",
      "annual_fee_usd": 0,
      "earn": "3% Apple/partners Apple Pay; 2% Apple Pay; 1% physical",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "Daily Cash",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "robinhood-gold-card",
      "name": "Robinhood Gold Card",
      "issuer": "Robinhood",
      "annual_fee_usd": 0,
      "earn": "3% all (Gold membership required, separate fee); 5% Robinhood travel portal",
      "credits": [],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "cash to brokerage",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "memory",
      "as_of": "2026-12-15",
      "verified_in_docs": true,
      "unverified": false,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    },
    {
      "id": "nfcu-flagship-premier",
      "name": "NFCU Flagship Premier",
      "issuer": "Navy Federal",
      "annual_fee_usd": 49,
      "earn": "3x travel; 2x else",
      "credits": [
        {
          "name": "Amazon Prime credit",
          "amount_usd": 139,
          "cadence": "calendar",
          "constraints": "verify",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        },
        {
          "name": "Global Entry/PreCheck",
          "amount_usd": 100,
          "cadence": "4yr",
          "constraints": "",
          "solver": {
            "type": "statement_credit",
            "one_per_booking": true,
            "split_allowed": false,
            "prepaid_required": false,
            "min_nights": null,
            "reversal_on_cancel": false
          }
        }
      ],
      "lounge": "—",
      "baggage": "—",
      "transfer_partners": "points 1c",
      "portal_value": "—",
      "foreign_transaction_fee": "0%",
      "protections": "—",
      "source": "cards-banks-money",
      "as_of": "2026-12-15",
      "verified_in_docs": false,
      "unverified": true,
      "user_inputs_required": [
        "held?",
        "credit balance remaining",
        "anniversary date",
        "points balance",
        "enrollment status"
      ]
    }
  ]
} as const;
