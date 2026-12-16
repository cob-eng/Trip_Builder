/**
 * Shared starting city/airport catalog and deterministic resolver for Dream Builder
 * and API routes. Supports 3-letter IATA codes, city names, aliases, and formatted labels.
 * Merges 67 curated major hubs with 3,600+ global flightable airports from Travelpayouts static data.
 */
import { TRAVELPAYOUTS_GLOBAL_AIRPORTS } from './data/travelpayouts-airports.js';

export interface StartingAirportOption {
  readonly iata: string;
  readonly city: string;
  readonly airportName: string;
  readonly region: string;
  readonly aliases?: readonly string[] | undefined;
}

export interface ResolvedStartingAirport {
  readonly iata: string;
  readonly label: string;
  readonly matched?: StartingAirportOption | undefined;
}

export const STARTING_AIRPORT_CATALOG: readonly StartingAirportOption[] = [
  // United States — Popular & Major Hubs
  {
    iata: 'IAD',
    city: 'Washington Dulles',
    airportName: 'Washington Dulles International',
    region: 'US East',
    aliases: ['washington', 'washington dc', 'dc', 'dulles', 'virginia', 'nova', 'dmv'],
  },
  {
    iata: 'DCA',
    city: 'Washington Reagan National',
    airportName: 'Ronald Reagan Washington National',
    region: 'US East',
    aliases: ['reagan', 'national', 'arlington'],
  },
  {
    iata: 'BWI',
    city: 'Baltimore / Washington',
    airportName: 'Baltimore/Washington International',
    region: 'US East',
    aliases: ['baltimore', 'maryland'],
  },
  {
    iata: 'JFK',
    city: 'New York JFK',
    airportName: 'John F. Kennedy International',
    region: 'US East',
    aliases: ['nyc', 'new york', 'new york city', 'manhattan', 'brooklyn', 'queens'],
  },
  {
    iata: 'EWR',
    city: 'Newark / New York',
    airportName: 'Newark Liberty International',
    region: 'US East',
    aliases: ['newark', 'new jersey'],
  },
  {
    iata: 'LGA',
    city: 'New York LaGuardia',
    airportName: 'LaGuardia Airport',
    region: 'US East',
    aliases: ['laguardia'],
  },
  {
    iata: 'ORD',
    city: 'Chicago',
    airportName: "Chicago O'Hare International",
    region: 'US Midwest',
    aliases: ['chicago', 'ohare', "o'hare", 'illinois'],
  },
  {
    iata: 'MDW',
    city: 'Chicago Midway',
    airportName: 'Chicago Midway International',
    region: 'US Midwest',
    aliases: ['midway'],
  },
  {
    iata: 'LAX',
    city: 'Los Angeles',
    airportName: 'Los Angeles International',
    region: 'US West',
    aliases: ['la', 'los angeles', 'socal', 'southern california'],
  },
  {
    iata: 'SFO',
    city: 'San Francisco',
    airportName: 'San Francisco International',
    region: 'US West',
    aliases: ['sf', 'san francisco', 'bay area', 'silicon valley'],
  },
  {
    iata: 'ATL',
    city: 'Atlanta',
    airportName: 'Hartsfield-Jackson Atlanta International',
    region: 'US South',
    aliases: ['atlanta', 'georgia'],
  },
  {
    iata: 'BOS',
    city: 'Boston',
    airportName: 'Boston Logan International',
    region: 'US East',
    aliases: ['boston', 'logan', 'massachusetts'],
  },
  {
    iata: 'SEA',
    city: 'Seattle',
    airportName: 'Seattle-Tacoma International',
    region: 'US West',
    aliases: ['seattle', 'seatac', 'tacoma', 'pnw'],
  },
  {
    iata: 'DFW',
    city: 'Dallas / Fort Worth',
    airportName: 'Dallas Fort Worth International',
    region: 'US South',
    aliases: ['dallas', 'fort worth', 'dfw'],
  },
  {
    iata: 'IAH',
    city: 'Houston',
    airportName: 'George Bush Intercontinental',
    region: 'US South',
    aliases: ['houston', 'texas'],
  },
  {
    iata: 'MIA',
    city: 'Miami',
    airportName: 'Miami International',
    region: 'US South',
    aliases: ['miami', 'south florida'],
  },
  {
    iata: 'FLL',
    city: 'Fort Lauderdale',
    airportName: 'Fort Lauderdale-Hollywood International',
    region: 'US South',
    aliases: ['fort lauderdale', 'ft lauderdale'],
  },
  {
    iata: 'DEN',
    city: 'Denver',
    airportName: 'Denver International',
    region: 'US West',
    aliases: ['denver', 'colorado'],
  },
  {
    iata: 'PHX',
    city: 'Phoenix',
    airportName: 'Phoenix Sky Harbor International',
    region: 'US West',
    aliases: ['phoenix', 'scottsdale', 'arizona'],
  },
  {
    iata: 'MSP',
    city: 'Minneapolis / St. Paul',
    airportName: 'Minneapolis-Saint Paul International',
    region: 'US Midwest',
    aliases: ['minneapolis', 'st paul', 'saint paul', 'twin cities'],
  },
  {
    iata: 'DTW',
    city: 'Detroit',
    airportName: 'Detroit Metropolitan Wayne County',
    region: 'US Midwest',
    aliases: ['detroit', 'michigan'],
  },
  {
    iata: 'PHL',
    city: 'Philadelphia',
    airportName: 'Philadelphia International',
    region: 'US East',
    aliases: ['philadelphia', 'philly'],
  },
  {
    iata: 'CLT',
    city: 'Charlotte',
    airportName: 'Charlotte Douglas International',
    region: 'US East',
    aliases: ['charlotte', 'north carolina'],
  },
  {
    iata: 'AUS',
    city: 'Austin',
    airportName: 'Austin-Bergstrom International',
    region: 'US South',
    aliases: ['austin'],
  },
  {
    iata: 'LAS',
    city: 'Las Vegas',
    airportName: 'Harry Reid International',
    region: 'US West',
    aliases: ['las vegas', 'vegas'],
  },
  {
    iata: 'SAN',
    city: 'San Diego',
    airportName: 'San Diego International',
    region: 'US West',
    aliases: ['san diego'],
  },
  {
    iata: 'MCO',
    city: 'Orlando',
    airportName: 'Orlando International',
    region: 'US South',
    aliases: ['orlando'],
  },
  {
    iata: 'RDU',
    city: 'Raleigh-Durham',
    airportName: 'Raleigh-Durham International',
    region: 'US East',
    aliases: ['raleigh', 'durham', 'research triangle'],
  },
  {
    iata: 'BNA',
    city: 'Nashville',
    airportName: 'Nashville International',
    region: 'US South',
    aliases: ['nashville'],
  },
  {
    iata: 'MSY',
    city: 'New Orleans',
    airportName: 'Louis Armstrong New Orleans International',
    region: 'US South',
    aliases: ['new orleans', 'nola'],
  },
  {
    iata: 'SLC',
    city: 'Salt Lake City',
    airportName: 'Salt Lake City International',
    region: 'US West',
    aliases: ['salt lake', 'salt lake city', 'utah'],
  },
  {
    iata: 'PDX',
    city: 'Portland',
    airportName: 'Portland International',
    region: 'US West',
    aliases: ['portland', 'oregon'],
  },
  {
    iata: 'HNL',
    city: 'Honolulu',
    airportName: 'Daniel K. Inouye International',
    region: 'US Pacific',
    aliases: ['honolulu', 'oahu', 'hawaii'],
  },

  // Canada
  {
    iata: 'YYZ',
    city: 'Toronto',
    airportName: 'Toronto Pearson International',
    region: 'Canada',
    aliases: ['toronto', 'pearson'],
  },
  {
    iata: 'YVR',
    city: 'Vancouver',
    airportName: 'Vancouver International',
    region: 'Canada',
    aliases: ['vancouver'],
  },
  {
    iata: 'YUL',
    city: 'Montreal',
    airportName: 'Montréal-Trudeau International',
    region: 'Canada',
    aliases: ['montreal', 'montréal'],
  },

  // Europe
  {
    iata: 'LHR',
    city: 'London Heathrow',
    airportName: 'London Heathrow Airport',
    region: 'Europe',
    aliases: ['london', 'heathrow', 'uk'],
  },
  {
    iata: 'CDG',
    city: 'Paris',
    airportName: 'Paris Charles de Gaulle',
    region: 'Europe',
    aliases: ['paris', 'charles de gaulle', 'roissy'],
  },
  {
    iata: 'AMS',
    city: 'Amsterdam',
    airportName: 'Amsterdam Airport Schiphol',
    region: 'Europe',
    aliases: ['amsterdam', 'schiphol'],
  },
  {
    iata: 'FRA',
    city: 'Frankfurt',
    airportName: 'Frankfurt Airport',
    region: 'Europe',
    aliases: ['frankfurt'],
  },
  {
    iata: 'MAD',
    city: 'Madrid',
    airportName: 'Adolfo Suárez Madrid-Barajas',
    region: 'Europe',
    aliases: ['madrid', 'barajas'],
  },
  {
    iata: 'BCN',
    city: 'Barcelona',
    airportName: 'Barcelona-El Prat',
    region: 'Europe',
    aliases: ['barcelona', 'el prat'],
  },
  {
    iata: 'LIS',
    city: 'Lisbon',
    airportName: 'Humberto Delgado Airport',
    region: 'Europe',
    aliases: ['lisbon', 'lisboa'],
  },
  {
    iata: 'FCO',
    city: 'Rome',
    airportName: 'Leonardo da Vinci-Fiumicino',
    region: 'Europe',
    aliases: ['rome', 'roma', 'fiumicino'],
  },
  {
    iata: 'ZRH',
    city: 'Zurich',
    airportName: 'Zurich Airport',
    region: 'Europe',
    aliases: ['zurich', 'zürich'],
  },
  {
    iata: 'DUB',
    city: 'Dublin',
    airportName: 'Dublin Airport',
    region: 'Europe',
    aliases: ['dublin', 'ireland'],
  },
  {
    iata: 'MUC',
    city: 'Munich',
    airportName: 'Munich Airport',
    region: 'Europe',
    aliases: ['munich', 'münchen'],
  },
  {
    iata: 'VIE',
    city: 'Vienna',
    airportName: 'Vienna International',
    region: 'Europe',
    aliases: ['vienna', 'wien'],
  },
  {
    iata: 'CPH',
    city: 'Copenhagen',
    airportName: 'Copenhagen Airport',
    region: 'Europe',
    aliases: ['copenhagen', 'kastrup'],
  },
  {
    iata: 'ARN',
    city: 'Stockholm',
    airportName: 'Stockholm Arlanda',
    region: 'Europe',
    aliases: ['stockholm', 'arlanda'],
  },
  {
    iata: 'IST',
    city: 'Istanbul',
    airportName: 'Istanbul Airport',
    region: 'Europe',
    aliases: ['istanbul'],
  },

  // Middle East & Africa
  {
    iata: 'DXB',
    city: 'Dubai',
    airportName: 'Dubai International',
    region: 'Middle East & Africa',
    aliases: ['dubai'],
  },
  {
    iata: 'DOH',
    city: 'Doha',
    airportName: 'Hamad International',
    region: 'Middle East & Africa',
    aliases: ['doha', 'qatar'],
  },
  {
    iata: 'JNB',
    city: 'Johannesburg',
    airportName: 'O. R. Tambo International',
    region: 'Middle East & Africa',
    aliases: ['johannesburg', 'joburg'],
  },
  {
    iata: 'CPT',
    city: 'Cape Town',
    airportName: 'Cape Town International',
    region: 'Middle East & Africa',
    aliases: ['cape town'],
  },

  // Asia & Oceania
  {
    iata: 'SIN',
    city: 'Singapore',
    airportName: 'Singapore Changi',
    region: 'Asia',
    aliases: ['singapore', 'changi'],
  },
  {
    iata: 'HKG',
    city: 'Hong Kong',
    airportName: 'Hong Kong International',
    region: 'Asia',
    aliases: ['hong kong'],
  },
  {
    iata: 'HND',
    city: 'Tokyo Haneda',
    airportName: 'Tokyo Haneda International',
    region: 'Asia',
    aliases: ['tokyo', 'haneda'],
  },
  {
    iata: 'NRT',
    city: 'Tokyo Narita',
    airportName: 'Tokyo Narita International',
    region: 'Asia',
    aliases: ['narita'],
  },
  {
    iata: 'ICN',
    city: 'Seoul Incheon',
    airportName: 'Incheon International',
    region: 'Asia',
    aliases: ['seoul', 'incheon'],
  },
  {
    iata: 'SYD',
    city: 'Sydney',
    airportName: 'Sydney Kingsford Smith',
    region: 'Oceania',
    aliases: ['sydney'],
  },
  {
    iata: 'MEL',
    city: 'Melbourne',
    airportName: 'Melbourne Tullamarine',
    region: 'Oceania',
    aliases: ['melbourne'],
  },
  {
    iata: 'AKL',
    city: 'Auckland',
    airportName: 'Auckland Airport',
    region: 'Oceania',
    aliases: ['auckland'],
  },

  // Latin America
  {
    iata: 'MEX',
    city: 'Mexico City',
    airportName: 'Benito Juárez International',
    region: 'Americas',
    aliases: ['mexico city', 'cdmx'],
  },
  {
    iata: 'GRU',
    city: 'São Paulo',
    airportName: 'São Paulo/Guarulhos International',
    region: 'Americas',
    aliases: ['sao paulo', 'são paulo', 'guarulhos'],
  },
  {
    iata: 'EZE',
    city: 'Buenos Aires',
    airportName: 'Ministro Pistarini International (Ezeiza)',
    region: 'Americas',
    aliases: ['buenos aires', 'ezeiza'],
  },
  {
    iata: 'BOG',
    city: 'Bogotá',
    airportName: 'El Dorado International',
    region: 'Americas',
    aliases: ['bogota', 'bogotá'],
  },
  {
    iata: 'LIM',
    city: 'Lima',
    airportName: 'Jorge Chávez International',
    region: 'Americas',
    aliases: ['lima'],
  },
];

interface IndexedAirport {
  readonly opt: StartingAirportOption;
  readonly curated: boolean;
  readonly international: boolean;
  readonly terms: readonly string[];
}

function normAirportText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function searchTermsFor(opt: StartingAirportOption): string[] {
  const terms = [opt.city, opt.airportName, ...(opt.aliases ?? [])];
  const out: string[] = [];
  for (const t of terms) {
    const n = normAirportText(t);
    if (n) out.push(n);
  }
  return out;
}

const CURATED_BY_IATA = new Map<string, IndexedAirport>();
for (const opt of STARTING_AIRPORT_CATALOG) {
  CURATED_BY_IATA.set(opt.iata, {
    opt,
    curated: true,
    international: /\binternational\b/i.test(opt.airportName),
    terms: searchTermsFor(opt),
  });
}

let cachedIndex: {
  readonly byIata: Map<string, IndexedAirport>;
  readonly allAirports: readonly IndexedAirport[];
  readonly curatedAirports: readonly IndexedAirport[];
  readonly globalOnlyAirports: readonly IndexedAirport[];
} | null = null;

function getAirportIndex() {
  if (cachedIndex) return cachedIndex;
  const byIata = new Map<string, IndexedAirport>(CURATED_BY_IATA);
  for (const [iata, city, airportName, countryCode] of TRAVELPAYOUTS_GLOBAL_AIRPORTS) {
    if (byIata.has(iata)) continue;
    const opt: StartingAirportOption = {
      iata,
      city,
      airportName,
      region: countryCode || 'Global',
    };
    byIata.set(iata, {
      opt,
      curated: false,
      international: /\binternational\b/i.test(airportName),
      terms: searchTermsFor(opt),
    });
  }
  const allAirports = [...byIata.values()];
  const curatedAirports = allAirports.filter((a) => a.curated);
  // Prefer international primary hubs before regional airfields when resolving global cities
  const globalOnlyAirports = allAirports
    .filter((a) => !a.curated)
    .sort((a, b) => Number(b.international) - Number(a.international));
  cachedIndex = { byIata, allAirports, curatedAirports, globalOnlyAirports };
  return cachedIndex;
}

export const GLOBAL_AIRPORT_COUNT: number =
  STARTING_AIRPORT_CATALOG.length +
  TRAVELPAYOUTS_GLOBAL_AIRPORTS.reduce(
    (acc, row) => acc + (CURATED_BY_IATA.has(row[0]) ? 0 : 1),
    0,
  );

const DEFAULT_POPULAR_IATAS = ['IAD', 'JFK', 'ORD', 'LAX', 'SFO', 'ATL'] as const;

/**
 * Searches starting airports across curated hubs and 3,600+ global flightable airports
 * by exact IATA, IATA prefix, city/alias prefix, or substring.
 * Returns popular US/global hubs when query is empty.
 */
export function searchStartingAirports(
  query: string,
  limit = 6
): readonly StartingAirportOption[] {
  const cap = Math.max(1, Math.min(20, limit));
  const trimmed = query.trim();
  if (!trimmed) {
    return DEFAULT_POPULAR_IATAS.map((code) => CURATED_BY_IATA.get(code)?.opt)
      .filter((x): x is StartingAirportOption => x !== undefined)
      .slice(0, cap);
  }

  const { allAirports } = getAirportIndex();
  const upper = trimmed.toUpperCase();
  const qNorm = normAirportText(trimmed);

  const scored: Array<{ opt: StartingAirportOption; rank: number }> = [];
  for (const entry of allAirports) {
    const { opt, curated, international, terms } = entry;
    let rank = 0;

    if (opt.iata === upper) {
      rank = 1000;
    } else if (opt.iata.startsWith(upper) && /^[A-Z]{1,3}$/.test(upper)) {
      rank = 900;
    } else if (qNorm && terms.some((t) => t === qNorm)) {
      rank = 850;
    } else if (qNorm && terms.some((t) => t.startsWith(qNorm))) {
      rank = 750;
    } else if (
      qNorm &&
      (normAirportText(`${opt.city} ${opt.iata}`).includes(qNorm) ||
        terms.some((t) => t.includes(qNorm)))
    ) {
      rank = 600;
    }

    if (rank > 0) {
      scored.push({ opt, rank: rank + (curated ? 50 : 0) + (international ? 15 : 0) });
    }
  }

  scored.sort((a, b) => b.rank - a.rank);
  return scored.slice(0, cap).map((s) => s.opt);
}

/**
 * Deterministically resolves a user-entered city, alias, formatted label ("Chicago (ORD)"),
 * or 3-letter IATA code into a canonical IATA code and clean display label.
 */
export function resolveStartingAirport(
  raw: string | null | undefined
): ResolvedStartingAirport | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const { byIata, allAirports, curatedAirports, globalOnlyAirports } = getAirportIndex();

  // 1. Check for parenthesized 3-letter IATA like "Chicago O'Hare (ORD)" or "Albuquerque (ABQ)"
  const parenMatch = /\(([A-Za-z]{3})\)\s*$/.exec(trimmed);
  if (parenMatch?.[1]) {
    const code = parenMatch[1].toUpperCase();
    const matched = byIata.get(code)?.opt;
    return matched
      ? { iata: code, label: `${matched.city} (${matched.iata})`, matched }
      : { iata: code, label: trimmed };
  }

  // 2. Exact 3-letter IATA code
  if (/^[A-Za-z]{3}$/.test(trimmed)) {
    const code = trimmed.toUpperCase();
    const matched = byIata.get(code)?.opt;
    return matched
      ? { iata: code, label: `${matched.city} (${matched.iata})`, matched }
      : { iata: code, label: code };
  }

  // 3. Normalized city / alias / airportName exact match (curated hubs take precedence)
  const qNorm = normAirportText(trimmed);
  if (!qNorm) return null;

  for (const entry of curatedAirports) {
    if (entry.terms.some((t) => t === qNorm)) {
      return {
        iata: entry.opt.iata,
        label: `${entry.opt.city} (${entry.opt.iata})`,
        matched: entry.opt,
      };
    }
  }

  for (const entry of globalOnlyAirports) {
    if (entry.terms.some((t) => t === qNorm)) {
      return {
        iata: entry.opt.iata,
        label: `${entry.opt.city} (${entry.opt.iata})`,
        matched: entry.opt,
      };
    }
  }

  // 4. Unique starts-with match for queries >= 4 chars (curated unique first, then global unique)
  if (qNorm.length >= 4) {
    const curatedStarts = curatedAirports.filter((entry) =>
      entry.terms.some((t) => t.startsWith(qNorm))
    );
    if (curatedStarts.length === 1) {
      const opt = curatedStarts[0]!.opt;
      return { iata: opt.iata, label: `${opt.city} (${opt.iata})`, matched: opt };
    }
    const globalStarts = allAirports.filter((entry) =>
      entry.terms.some((t) => t.startsWith(qNorm))
    );
    if (globalStarts.length === 1) {
      const opt = globalStarts[0]!.opt;
      return { iata: opt.iata, label: `${opt.city} (${opt.iata})`, matched: opt };
    }
  }

  return null;
}

/**
 * Formats an IATA code or starting-point query into its canonical "City (IATA)" label.
 */
export function formatStartingAirportLabel(
  iataOrRaw: string | null | undefined
): string | null {
  const resolved = resolveStartingAirport(iataOrRaw);
  return resolved ? resolved.label : null;
}
