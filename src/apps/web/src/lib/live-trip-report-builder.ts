import {
  getSharedPool,
  readFreshBookableFlights,
  readFreshModeledFlights,
  readFreshModeledFlightsInWindow,
  type FlightCacheLookupKey,
  type UpsertFlightArcInput,
} from '@tripbuilder/db';
import {
  addDaysIso,
  type HeldCardEvaluationSummary,
} from '@tripbuilder/solver';
import {
  formatAirlineLabel,
  resolveStartingAirport,
  type DestinationCityDetail,
  type DestinationGridCard,
  type DestinationSpritePhoto,
  type DreamElicitationAnswers,
  type ExcursionCardModel,
  type ExtensionIdea,
  type HotelOption,
  type NamedGap,
  type PaymentRoutingRule,
  type PresetTier,
  type RobbieTripModel,
  type ShapeAlternative,
  type StopOption,
  type TransportHop,
} from '@tripbuilder/ui';
import {
  isRefreshPausedFromEnv,
  LiteApiHotelsAdapter,
  type ParsedDreamIntent,
} from '@tripbuilder/workers';
import { getSharedFlightProviders } from './shared-flight-providers';
import { getCityIata } from './city-iata';
import explore110DetailsRaw from './explore110-details.json';
import officialCorridorHopsRaw from './official-corridor-hops.json';
import {
  getCachedCityPhoto,
  getCachedHotelPhoto,
} from './photo-manifest';
import {
  SAMPLE_LISBON_ATHENS_TRIP,
  SUMMER_2027_110_DESTINATIONS,
} from './sample-data';

const EXPLORE_DETAILS = explore110DetailsRaw as unknown as Record<
  string,
  DestinationCityDetail
>;
const DEST_BY_ID = new Map<string, DestinationGridCard>(
  SUMMER_2027_110_DESTINATIONS.map((d) => [d.id, d]),
);
const SAMPLE_STOP_BY_ID = new Map(
  SAMPLE_LISBON_ATHENS_TRIP.stops.map((s) => [s.id, s]),
);

interface OfficialCorridorHop {
  readonly fromCityId: string;
  readonly toCityId: string;
  readonly mode: 'rail' | 'ferry';
  readonly durationLabel: string;
  readonly fareUsdForTwo: number;
  readonly source: string;
  readonly sourceUrl: string;
  readonly checkedAt: string;
  readonly leads: readonly string[];
}

const OFFICIAL_CORRIDOR_HOPS = officialCorridorHopsRaw as readonly OfficialCorridorHop[];

function findBundledCorridorHop(
  fromCityId: string,
  toCityId: string,
): OfficialCorridorHop | undefined {
  return OFFICIAL_CORRIDOR_HOPS.find(
    (h) =>
      (h.fromCityId === fromCityId && h.toCityId === toCityId) ||
      (h.toCityId === fromCityId && h.fromCityId === toCityId),
  );
}

const DB_READ_TIMEOUT_MS = 3_000;
const LIVE_API_TIMEOUT_MS = 4_000;
const LIVE_FRESHNESS_WINDOW_MS = 2 * 60 * 60 * 1000;

const COUNTRY_TO_ISO2: Readonly<Record<string, string>> = {
  argentina: 'AR', australia: 'AU', austria: 'AT', belgium: 'BE', brazil: 'BR',
  cambodia: 'KH', canada: 'CA', chile: 'CL', china: 'CN', colombia: 'CO',
  'costa rica': 'CR', croatia: 'HR', czechia: 'CZ', denmark: 'DK', egypt: 'EG',
  fiji: 'FJ', finland: 'FI', france: 'FR', 'french polynesia': 'PF', germany: 'DE',
  greece: 'GR', hungary: 'HU', iceland: 'IS', india: 'IN', indonesia: 'ID',
  ireland: 'IE', israel: 'IL', italy: 'IT', japan: 'JP', jordan: 'JO',
  kenya: 'KE', malaysia: 'MY', maldives: 'MV', malta: 'MT', mauritius: 'MU',
  mexico: 'MX', morocco: 'MA', nepal: 'NP', netherlands: 'NL', 'new zealand': 'NZ',
  norway: 'NO', oman: 'OM', panama: 'PA', peru: 'PE', philippines: 'PH',
  poland: 'PL', portugal: 'PT', qatar: 'QA', seychelles: 'SC', singapore: 'SG',
  'south africa': 'ZA', 'south korea': 'KR', spain: 'ES', 'sri lanka': 'LK',
  sweden: 'SE', switzerland: 'CH', taiwan: 'TW', tanzania: 'TZ', thailand: 'TH',
  'türkiye': 'TR', turkey: 'TR', uae: 'AE', 'united kingdom': 'GB',
  'united states': 'US', vietnam: 'VN',
};

function resolveCountryIso2(country: string | undefined): string {
  const key = (country ?? '').trim().toLowerCase();
  return COUNTRY_TO_ISO2[key] ?? 'US';
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export interface DataFreshnessSummary {
  readonly source: 'database' | 'bundled_cache';
  readonly liveCount: number;
  readonly cachedCount: number;
  readonly gapCount: number;
  readonly refreshPaused: boolean;
  readonly checkedAt: string;
  readonly note: string;
}

export interface LiveTripReportInput {
  readonly answers: DreamElicitationAnswers;
  readonly parsedIntent: ParsedDreamIntent;
  readonly stops: ReadonlyArray<{
    readonly cityId: string;
    readonly cityName: string;
    readonly nights: number;
    readonly isAnchor: boolean;
  }>;
  readonly paretoOptions: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly stops: ReadonlyArray<{ readonly city: string; readonly nights: number }>;
    readonly modeledTotalUsd: number;
    readonly giveUp: string;
    readonly marginalUsd: number;
  }>;
  readonly topDateRanges: ReadonlyArray<{
    readonly id: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly label: string;
    readonly modeledDeltaUsd: number;
    readonly weekdayNote: string;
  }>;
  readonly extensionCandidates: ReadonlyArray<{
    readonly id: string;
    readonly city: string;
    readonly transitLabel: string;
    readonly giveUp: string;
    readonly modeledMarginalUsd: number | null;
  }>;
  readonly cardRoutingSummary: HeldCardEvaluationSummary;
}

export interface LiveTripReportTimingMs {
  readonly dbCacheReadMs: number;
  readonly flightLookupMs: number;
  readonly liveApiMs: number;
  readonly reportBuildMs: number;
}

export interface LiveTripReportBuildResult {
  readonly tripReport: RobbieTripModel;
  readonly dataFreshness: DataFreshnessSummary;
  readonly timingMs: LiveTripReportTimingMs;
  readonly pendingFlightCacheWrites: {
    readonly bookable: readonly UpsertFlightArcInput[];
    readonly modeled: readonly UpsertFlightArcInput[];
  };
}

function safeUserBookingUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (host === 'api.travelpayouts.com') return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function googleFlightsSearchUrl(args: {
  readonly originLabel: string;
  readonly destLabel: string;
  readonly departDate: string;
  readonly returnDate?: string | null | undefined;
}): string {
  const q = args.returnDate
    ? `Flights from ${args.originLabel} to ${args.destLabel} on ${args.departDate} through ${args.returnDate}`
    : `One-way flights from ${args.originLabel} to ${args.destLabel} on ${args.departDate}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}

interface ResolvedHotelRow {
  readonly name: string;
  readonly nightlyUsd: number;
  readonly stars: number | null;
  readonly rating: number | null;
  readonly area: string;
  readonly refundable: boolean | null;
  readonly cancellation?: string | undefined;
  readonly perks?: readonly string[] | undefined;
  readonly source: string;
  readonly url?: string | undefined;
  readonly checkedAt: string;
  readonly truthLabel: 'live' | 'cached';
  readonly tierHint?: PresetTier | undefined;
  readonly photo?: DestinationSpritePhoto | null | undefined;
  readonly localPhotoPath?: string | undefined;
}

interface ResolvedFlightRow {
  readonly farePpUsd: number;
  readonly airline: string;
  readonly stops: number;
  readonly cabin: string;
  readonly source: string;
  readonly url?: string | undefined;
  readonly checkedAt: string;
  readonly truthLabel: 'live' | 'cached';
  readonly departDate: string;
}

interface ResolvedHopRow {
  readonly fromCityId: string;
  readonly toCityId: string;
  readonly fareUsdForTwo: number;
  readonly mode: 'flight' | 'rail' | 'ferry' | 'surface';
  readonly durationLabel: string;
  readonly source: string;
  readonly url?: string | undefined;
  readonly checkedAt: string;
  readonly truthLabel: 'live' | 'cached';
  readonly leads: readonly string[];
}

interface ResolvedExcursionRow {
  readonly id: string;
  readonly name: string;
  readonly priceUsdForTwo: number;
  readonly defaultIncluded: boolean;
  readonly isTrap: boolean;
  readonly duration: string;
  readonly priceNote: string;
  readonly bookingTip: string;
  readonly verdict: string;
  readonly sensory: string;
  readonly source: string;
  readonly sourceUrl: string;
  readonly checkedAt: string;
  readonly truthLabel: 'live' | 'cached';
  readonly spritePhoto?: DestinationSpritePhoto | undefined;
  readonly localPhotoPath?: string | undefined;
  readonly localPhotoAlt?: string | undefined;
  readonly localPhotoCaption?: string | undefined;
  readonly localPhotoAttribution?: string | undefined;
}

interface DbCityBundle {
  readonly hotels: ResolvedHotelRow[];
  readonly flights: ResolvedFlightRow[];
  readonly hops: ResolvedHopRow[];
  readonly excursions: ResolvedExcursionRow[];
}

function formatDateRangeShort(startIso: string, endIso: string): string {
  const s = new Date(`${startIso}T00:00:00Z`);
  const e = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
    return `${startIso} → ${endIso}`;
  }
  const sMonth = s.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const eMonth = e.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const sDay = s.getUTCDate();
  const eDay = e.getUTCDate();
  const year = e.getUTCFullYear();
  return sMonth === eMonth
    ? `${sMonth} ${sDay}–${eDay}, ${year}`
    : `${sMonth} ${sDay} – ${eMonth} ${eDay}, ${year}`;
}

function daysBetweenIso(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 9999;
  return Math.abs(Math.round((ta - tb) / 86_400_000));
}

function formatIsoDay(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'string' && raw.length >= 10) {
    return raw.slice(0, 10);
  }
  return '2026-12-15';
}

function asObj(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

interface StopDateWindow {
  readonly cityId: string;
  readonly checkIn: string;
  readonly checkOut: string;
}

async function queryDbCacheForCities(
  cityIds: readonly string[],
  stopWindows: readonly StopDateWindow[],
  travelers: number,
): Promise<{ ok: boolean; byCity: Map<string, DbCityBundle> }> {
  const byCity = new Map<string, DbCityBundle>();
  if (!process.env['DATABASE_URL']?.trim() || cityIds.length === 0) {
    return { ok: false, byCity };
  }

  const windowByCity = new Map(stopWindows.map((w) => [w.cityId, w]));

  try {
    const pool = getSharedPool({
      max: 3,
      connectionTimeoutMillis: DB_READ_TIMEOUT_MS,
      queryTimeoutMs: DB_READ_TIMEOUT_MS,
      applicationName: 'tripbuilder-solve-cache-read',
    });

    const obsResult = await withTimeout(
      pool.query(
        `SELECT
           city_id,
           destination_city_id,
           component,
           source_label,
           fetched_at,
           depart_date,
           nights,
           travelers,
           value_cents,
           status,
           is_refundable,
           option_name,
           fare_or_room_spec,
           deep_link
         FROM price_observations
         WHERE city_id = ANY($1::text[])
           AND status IN ('live', 'cached')
           AND value_cents IS NOT NULL
         ORDER BY fetched_at DESC`,
        [cityIds],
      ),
      DB_READ_TIMEOUT_MS,
      'DB read timeout',
    );

    const ensureBundle = (cid: string): DbCityBundle => {
      let b = byCity.get(cid);
      if (!b) {
        b = { hotels: [], flights: [], hops: [], excursions: [] };
        byCity.set(cid, b);
      }
      return b;
    };

    const nowMs = Date.now();

    for (const row of obsResult.rows) {
      const cityId = String(row['city_id'] ?? '');
      if (!cityId) continue;
      const bundle = ensureBundle(cityId);
      const component = String(row['component'] ?? '');
      const fetchedAtMs = Date.parse(String(row['fetched_at'] ?? ''));
      const departIso = formatIsoDay(row['depart_date']);
      const targetWindow = windowByCity.get(cityId);
      const exactDateMatch =
        targetWindow !== undefined && departIso === targetWindow.checkIn;
      const rowTravelers = Number(row['travelers'] ?? 2) || 2;
      // Only label 'live' if row was explicitly status='live', observed within 2h, AND matches date+occupancy
      const truthLabel: 'live' | 'cached' =
        row['status'] === 'live' &&
        Number.isFinite(fetchedAtMs) &&
        nowMs - fetchedAtMs <= LIVE_FRESHNESS_WINDOW_MS &&
        exactDateMatch &&
        rowTravelers === travelers
          ? 'live'
          : 'cached';
      const checkedAt = formatIsoDay(row['fetched_at']);
      const source = String(row['source_label'] ?? 'Verified Cache');
      const url = typeof row['deep_link'] === 'string' ? row['deep_link'] : undefined;
      const spec = asObj(row['fare_or_room_spec']);
      const valueCents = Number(row['value_cents'] ?? 0);

      if (component === 'hotel') {
        const nights = Number(row['nights'] ?? 5) || 5;
        const nightlyUsd =
          typeof spec['nightlyUsd'] === 'number' && spec['nightlyUsd'] > 0
            ? spec['nightlyUsd']
            : valueCents / 100 / nights;
        if (nightlyUsd > 0) {
          const tierRaw = spec['tier'];
          const tierHint: PresetTier | undefined =
            tierRaw === 'value' || tierRaw === 'mid' || tierRaw === 'luxury'
              ? tierRaw
              : undefined;
          const perksRaw = Array.isArray(spec['perks'])
            ? spec['perks'].filter((x): x is string => typeof x === 'string')
            : undefined;
          bundle.hotels.push({
            name: String(row['option_name'] ?? 'Cached Property'),
            nightlyUsd,
            stars: typeof spec['stars'] === 'number' ? spec['stars'] : null,
            rating: typeof spec['rating'] === 'number' ? spec['rating'] : null,
            area: typeof spec['area'] === 'string' ? spec['area'] : cityId,
            refundable:
              typeof row['is_refundable'] === 'boolean' ? row['is_refundable'] : null,
            cancellation:
              typeof spec['cancellation'] === 'string'
                ? spec['cancellation']
                : undefined,
            perks: perksRaw,
            source,
            url,
            checkedAt,
            truthLabel,
            tierHint,
          });
        }
      } else if (component === 'flight') {
        const pax = Number(row['travelers'] ?? 2) || 2;
        const farePpUsd =
          typeof spec['farePpUsd'] === 'number' && spec['farePpUsd'] > 0
            ? spec['farePpUsd']
            : Math.round(valueCents / 100 / pax);
        if (farePpUsd > 0) {
          bundle.flights.push({
            farePpUsd,
            airline:
              typeof spec['airline'] === 'string'
                ? spec['airline']
                : String(row['option_name'] ?? 'Airline'),
            stops: typeof spec['stops'] === 'number' ? spec['stops'] : 0,
            cabin: typeof spec['cabin'] === 'string' ? spec['cabin'] : 'Economy',
            source,
            url,
            checkedAt,
            truthLabel,
            departDate: formatIsoDay(row['depart_date']),
          });
        }
      } else if (component === 'hop') {
        const destId = String(row['destination_city_id'] ?? '');
        if (destId && valueCents > 0) {
          const modeRaw = spec['mode'];
          const mode: ResolvedHopRow['mode'] =
            modeRaw === 'rail' || modeRaw === 'ferry' || modeRaw === 'surface'
              ? modeRaw
              : 'flight';
          const leadsList = Array.isArray(spec['leads'])
            ? spec['leads'].filter((x): x is string => typeof x === 'string')
            : [String(row['option_name'] ?? source)];
          bundle.hops.push({
            fromCityId: cityId,
            toCityId: destId,
            fareUsdForTwo: Math.round(valueCents / 100),
            mode,
            durationLabel:
              typeof spec['durationLabel'] === 'string'
                ? spec['durationLabel']
                : 'Direct transfer',
            source,
            url,
            checkedAt,
            truthLabel,
            leads: leadsList,
          });
        }
      } else if (component === 'excursion') {
        const excId =
          typeof spec['excursionId'] === 'string'
            ? spec['excursionId']
            : `${cityId}-${String(row['option_name'] ?? 'exc')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')}`;
        bundle.excursions.push({
          id: excId,
          name: String(row['option_name'] ?? 'Curated Sight'),
          priceUsdForTwo: Math.round(valueCents / 100),
          defaultIncluded: spec['defaultIncluded'] === true,
          isTrap: spec['isTrap'] === true,
          duration:
            typeof spec['duration'] === 'string' ? spec['duration'] : '2–3h',
          priceNote:
            typeof spec['priceNote'] === 'string' ? spec['priceNote'] : '',
          bookingTip:
            typeof spec['bookingTip'] === 'string' ? spec['bookingTip'] : '',
          verdict:
            typeof spec['verdict'] === 'string' ? spec['verdict'] : '',
          sensory:
            typeof spec['sensory'] === 'string' ? spec['sensory'] : '',
          source,
          sourceUrl: url ?? 'https://en.wikivoyage.org/',
          checkedAt,
          truthLabel,
        });
      }
    }

    // Also inspect 003 fresh bookable hotel_stay_cache strictly filtered by matching dates & adults
    const freshHotels = await withTimeout(
      pool.query(
        `SELECT city_slug, check_in_date, check_out_date, adults,
                property_name, tier_band, nightly_cents, is_refundable,
                source, deep_link_url, observed_at, raw_metadata
         FROM hotel_stay_cache
         WHERE city_slug = ANY($1::text[])
           AND adults = $2
           AND money_tier = 'bookable'
           AND expires_at > NOW()
         ORDER BY observed_at DESC`,
        [cityIds, travelers],
      ),
      DB_READ_TIMEOUT_MS,
      'DB tiered read timeout',
    ).catch(() => ({ rows: [] as Record<string, unknown>[] }));

    for (const row of freshHotels.rows) {
      const cityId = String(row['city_slug'] ?? '');
      if (!cityId) continue;
      const targetWin = windowByCity.get(cityId);
      const rowCheckIn = formatIsoDay(row['check_in_date']);
      const rowCheckOut = formatIsoDay(row['check_out_date']);
      // Strictly require matching check-in & check-out dates for tiered bookable hotel rows
      if (
        !targetWin ||
        rowCheckIn !== targetWin.checkIn ||
        rowCheckOut !== targetWin.checkOut
      ) {
        continue;
      }
      const bundle = ensureBundle(cityId);
      const nightlyUsd = Number(row['nightly_cents'] ?? 0) / 100;
      if (nightlyUsd <= 0) continue;
      const tierBand = String(row['tier_band'] ?? 'mid');
      const tierHint: PresetTier =
        tierBand === 'budget'
          ? 'value'
          : tierBand === 'luxury' || tierBand === 'upscale'
            ? 'luxury'
            : 'mid';
      const meta = asObj(row['raw_metadata']);
      const obsMs = Date.parse(String(row['observed_at'] ?? ''));
      const isFreshLive =
        Number.isFinite(obsMs) && nowMs - obsMs <= LIVE_FRESHNESS_WINDOW_MS;
      bundle.hotels.unshift({
        name: String(row['property_name'] ?? 'Cached Hotel Quote'),
        nightlyUsd,
        stars: typeof meta['stars'] === 'number' ? meta['stars'] : null,
        rating: typeof meta['rating'] === 'number' ? meta['rating'] : null,
        area: typeof meta['area'] === 'string' ? meta['area'] : cityId,
        refundable: Boolean(row['is_refundable']),
        source: String(row['source'] ?? 'Hotel Stay Cache'),
        url: typeof row['deep_link_url'] === 'string' ? row['deep_link_url'] : undefined,
        checkedAt: formatIsoDay(row['observed_at']),
        truthLabel: isFreshLive ? 'live' : 'cached',
        tierHint,
      });
    }

    return { ok: obsResult.rows.length > 0 || freshHotels.rows.length > 0, byCity };
  } catch {
    return { ok: false, byCity };
  }
}

function loadBundledHotelsForCity(
  cityId: string,
  targetStartIso: string,
): ResolvedHotelRow[] {
  const detail = EXPLORE_DETAILS[cityId];
  const sampleStop = SAMPLE_STOP_BY_ID.get(cityId);
  const out: ResolvedHotelRow[] = [];

  if (sampleStop) {
    for (const h of sampleStop.hotels) {
      if (h.grossUsd !== null && h.nights > 0) {
        out.push({
          name: h.name,
          nightlyUsd: h.grossUsd / h.nights,
          stars: h.tier === 'luxury' ? 5 : h.tier === 'mid' ? 4 : 3,
          rating: null,
          area: h.neighborhood,
          refundable: true,
          cancellation: h.cancellation,
          perks: h.perks,
          source: h.provenance.source,
          url: h.provenance.url ?? sampleStop.bookingUrl,
          checkedAt: h.provenance.checkedAt,
          truthLabel: h.provenance.truthLabel === 'live' ? 'live' : 'cached',
          tierHint: h.tier,
          localPhotoPath: getCachedHotelPhoto(h.id)?.localPath ?? h.localPhotoPath,
        });
      }
    }
  }

  if (detail && Array.isArray(detail.samples)) {
    const sortedSamples = [...detail.samples].sort(
      (a, b) =>
        daysBetweenIso(a.isoDate, targetStartIso) -
        daysBetweenIso(b.isoDate, targetStartIso),
    );
    const seen = new Map<string, ResolvedHotelRow>();
    for (const sample of sortedSamples) {
      for (const h of sample.hotels ?? []) {
        if (!h || typeof h.nightlyUsd !== 'number' || h.nightlyUsd <= 0) continue;
        const key = h.name.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, {
            name: h.name,
            nightlyUsd: h.nightlyUsd,
            stars: h.stars,
            rating: h.rating,
            area: h.area || detail.hood || detail.city,
            refundable: h.refundable,
            source: h.source || 'Hotel Quote Cache',
            url: h.url ?? undefined,
            checkedAt: '2026-12-15',
            truthLabel: 'cached',
            photo: h.photo,
          });
        }
      }
    }
    out.push(...seen.values());
  }

  return out;
}

function loadBundledFlightsForCity(
  cityId: string,
  targetStartIso: string,
): ResolvedFlightRow[] {
  const detail = EXPLORE_DETAILS[cityId];
  if (!detail || !Array.isArray(detail.samples)) return [];
  const rows: ResolvedFlightRow[] = [];
  for (const s of detail.samples) {
    if (s.flight && typeof s.flight.farePpUsd === 'number' && s.flight.farePpUsd > 0) {
      rows.push({
        farePpUsd: s.flight.farePpUsd,
        airline: s.flight.airline || 'Airline',
        stops: typeof s.flight.stops === 'number' ? s.flight.stops : 0,
        cabin: s.flight.cabin || 'Economy',
        source: s.flight.source || `Official airline — ${s.flight.airline}`,
        url: s.flight.url ?? undefined,
        checkedAt: '2026-12-15',
        truthLabel: 'cached',
        departDate: s.isoDate,
      });
    }
  }
  return rows.sort(
    (a, b) =>
      daysBetweenIso(a.departDate, targetStartIso) -
      daysBetweenIso(b.departDate, targetStartIso),
  );
}

function loadBundledExcursionsForCity(cityId: string): ResolvedExcursionRow[] {
  const detail = EXPLORE_DETAILS[cityId];
  const sampleExcs = SAMPLE_LISBON_ATHENS_TRIP.excursions.filter(
    (e) => e.stopId === cityId && e.truthLabel !== 'estimate' && e.priceUsd !== null,
  );

  const out: ResolvedExcursionRow[] = sampleExcs.map((e) => ({
    id: e.id,
    name: e.title,
    priceUsdForTwo: e.priceUsd ?? 0,
    defaultIncluded: e.defaultEnabled,
    isTrap: false,
    duration: e.durationLabel,
    priceNote: e.perGroupNote,
    bookingTip: e.summary,
    verdict: e.summary,
    sensory: e.localPhotoCaption ?? e.summary,
    source: e.source,
    sourceUrl: e.sourceUrl,
    checkedAt: e.checkedAt,
    truthLabel: e.truthLabel === 'live' ? 'live' : 'cached',
    localPhotoPath: e.localPhotoPath,
    localPhotoAlt: e.localPhotoAlt,
    localPhotoCaption: e.localPhotoCaption,
    localPhotoAttribution: e.localPhotoAttribution,
  }));

  if (detail && Array.isArray(detail.excursions)) {
    const existingNames = new Set(out.map((e) => e.name.toLowerCase()));
    for (const exc of detail.excursions) {
      if (existingNames.has(exc.name.toLowerCase())) continue;
      out.push({
        id: exc.id,
        name: exc.name,
        priceUsdForTwo: typeof exc.priceUsd === 'number' ? exc.priceUsd : 0,
        defaultIncluded: Boolean(exc.defaultIncluded),
        isTrap: Boolean(exc.isTrap),
        duration: exc.duration || '2–3h',
        priceNote: exc.priceNote || '',
        bookingTip: exc.bookingTip || '',
        verdict: exc.verdict || '',
        sensory: exc.sensory || '',
        source: exc.priceNote
          ? `Explore 110 Curated Cache (${exc.priceNote.slice(0, 64)})`
          : 'Explore 110 Curated Cache',
        sourceUrl: 'https://en.wikivoyage.org/',
        checkedAt: '2026-12-15',
        truthLabel: 'cached',
        spritePhoto: exc.photo ?? undefined,
      });
    }
  }

  return out;
}

function dedupeHotels(rows: readonly ResolvedHotelRow[]): ResolvedHotelRow[] {
  const map = new Map<string, ResolvedHotelRow>();
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    const prev = map.get(key);
    if (!prev) {
      map.set(key, r);
      continue;
    }
    // Prefer live over cached, then lower nightly rate, while preserving photo metadata
    const better =
      (r.truthLabel === 'live' && prev.truthLabel !== 'live') ||
      (r.truthLabel === prev.truthLabel && r.nightlyUsd < prev.nightlyUsd)
        ? r
        : prev;
    map.set(key, {
      ...better,
      photo: better.photo ?? prev.photo ?? r.photo,
      localPhotoPath: better.localPhotoPath ?? prev.localPhotoPath ?? r.localPhotoPath,
      perks: better.perks ?? prev.perks ?? r.perks,
      cancellation: better.cancellation ?? prev.cancellation ?? r.cancellation,
    });
  }
  return [...map.values()].sort((a, b) => a.nightlyUsd - b.nightlyUsd);
}

function pickThreeTierHotels(
  cityId: string,
  cityName: string,
  nights: number,
  rawRows: readonly ResolvedHotelRow[],
  refreshPaused?: boolean,
  usedHotelPhotoKeys: Set<string> = new Set<string>(),
): {
  hotels: HotelOption[];
  defaultHotelByPreset: Record<PresetTier, string>;
  liveCount: number;
  cachedCount: number;
  gapCount: number;
  missingTiers: PresetTier[];
} {
  const deduped = dedupeHotels(rawRows);
  const byTier: Record<PresetTier, ResolvedHotelRow | undefined> = {
    value: undefined,
    mid: undefined,
    luxury: undefined,
  };

  // First honor explicit tier hints (e.g. Lisbon/Athens Value/Mid/Luxury or live LiteAPI bands)
  for (const tier of ['value', 'mid', 'luxury'] as const) {
    const hinted = deduped.find((r) => r.tierHint === tier);
    if (hinted) {
      byTier[tier] = hinted;
    }
  }

  const remaining = deduped.filter(
    (r) => r !== byTier.value && r !== byTier.mid && r !== byTier.luxury,
  );

  // Assign unassigned tiers strictly from `remaining` (never duplicate a hotel across two tiers!)
  const pool = [...remaining];
  if (!byTier.value && pool.length > 0) {
    byTier.value = pool.shift();
  }
  if (!byTier.luxury && pool.length > 0 && deduped.length >= 3) {
    byTier.luxury = pool.pop();
  }
  if (!byTier.mid && pool.length > 0) {
    byTier.mid = pool[Math.floor((pool.length - 1) / 2)];
  }

  let liveCount = 0;
  let cachedCount = 0;
  let gapCount = 0;
  const missingTiers: PresetTier[] = [];
  const hotels: HotelOption[] = [];

  const tierLabels: Record<PresetTier, string> = {
    value: 'Value',
    mid: 'Mid-Range',
    luxury: 'Luxury',
  };

  for (const tier of ['value', 'mid', 'luxury'] as const) {
    const picked = byTier[tier];
    const hotelId = `${cityId}-${tier}`;
    if (picked) {
      if (picked.truthLabel === 'live') liveCount += 1;
      else cachedCount += 1;

      const grossUsd = Math.round(picked.nightlyUsd * nights);
      const perks: string[] = [];
      if (picked.perks && picked.perks.length > 0) {
        perks.push(...picked.perks);
      } else {
        if (picked.stars) perks.push(`${picked.stars}-star stay`);
        if (picked.rating) perks.push(`${picked.rating.toFixed(1)}/10 guest score`);
        perks.push(`~$${Math.round(picked.nightlyUsd)}/night cached`);
      }

      const cancellation =
        picked.cancellation ??
        (picked.refundable === true
          ? 'Free cancellation (verify cutoff on booking page)'
          : picked.refundable === false
            ? 'Non-refundable cached rate'
            : 'Verify cancellation terms before booking');

      let uniqueLocalPhotoPath: string | undefined;
      let uniqueSpritePhoto: DestinationSpritePhoto | undefined;
      const localPathCandidate = picked.localPhotoPath?.trim();
      if (localPathCandidate && !usedHotelPhotoKeys.has(`local:${localPathCandidate}`)) {
        usedHotelPhotoKeys.add(`local:${localPathCandidate}`);
        uniqueLocalPhotoPath = localPathCandidate;
      } else if (picked.photo && picked.photo.actual === true) {
        const spriteKey = `sprite:${picked.photo.spriteUrl}#${picked.photo.pos}`;
        if (!usedHotelPhotoKeys.has(spriteKey)) {
          usedHotelPhotoKeys.add(spriteKey);
          uniqueSpritePhoto = picked.photo;
        }
      }

      hotels.push({
        id: hotelId,
        name: picked.name,
        neighborhood: picked.area || cityName,
        tier,
        nights,
        grossUsd,
        creditUsd: 0,
        perks,
        cancellation,
        localPhotoPath: uniqueLocalPhotoPath,
        spritePhoto: uniqueSpritePhoto,
        provenance: {
          source: picked.source,
          checkedAt: picked.checkedAt,
          url: picked.url,
          truthLabel: picked.truthLabel,
        },
      });
    } else {
      gapCount += 1;
      missingTiers.push(tier);
      hotels.push({
        id: hotelId,
        name: `${cityName} ${tierLabels[tier]} Hotel — Live Quote Pending`,
        neighborhood: `${cityName} central district`,
        tier,
        nights,
        grossUsd: null,
        creditUsd: 0,
        perks: [
          refreshPaused
            ? 'Live hotel refresh paused (REFRESH_PAUSED=true)'
            : 'Configure LITEAPI_API_KEY for live hotel quotes',
        ],
        cancellation: 'Unpriced gap — excluded from verified total',
        spritePhoto: undefined,
        provenance: {
          source: 'Named Cache Gap (no fabricated estimate)',
          checkedAt: '2026-12-15',
          truthLabel: 'gap',
          note: `No live or cached ${tierLabels[tier].toLowerCase()} hotel quote in Postgres for ${cityName} yet.`,
        },
      });
    }
  }

  const firstVerified =
    hotels.find((h) => h.provenance.truthLabel !== 'gap')?.id;

  return {
    hotels,
    defaultHotelByPreset: {
      value:
        hotels[0]!.provenance.truthLabel !== 'gap'
          ? hotels[0]!.id
          : (firstVerified ?? hotels[0]!.id),
      mid:
        hotels[1]!.provenance.truthLabel !== 'gap'
          ? hotels[1]!.id
          : (firstVerified ?? hotels[1]!.id),
      luxury:
        hotels[2]!.provenance.truthLabel !== 'gap'
          ? hotels[2]!.id
          : (firstVerified ?? hotels[2]!.id),
    },
    liveCount,
    cachedCount,
    gapCount,
    missingTiers,
  };
}

/**
 * Builds a complete, interactive, truth-labeled RobbieTripModel for any solved
 * Dream Builder itinerary using Neon Postgres cached observations first, optional
 * live API read-through when unpaused + keyed, and verified 2026-12-15 Explore 110
 * cache as deterministic fallback. Never fabricates prices or mislabels estimates as live.
 */
export async function buildLiveTripReport(
  input: LiveTripReportInput,
): Promise<LiveTripReportBuildResult> {
  const tReportStart = performance.now();
  const { answers, parsedIntent, stops, paretoOptions, topDateRanges, extensionCandidates, cardRoutingSummary } =
    input;
  const refreshPaused = isRefreshPausedFromEnv();
  const cityIds = stops.map((s) => s.cityId);

  const originResolved =
    resolveStartingAirport(answers.homeAirport) ??
    resolveStartingAirport(parsedIntent.originHint);
  const originIata = originResolved?.iata ?? null;
  const originLabel = originResolved
    ? originResolved.label
    : 'Washington Dulles (IAD baseline)';

  // Pre-compute exact check-in/check-out windows per stop for DB & live queries
  const stopWindows: StopDateWindow[] = [];
  let winCursor = answers.startDate;
  for (const stop of stops) {
    const checkIn = winCursor;
    const checkOut = addDaysIso(winCursor, stop.nights);
    stopWindows.push({ cityId: stop.cityId, checkIn, checkOut });
    winCursor = checkOut;
  }

  // 1. Query Neon Postgres cache first (fast, 3s bounded timeout, date/occupancy aware)
  const tDbStart = performance.now();
  const dbLookup = await queryDbCacheForCities(cityIds, stopWindows, answers.travelers);
  const dbCacheReadMs = Math.round(performance.now() - tDbStart);

  // 2. Optional bounded live LiteAPI hotel read-through ONLY when explicitly unpaused + key configured
  let liveApiMsTotal = 0;
  const liveHotelsByCity = new Map<string, ResolvedHotelRow[]>();
  if (!refreshPaused && process.env['LITEAPI_API_KEY']?.trim()) {
    const tLiteStart = performance.now();
    const liteApi = new LiteApiHotelsAdapter();
    const liveTasks: Promise<void>[] = [];
    for (let idx = 0; idx < stops.length; idx++) {
      const stop = stops[idx]!;
      const win = stopWindows[idx]!;
      const card = DEST_BY_ID.get(stop.cityId);
      const existingDbHotels = dbLookup.byCity.get(stop.cityId)?.hotels ?? [];
      if (existingDbHotels.some((h) => h.truthLabel === 'live')) continue;

      liveTasks.push(
        (async () => {
          try {
            const res = await liteApi.searchRates({
              cityName: stop.cityName,
              countryCode: resolveCountryIso2(card?.country),
              checkin: win.checkIn,
              checkout: win.checkOut,
              adults: answers.travelers,
              limit: 6,
              signal: AbortSignal.timeout(LIVE_API_TIMEOUT_MS),
            });
            if (res.status === 'ok' && res.offers.length > 0) {
              liveHotelsByCity.set(
                stop.cityId,
                res.offers.map((offer) => ({
                  name: offer.hotelName,
                  nightlyUsd: offer.totalAmount / Math.max(1, stop.nights),
                  stars: null,
                  rating: null,
                  area: offer.city,
                  refundable: offer.refundable,
                  source: offer.source,
                  checkedAt: offer.fetchedAt.slice(0, 10),
                  truthLabel: 'live' as const,
                })),
              );
            }
          } catch {
            // Non-blocking: fall back cleanly to DB/bundled cache
          }
        })(),
      );
    }
    await Promise.allSettled(liveTasks);
    liveApiMsTotal += performance.now() - tLiteStart;
  }

  // 1b. Pre-fetch fresh bookable/modeled inter-city & gateway flight arcs from flight_arc_cache
  const tFlightStart = performance.now();
  const arcByRoute = new Map<
    string,
    {
      status: 'live' | 'cached';
      fareUsd: number;
      source: string;
      url?: string | undefined;
      checkedAt: string;
      carrierCode?: string | undefined;
      sampledDepartDate?: string | undefined;
    }
  >();
  const primaryStop = stops[0];
  const primaryDestIata = primaryStop ? getCityIata(primaryStop.cityId) : null;
  if (process.env['DATABASE_URL']?.trim()) {
    try {
      const pool = getSharedPool({
        max: 3,
        connectionTimeoutMillis: DB_READ_TIMEOUT_MS,
        queryTimeoutMs: DB_READ_TIMEOUT_MS,
      });
      const arcKeys: FlightCacheLookupKey[] = [];
      if (originIata && primaryDestIata && primaryDestIata !== originIata) {
        arcKeys.push({
          originIata,
          destinationIata: primaryDestIata,
          departLocalDate: answers.startDate,
          returnLocalDate: answers.endDate,
          passengers: answers.travelers,
          currencyCode: 'USD',
        });
      }
      for (let idx = 0; idx < stops.length - 1; idx++) {
        const fromIata = getCityIata(stops[idx]!.cityId);
        const toIata = getCityIata(stops[idx + 1]!.cityId);
        if (fromIata && toIata && fromIata !== toIata) {
          arcKeys.push({
            originIata: fromIata,
            destinationIata: toIata,
            departLocalDate: stopWindows[idx]!.checkOut,
            returnLocalDate: null,
            passengers: answers.travelers,
            currencyCode: 'USD',
          });
        }
      }
      if (arcKeys.length > 0) {
        const [bookArcs, modArcs] = await withTimeout(
          Promise.all([
            readFreshBookableFlights(pool, arcKeys),
            readFreshModeledFlights(pool, arcKeys),
          ]),
          DB_READ_TIMEOUT_MS,
          'DB flight_arc_cache timeout',
        );
        for (const arc of [...modArcs].sort((a, b) => a.totalCents - b.totalCents)) {
          const rKey = `${arc.originIata}->${arc.destinationIata}:${arc.departLocalDate}`;
          if (!arcByRoute.has(rKey)) {
            arcByRoute.set(rKey, {
              status: 'cached',
              fareUsd: Math.round(arc.totalCents / 100),
              source: arc.source,
              url: safeUserBookingUrl(arc.deepLinkUrl),
              checkedAt: arc.observedAt.toISOString().slice(0, 10),
              carrierCode: arc.carrierCode ?? undefined,
            });
          }
        }
        for (const arc of [...bookArcs].sort((a, b) => a.totalCents - b.totalCents)) {
          const rKey = `${arc.originIata}->${arc.destinationIata}:${arc.departLocalDate}`;
          const existing = arcByRoute.get(rKey);
          if (!existing || existing.status !== 'live') {
            arcByRoute.set(rKey, {
              status: 'live',
              fareUsd: Math.round(arc.totalCents / 100),
              source: arc.source,
              url: safeUserBookingUrl(arc.deepLinkUrl),
              checkedAt: arc.observedAt.toISOString().slice(0, 10),
              carrierCode: arc.carrierCode ?? undefined,
            });
          }
        }

        // Month-window DB lookup strictly for modeled/pre-warmed leads when exact dates miss
        const missingWindowKeys = arcKeys.filter(
          (k) => !arcByRoute.has(`${k.originIata}->${k.destinationIata}:${k.departLocalDate}`),
        );
        if (missingWindowKeys.length > 0) {
          const windowArcs = await withTimeout(
            readFreshModeledFlightsInWindow(pool, missingWindowKeys),
            DB_READ_TIMEOUT_MS,
            'DB flight_arc_cache window timeout',
          );
          for (const arc of windowArcs) {
            const rKey = `${arc.originIata}->${arc.destinationIata}:${arc.requestedDepartLocalDate}`;
            if (!arcByRoute.has(rKey)) {
              arcByRoute.set(rKey, {
                status: 'cached',
                fareUsd: Math.round(arc.scaledTotalCents / 100),
                source: arc.source,
                url: safeUserBookingUrl(arc.deepLinkUrl),
                checkedAt: arc.observedAt.toISOString().slice(0, 10),
                carrierCode: arc.carrierCode ?? undefined,
                sampledDepartDate: arc.departLocalDate,
              });
            }
          }
        }
      }
    } catch {
      // Fall through cleanly to price_observations & bundled corridor cache
    }
  }

  // Optional bounded parallel live flight read-through (gateway + uncached inter-city flight hops)
  // ONLY runs when REFRESH_PAUSED=false AND DUFFEL_API_KEY or TRAVELPAYOUTS_API_TOKEN is configured.
  const bookableToCache: UpsertFlightArcInput[] = [];
  const modeledToCache: UpsertFlightArcInput[] = [];
  const { duffel, travelpayouts } = getSharedFlightProviders();
  const flightLiveActive = !refreshPaused && (duffel.isConfigured() || travelpayouts.isConfigured());
  const gatewayRouteKey =
    originIata && primaryDestIata ? `${originIata}->${primaryDestIata}:${answers.startDate}` : null;

  interface LiveFlightLegTask {
    readonly routeKey: string;
    readonly fromCityId: string;
    readonly toCityId: string;
    readonly originIata: string;
    readonly destinationIata: string;
    readonly departDate: string;
    readonly returnDate: string | null;
    readonly component: 'flight' | 'hop';
    readonly outboundFallbackUrl: string;
  }

  const liveFlightTasks: LiveFlightLegTask[] = [];
  const queuedRouteKeys = new Set<string>();

  if (flightLiveActive) {
    // Check whether an IAD/unspecified query already has a verified bundled/DB baseline flight across stops
    const hasBundledIadBaseline =
      (!originIata || originIata === 'IAD') &&
      stops.some((candidateStop) => {
        const cBundle = dbLookup.byCity.get(candidateStop.cityId);
        return (
          (cBundle?.flights.length ?? 0) > 0 ||
          loadBundledFlightsForCity(candidateStop.cityId, answers.startDate).length > 0
        );
      });

    if (
      gatewayRouteKey &&
      originIata &&
      primaryDestIata &&
      primaryStop &&
      originIata !== primaryDestIata &&
      !arcByRoute.has(gatewayRouteKey) &&
      !hasBundledIadBaseline
    ) {
      queuedRouteKeys.add(gatewayRouteKey);
      liveFlightTasks.push({
        routeKey: gatewayRouteKey,
        fromCityId: originIata,
        toCityId: primaryStop.cityId,
        originIata,
        destinationIata: primaryDestIata,
        departDate: answers.startDate,
        returnDate: answers.endDate,
        component: 'flight',
        outboundFallbackUrl: googleFlightsSearchUrl({
          originLabel: originIata,
          destLabel: primaryDestIata,
          departDate: answers.startDate,
          returnDate: answers.endDate,
        }),
      });
    }

    for (let idx = 0; idx < stops.length - 1; idx++) {
      if (liveFlightTasks.length >= 4) break;
      const curStop = stops[idx]!;
      const nextStop = stops[idx + 1]!;
      const dbHops = dbLookup.byCity.get(curStop.cityId)?.hops ?? [];
      if (dbHops.some((h) => h.toCityId === nextStop.cityId)) continue;
      if (findBundledCorridorHop(curStop.cityId, nextStop.cityId)) continue;
      if (
        curStop.cityId === 'lisbon' &&
        nextStop.cityId === 'athens' &&
        SAMPLE_LISBON_ATHENS_TRIP.hops.some((h) => h.id === 'hop-lis-ath' && h.fareUsd !== null)
      ) {
        continue;
      }
      const fromIata = getCityIata(curStop.cityId);
      const toIata = getCityIata(nextStop.cityId);
      const hopDate = stopWindows[idx]!.checkOut;
      if (!fromIata || !toIata || fromIata === toIata) continue;
      const rKey = `${fromIata}->${toIata}:${hopDate}`;
      if (arcByRoute.has(rKey) || queuedRouteKeys.has(rKey)) continue;
      queuedRouteKeys.add(rKey);
      liveFlightTasks.push({
        routeKey: rKey,
        fromCityId: curStop.cityId,
        toCityId: nextStop.cityId,
        originIata: fromIata,
        destinationIata: toIata,
        departDate: hopDate,
        returnDate: null,
        component: 'hop',
        outboundFallbackUrl: googleFlightsSearchUrl({
          originLabel: fromIata,
          destLabel: toIata,
          departDate: hopDate,
        }),
      });
    }
  }

  if (liveFlightTasks.length > 0) {
    const tLiveFlightStart = performance.now();
    await Promise.allSettled(
      liveFlightTasks.map(async (task) => {
        let resolvedLive = false;
        if (duffel.isConfigured()) {
          try {
            const dRes = await duffel.fetch(
              {
                cityId: task.fromCityId,
                destinationCityId: task.toCityId,
                originIata: task.originIata,
                destinationIata: task.destinationIata,
                component: task.component,
                departDate: task.departDate,
                returnDate: task.returnDate,
                travelers: answers.travelers,
                currency: 'USD',
              },
              AbortSignal.timeout(LIVE_API_TIMEOUT_MS),
            );
            if (dRes.kind === 'observation' && dRes.observation.valueCents > 0) {
              const obs = dRes.observation;
              const nowIso = new Date().toISOString();
              const safeUrl = safeUserBookingUrl(obs.deepLink) ?? task.outboundFallbackUrl;
              arcByRoute.set(task.routeKey, {
                status: 'live',
                fareUsd: Math.round(obs.valueCents / 100),
                source: obs.sourceLabel,
                url: safeUrl,
                checkedAt: nowIso.slice(0, 10),
              });
              bookableToCache.push({
                originIata: task.originIata,
                destinationIata: task.destinationIata,
                departLocalDate: task.departDate,
                arrivalLocalDate: obs.arrivalLocalDate ?? task.departDate,
                returnLocalDate: task.returnDate,
                passengers: answers.travelers,
                stopsBucket: 'nonstop',
                totalCents: obs.valueCents,
                currencyCode: 'USD',
                taxInclusive: true,
                deepLinkUrl: safeUrl,
                source: obs.sourceLabel,
                observedAt: nowIso,
                staleAfterHours: 1,
              });
              resolvedLive = true;
            }
          } catch {
            // Fall through cleanly to Travelpayouts or honest gap
          }
        }

        if (!resolvedLive && travelpayouts.isConfigured()) {
          try {
            const tpRes = await travelpayouts.searchIndicativeLeads({
              originIata: task.originIata,
              destinationIata: task.destinationIata,
              departDate: task.departDate,
              returnDate: task.returnDate ?? undefined,
              currency: 'USD',
              limit: 3,
              signal: AbortSignal.timeout(LIVE_API_TIMEOUT_MS),
            });
            if (tpRes.status === 'ok' && tpRes.rows.length > 0) {
              const lead = tpRes.rows[0]!;
              const totalCents = lead.valueCents * answers.travelers;
              const nowIso = new Date().toISOString();
              const safeUrl = safeUserBookingUrl(lead.deepLink) ?? task.outboundFallbackUrl;
              arcByRoute.set(task.routeKey, {
                status: 'cached',
                fareUsd: Math.round(totalCents / 100),
                source: lead.source,
                url: safeUrl,
                checkedAt: lead.fetchedAt.slice(0, 10),
                carrierCode: lead.airline,
                sampledDepartDate: lead.departureAt.slice(0, 10),
              });
              modeledToCache.push({
                originIata: task.originIata,
                destinationIata: task.destinationIata,
                departLocalDate: task.departDate,
                arrivalLocalDate: task.departDate,
                returnLocalDate: task.returnDate,
                passengers: answers.travelers,
                stopsBucket:
                  lead.transfers === 0
                    ? 'nonstop'
                    : lead.transfers === 1
                      ? 'one_stop'
                      : 'multi_stop',
                stops: lead.transfers,
                totalCents,
                currencyCode: 'USD',
                carrierCode: lead.airline.slice(0, 8),
                taxInclusive: false,
                deepLinkUrl: safeUrl,
                source: lead.source,
                observedAt: nowIso,
                staleAfterHours: 24,
              });
            }
          } catch {
            // Leave honest gap
          }
        }
      }),
    );
    liveApiMsTotal += performance.now() - tLiveFlightStart;
  }

  const flightLookupMs = Math.round(performance.now() - tFlightStart);

  let liveCount = 0;
  let cachedCount = 0;
  let gapCount = 0;
  let latestCheckedAt = '2026-12-15';

  const builtStops: StopOption[] = [];
  const builtExcursions: ExcursionCardModel[] = [];
  const builtHops: TransportHop[] = [];
  const builtGaps: NamedGap[] = [];
  const builtPaymentRouting: PaymentRoutingRule[] = [];
  const usedHotelPhotoKeys = new Set<string>();
  const usedExcursionPhotoKeys = new Set<string>();

  let cursorIso = answers.startDate;

  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    const checkIn = cursorIso;
    const checkOut = addDaysIso(cursorIso, stop.nights);
    cursorIso = checkOut;

    const card = DEST_BY_ID.get(stop.cityId);
    const detail = EXPLORE_DETAILS[stop.cityId];
    const cityPhoto = getCachedCityPhoto(stop.cityId);
    const dbBundle = dbLookup.byCity.get(stop.cityId);

    // Combine live -> Postgres cached -> bundled Explore 110/Sample verified cache
    const hotelCandidates: ResolvedHotelRow[] = [
      ...(liveHotelsByCity.get(stop.cityId) ?? []),
      ...(dbBundle?.hotels ?? []),
      ...loadBundledHotelsForCity(stop.cityId, checkIn),
    ];

    const hotelPick = pickThreeTierHotels(
      stop.cityId,
      stop.cityName,
      stop.nights,
      hotelCandidates,
      refreshPaused,
      usedHotelPhotoKeys,
    );

    liveCount += hotelPick.liveCount;
    cachedCount += hotelPick.cachedCount;
    gapCount += hotelPick.gapCount;

    for (const h of hotelPick.hotels) {
      if (h.provenance.checkedAt > latestCheckedAt) {
        latestCheckedAt = h.provenance.checkedAt;
      }
    }

    if (hotelPick.missingTiers.length === 3) {
      builtGaps.push({
        id: `gap-hotel-${stop.cityId}`,
        code: 'UNPRICED_NIGHTS',
        title: `${stop.cityName} hotel quotes not yet cached`,
        detail: `No live or cached hotel property quotes are stored for ${stop.cityName} yet; excluded from verified totals rather than inventing placeholder rates.`,
        affectedItem: `${stop.cityName} (${stop.nights} nights)`,
        actionHint: refreshPaused
          ? 'Add LITEAPI_API_KEY and lift REFRESH_PAUSED to pull live hotel rates for this city'
          : 'Configure LITEAPI_API_KEY to fetch live rates for this city',
      });
    } else if (hotelPick.missingTiers.length > 0) {
      builtGaps.push({
        id: `gap-hotel-tier-${stop.cityId}`,
        code: 'UNPRICED_NIGHTS',
        title: `${stop.cityName} ${hotelPick.missingTiers.join(' / ')} hotel tier pending`,
        detail: `Verified cached hotels cover ${3 - hotelPick.missingTiers.length} of 3 tiers for ${stop.cityName}; missing tier(s) remain excluded.`,
        affectedItem: `${stop.cityName} (${hotelPick.missingTiers.join(', ')})`,
        actionHint: 'Select one of the verified cached properties or enable live LiteAPI hotel lookups',
      });
    }

    const firstHotelUrl = hotelPick.hotels.find((h) => h.provenance.url)?.provenance.url;

    builtStops.push({
      id: stop.cityId,
      city: stop.cityName,
      country: card?.country ?? detail?.country ?? '',
      datesLabel: formatDateRangeShort(checkIn, checkOut),
      nights: stop.nights,
      defaultHotelByPreset: hotelPick.defaultHotelByPreset,
      hotels: hotelPick.hotels,
      paymentNote: detail?.hood
        ? `Recommended base: ${detail.hood}. Switch Value, Mid-Range, or Luxury above to compare verified cached rates.`
        : 'Switch Value, Mid-Range, or Luxury presets above to compare verified cached stay options.',
      youtubeFeelUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${stop.cityName} walking tour neighborhood feel`)}`,
      bookingUrl: firstHotelUrl,
      localPhotoPath:
        cityPhoto?.status === 'cached' && cityPhoto.localPath
          ? cityPhoto.localPath
          : card?.localPhotoPath,
      localPhotoAlt:
        cityPhoto?.alt ?? card?.localPhotoAlt ?? `${stop.cityName} cityscape`,
      localPhotoCaption:
        cityPhoto?.caption ?? card?.localPhotoCaption ?? detail?.hood,
      localPhotoAttribution:
        cityPhoto?.attribution ?? card?.localPhotoAttribution ?? undefined,
      localPhotoWidth: cityPhoto?.width ?? card?.localPhotoWidth ?? 800,
      localPhotoHeight: cityPhoto?.height ?? card?.localPhotoHeight ?? 600,
    });

    // Excursions for this stop (Postgres cached enriched with local cached WebP sprites)
    const bundledExcs = loadBundledExcursionsForCity(stop.cityId);
    const bundledById = new Map(bundledExcs.map((e) => [e.id, e]));
    const bundledByName = new Map(
      bundledExcs.map((e) => [e.name.toLowerCase(), e]),
    );
    const dbExcs = dbBundle?.excursions ?? [];

    const mergedExcs: ResolvedExcursionRow[] =
      dbExcs.length > 0
        ? dbExcs.map((row) => {
            const match =
              bundledById.get(row.id) ?? bundledByName.get(row.name.toLowerCase());
            return {
              ...row,
              spritePhoto: row.spritePhoto ?? match?.spritePhoto,
              localPhotoPath: row.localPhotoPath ?? match?.localPhotoPath,
              localPhotoAlt: row.localPhotoAlt ?? match?.localPhotoAlt,
              localPhotoCaption: row.localPhotoCaption ?? match?.localPhotoCaption,
              localPhotoAttribution:
                row.localPhotoAttribution ?? match?.localPhotoAttribution,
              sourceUrl:
                row.sourceUrl !== 'https://en.wikivoyage.org/'
                  ? row.sourceUrl
                  : (match?.sourceUrl ?? row.sourceUrl),
            };
          })
        : bundledExcs;

    // Order cleanly: anchors first (up to 4), optional non-traps (up to 4), trap-warned (up to 1)
    const anchors = mergedExcs.filter((e) => e.defaultIncluded && !e.isTrap).slice(0, 4);
    const optionals = mergedExcs.filter((e) => !e.defaultIncluded && !e.isTrap).slice(0, 4);
    const traps = mergedExcs.filter((e) => e.isTrap).slice(0, 1);
    const selectedExcs = [...anchors, ...optionals, ...traps];

    for (const exc of selectedExcs) {
      if (exc.truthLabel === 'live') liveCount += 1;
      else cachedCount += 1;
      const scaledPrice =
        exc.priceUsdForTwo === 0
          ? 0
          : Math.round((exc.priceUsdForTwo * answers.travelers) / 2);
      const summaryText = exc.isTrap
        ? `Skip/Trap flag: ${exc.verdict || exc.sensory || exc.bookingTip}`
        : exc.sensory || exc.verdict || exc.bookingTip || `${stop.cityName} curated sight`;

      let uniqueExcLocalPhotoPath: string | undefined;
      let uniqueExcSpritePhoto: DestinationSpritePhoto | undefined;
      const excLocalCandidate = exc.localPhotoPath?.trim();
      if (excLocalCandidate && !usedExcursionPhotoKeys.has(`local:${excLocalCandidate}`)) {
        usedExcursionPhotoKeys.add(`local:${excLocalCandidate}`);
        uniqueExcLocalPhotoPath = excLocalCandidate;
      } else if (exc.spritePhoto && exc.spritePhoto.actual === true) {
        const excSpriteKey = `sprite:${exc.spritePhoto.spriteUrl}#${exc.spritePhoto.pos}`;
        if (!usedExcursionPhotoKeys.has(excSpriteKey)) {
          usedExcursionPhotoKeys.add(excSpriteKey);
          uniqueExcSpritePhoto = exc.spritePhoto;
        }
      }

      builtExcursions.push({
        id: exc.id,
        stopId: stop.cityId,
        city: stop.cityName,
        title: exc.name,
        summary: summaryText.slice(0, 180),
        category: exc.defaultIncluded && !exc.isTrap ? 'anchor' : 'addon',
        defaultEnabled: exc.defaultIncluded && !exc.isTrap,
        priceUsd: scaledPrice,
        perGroupNote:
          scaledPrice === 0
            ? 'Free entry'
            : `for ${answers.travelers} traveler${answers.travelers === 1 ? '' : 's'}`,
        durationLabel: exc.duration || '2–3h',
        localPhotoPath: uniqueExcLocalPhotoPath,
        localPhotoAlt: exc.localPhotoAlt,
        localPhotoCaption: exc.localPhotoCaption,
        localPhotoAttribution: exc.localPhotoAttribution,
        spritePhoto: uniqueExcSpritePhoto,
        isTrap: exc.isTrap,
        source: exc.source,
        sourceUrl: exc.sourceUrl,
        checkedAt: exc.checkedAt,
        truthLabel: exc.truthLabel,
      });
    }

    // Gateway flight quote: strictly respect selected starting airport (no IAD fare mislabeled as ORD/LAX/JFK)
    if (i === 0) {
      let gatewayStop = stop;
      let bestFlight: ResolvedFlightRow | undefined;
      for (const candidateStop of stops) {
        const cBundle = dbLookup.byCity.get(candidateStop.cityId);
        const flights = [
          ...(cBundle?.flights ?? []),
          ...loadBundledFlightsForCity(candidateStop.cityId, answers.startDate),
        ].sort(
          (a, b) =>
            daysBetweenIso(a.departDate, answers.startDate) -
            daysBetweenIso(b.departDate, answers.startDate),
        );
        if (flights[0]) {
          gatewayStop = candidateStop;
          bestFlight = flights[0];
          break;
        }
      }
      const stopDestIata = getCityIata(stop.cityId);
      const cachedGatewayArc =
        originIata && stopDestIata
          ? arcByRoute.get(`${originIata}->${stopDestIata}:${answers.startDate}`)
          : undefined;
      const isIadOrUnspecified = !originIata || originIata === 'IAD';
      const outboundFlightUrl = `https://www.google.com/travel/flights?q=${encodeURIComponent(
        `Flights from ${originIata ?? 'IAD'} to ${stopDestIata ?? stop.cityName} on ${answers.startDate} through ${answers.endDate}`,
      )}`;

      if (cachedGatewayArc) {
        if (cachedGatewayArc.status === 'live') liveCount += 1;
        else cachedCount += 1;
        const carrierLabel = formatAirlineLabel(cachedGatewayArc.carrierCode);
        const gatewayLeads = [
          carrierLabel
            ? `${carrierLabel} · ${originIata} → ${stopDestIata}`
            : `${originIata} → ${stopDestIata} (${cachedGatewayArc.source})`,
        ];
        if (
          cachedGatewayArc.sampledDepartDate &&
          cachedGatewayArc.sampledDepartDate !== answers.startDate
        ) {
          gatewayLeads.push(`Sampled month lead date: ${cachedGatewayArc.sampledDepartDate}`);
        }
        builtHops.push({
          id: `hop-gateway-${stop.cityId}`,
          fromCity: originLabel,
          toCity: `${stop.cityName}${stopDestIata ? ` (${stopDestIata})` : ''} (roundtrip baseline)`,
          mode: 'flight',
          durationLabel: 'Direct / cached gateway flight',
          datesLabel: formatDateRangeShort(answers.startDate, answers.endDate),
          fareUsd: cachedGatewayArc.fareUsd,
          truthLabel: cachedGatewayArc.status,
          source: cachedGatewayArc.source,
          sourceUrl: cachedGatewayArc.url ?? outboundFlightUrl,
          checkedAt: cachedGatewayArc.checkedAt,
          leads: gatewayLeads,
        });
      } else if (originIata && stopDestIata && originIata === stopDestIata) {
        cachedCount += 1;
        builtHops.push({
          id: `hop-gateway-${stop.cityId}`,
          fromCity: originLabel,
          toCity: `${stop.cityName} (${stopDestIata})`,
          mode: 'surface',
          durationLabel: 'Starting point',
          datesLabel: formatDateRangeShort(answers.startDate, answers.endDate),
          fareUsd: 0,
          truthLabel: 'cached',
          source: 'Local departure — starting in first stop city',
          sourceUrl: outboundFlightUrl,
          checkedAt: '2026-12-15',
          leads: [
            'No outbound gateway flight needed; verify open-jaw return fare if ending in a different city',
          ],
        });
      } else if (isIadOrUnspecified && bestFlight) {
        if (bestFlight.truthLabel === 'live') liveCount += 1;
        else cachedCount += 1;
        const totalFareUsd = Math.round(bestFlight.farePpUsd * answers.travelers);
        builtHops.push({
          id: `hop-gateway-${gatewayStop.cityId}`,
          fromCity: originLabel,
          toCity: `${gatewayStop.cityName} (roundtrip baseline)`,
          mode: 'flight',
          durationLabel: `${bestFlight.stops === 0 ? 'Nonstop' : `${bestFlight.stops} stop`} · ${bestFlight.cabin}`,
          datesLabel: formatDateRangeShort(answers.startDate, answers.endDate),
          fareUsd: totalFareUsd,
          truthLabel: bestFlight.truthLabel,
          source: `${bestFlight.source} ($${bestFlight.farePpUsd}/person × ${answers.travelers})`,
          sourceUrl: bestFlight.url ?? outboundFlightUrl,
          checkedAt: bestFlight.checkedAt,
          leads: [
            `${bestFlight.airline} (${bestFlight.cabin})`,
            'Re-check open-jaw return fare from final stop before ticketing',
          ],
        });
      } else {
        gapCount += 1;
        const iadRefTotal = bestFlight
          ? Math.round(bestFlight.farePpUsd * answers.travelers)
          : null;
        const nonIadNote =
          originIata && originIata !== 'IAD'
            ? `Explore 110 bundled baseline fares were sampled from Washington Dulles (IAD), so no ${originLabel} gateway fare is cached yet and it is excluded rather than substituting another airport's fare.`
            : `No cached gateway airline quote stored for ${stop.cityName} on these dates yet.`;
        const leads: string[] = [
          'Compare direct airline sites and multi-city open-jaw fares',
        ];
        if (originIata && originIata !== 'IAD' && bestFlight && iadRefTotal !== null) {
          leads.push(
            `Reference only (excluded from total): Washington Dulles (IAD) cached baseline was $${iadRefTotal} via ${bestFlight.airline}`,
          );
        }
        builtHops.push({
          id: `hop-gateway-${stop.cityId}`,
          fromCity: originLabel,
          toCity: `${stop.cityName}${stopDestIata ? ` (${stopDestIata})` : ''} (roundtrip baseline)`,
          mode: 'flight',
          durationLabel: 'Long-haul gateway flight',
          datesLabel: formatDateRangeShort(answers.startDate, answers.endDate),
          fareUsd: null,
          truthLabel: 'gap',
          source: 'Live airline search required',
          sourceUrl: outboundFlightUrl,
          checkedAt: '2026-12-15',
          gapReason: nonIadNote,
          leads,
        });
        builtGaps.push({
          id: `gap-gateway-${stop.cityId}`,
          code: 'UNPRICED_HOP',
          title: `Gateway flight: ${originLabel} → ${stop.cityName}`,
          detail: nonIadNote,
          affectedItem: `${originLabel} → ${stop.cityName}`,
          actionHint: flightLiveActive
            ? 'No recent Travelpayouts lead found for this gateway window; click Search live flights to check carrier fares.'
            : 'Configure DUFFEL_API_KEY / TRAVELPAYOUTS_API_TOKEN (and lift REFRESH_PAUSED) or click Search live flights',
        });
      }
    }

    // Inter-city hop between stop[i] and stop[i+1]
    if (i < stops.length - 1) {
      const nextStop = stops[i + 1]!;
      const dbHops = dbBundle?.hops ?? [];
      const matchedHop = dbHops.find((h) => h.toCityId === nextStop.cityId);

      // Also check Sample Lisbon->Athens verified hop, official rail/ferry corridors, and flight_arc_cache
      const sampleHop =
        stop.cityId === 'lisbon' && nextStop.cityId === 'athens'
          ? SAMPLE_LISBON_ATHENS_TRIP.hops.find((h) => h.id === 'hop-lis-ath')
          : undefined;
      const corridorHop = findBundledCorridorHop(stop.cityId, nextStop.cityId);
      const fromIata = getCityIata(stop.cityId);
      const toIata = getCityIata(nextStop.cityId);
      const cachedFlightArc =
        fromIata && toIata
          ? arcByRoute.get(`${fromIata}->${toIata}:${checkOut}`)
          : undefined;

      const interCityOutboundUrl = googleFlightsSearchUrl({
        originLabel: fromIata ?? stop.cityName,
        destLabel: toIata ?? nextStop.cityName,
        departDate: checkOut,
      });

      if (matchedHop) {
        if (matchedHop.truthLabel === 'live') liveCount += 1;
        else cachedCount += 1;
        builtHops.push({
          id: `hop-${stop.cityId}-${nextStop.cityId}`,
          fromCity: stop.cityName,
          toCity: nextStop.cityName,
          mode: matchedHop.mode,
          durationLabel: matchedHop.durationLabel,
          datesLabel: checkOut,
          fareUsd: Math.round((matchedHop.fareUsdForTwo * answers.travelers) / 2),
          truthLabel: matchedHop.truthLabel,
          source: matchedHop.source,
          sourceUrl: matchedHop.url,
          checkedAt: matchedHop.checkedAt,
          leads: [...matchedHop.leads],
        });
      } else if (corridorHop) {
        cachedCount += 1;
        builtHops.push({
          id: `hop-${stop.cityId}-${nextStop.cityId}`,
          fromCity: stop.cityName,
          toCity: nextStop.cityName,
          mode: corridorHop.mode,
          durationLabel: corridorHop.durationLabel,
          datesLabel: checkOut,
          fareUsd: Math.round((corridorHop.fareUsdForTwo * answers.travelers) / 2),
          truthLabel: 'cached',
          source: corridorHop.source,
          sourceUrl: corridorHop.sourceUrl,
          checkedAt: corridorHop.checkedAt,
          leads: [...corridorHop.leads],
        });
      } else if (cachedFlightArc) {
        if (cachedFlightArc.status === 'live') liveCount += 1;
        else cachedCount += 1;
        const hopCarrier = formatAirlineLabel(cachedFlightArc.carrierCode);
        const hopLeads = [
          hopCarrier
            ? `${hopCarrier} · ${fromIata} → ${toIata}`
            : `${fromIata} → ${toIata} (${cachedFlightArc.source})`,
        ];
        if (cachedFlightArc.sampledDepartDate && cachedFlightArc.sampledDepartDate !== checkOut) {
          hopLeads.push(`Sampled month lead date: ${cachedFlightArc.sampledDepartDate}`);
        }
        builtHops.push({
          id: `hop-${stop.cityId}-${nextStop.cityId}`,
          fromCity: stop.cityName,
          toCity: nextStop.cityName,
          mode: 'flight',
          durationLabel: 'Direct / cached flight arc',
          datesLabel: checkOut,
          fareUsd: cachedFlightArc.fareUsd,
          truthLabel: cachedFlightArc.status,
          source: cachedFlightArc.source,
          sourceUrl: cachedFlightArc.url ?? interCityOutboundUrl,
          checkedAt: cachedFlightArc.checkedAt,
          leads: hopLeads,
        });
      } else if (sampleHop && sampleHop.fareUsd !== null) {
        cachedCount += 1;
        builtHops.push({
          ...sampleHop,
          id: `hop-${stop.cityId}-${nextStop.cityId}`,
          datesLabel: checkOut,
          fareUsd: Math.round((sampleHop.fareUsd * answers.travelers) / 2),
        });
      } else {
        const sameCountry =
          (card?.country ?? '') !== '' &&
          card?.country === DEST_BY_ID.get(nextStop.cityId)?.country;
        gapCount += 1;
        builtHops.push({
          id: `hop-${stop.cityId}-${nextStop.cityId}`,
          fromCity: stop.cityName,
          toCity: nextStop.cityName,
          mode: sameCountry ? 'rail' : 'flight',
          durationLabel: sameCountry ? 'Direct rail / surface transfer' : 'Regional flight hop',
          datesLabel: checkOut,
          fareUsd: null,
          truthLabel: 'gap',
          source: 'Direct carrier check required',
          sourceUrl: sameCountry ? undefined : interCityOutboundUrl,
          checkedAt: new Date().toISOString().slice(0, 10),
          gapReason: flightLiveActive
            ? `No cached ${sameCountry ? 'rail' : 'flight'} fare lead found between ${stop.cityName} and ${nextStop.cityName} for ${checkOut}.`
            : `Inter-city ${sameCountry ? 'rail' : 'regional flight'} fare between ${stop.cityName} and ${nextStop.cityName} not yet cached.`,
          leads: [
            sameCountry
              ? 'Check national rail operator ~60–90 days prior'
              : 'Compare nonstop regional carriers with bag allowance included',
          ],
        });
        builtGaps.push({
          id: `gap-hop-${stop.cityId}-${nextStop.cityId}`,
          code: 'UNPRICED_HOP',
          title: `Transfer: ${stop.cityName} → ${nextStop.cityName}`,
          detail: `Inter-city transfer between ${stop.cityName} and ${nextStop.cityName} is unpriced in cache and excluded from the verified cash total.`,
          affectedItem: `${stop.cityName} → ${nextStop.cityName}`,
          actionHint: flightLiveActive
            ? 'Click Search live flights on the hop card or connect DUFFEL_API_KEY for exact-date airline quotes'
            : 'Verify carrier fare live or connect DUFFEL_API_KEY / TRAVELPAYOUTS_API_TOKEN',
        });
      }
    }

    // Payment routing rule per stop
    const matchingCredits = cardRoutingSummary.paymentCredits;
    if (matchingCredits.length > 0) {
      const topCredit = matchingCredits[0]!;
      builtPaymentRouting.push({
        stopId: stop.cityId,
        stopLabel: `${stop.cityName} (${stop.nights} nights)`,
        strategy: `${topCredit.label} — verify portal rate parity & exact offer tile before applying`,
        creditUsd: 0,
        contingent: true,
        contingentReason:
          topCredit.contingentReason ??
          'Card credits stay contingent and un-netted until offer tile & rate parity are verified at checkout',
      });
    } else {
      builtPaymentRouting.push({
        stopId: stop.cityId,
        stopLabel: `${stop.cityName} (${stop.nights} nights)`,
        strategy:
          stop.nights >= 4
            ? 'Compare direct refundable booking against any 2+ night hotel-collection credit you hold'
            : 'Direct refundable booking recommended unless portal matches within 2%',
        creditUsd: 0,
        contingent: true,
        contingentReason: 'No personal cards/balances assumed; add cards in Step 1 to evaluate rules',
      });
    }
  }

  // 3. Ways to shape it (Baseline verified route + alternative Pareto shapes & weekday shifts)
  const routeHeadline = stops.map((s) => `${s.nights}n ${s.cityName}`).join(' + ');
  const shapes: ShapeAlternative[] = [
    {
      id: 'shape-baseline',
      mode: 'baseline',
      title: `Selected Route: ${routeHeadline}`,
      summary: `${answers.nights} nights across ${stops.map((s) => s.cityName).join(' → ')} backed by your selected hotel tier and excursions.`,
      giveUp: 'Baseline allocation across your top-ranked stops.',
      deltaUsd: 0,
      unpricedNights: 0,
      truthLabel: 'cached',
      sourceNote: 'All priced stop hotels, transfers, and toggled excursions sum directly into the ledger below.',
    },
  ];

  // Add best alternate weekday shift if it saves modeled money
  const bestShift = [...topDateRanges]
    .filter((d) => d.startDate !== answers.startDate)
    .sort((a, b) => a.modeledDeltaUsd - b.modeledDeltaUsd)[0];
  if (bestShift) {
    shapes.push({
      id: `shape-${bestShift.id}`,
      mode: 'stretch',
      title: `Weekday Shift: ${bestShift.label}`,
      summary: `${bestShift.weekdayNote} window evaluated across all weekdays to avoid peak Friday/Saturday surges.`,
      giveUp: 'Shifts departure/return dates from your initial picker.',
      deltaUsd: bestShift.modeledDeltaUsd,
      unpricedNights: 0,
      truthLabel: 'estimate',
      sourceNote: 'Solver weekday sensitivity estimate (quarantined out of verified cash totals until live-checked).',
    });
  }

  // Add next 1–2 distinct Pareto alternatives
  for (const alt of paretoOptions.slice(1, 3)) {
    const altChain = alt.stops.map((s) => `${s.nights}n ${s.city}`).join(' + ');
    shapes.push({
      id: `shape-${alt.id}`,
      mode: alt.label.toLowerCase().includes('hop') ? 'slow_deep' : 'swap',
      title: `${alt.label}: ${altChain}`,
      summary: `Alternative Pareto frontier shape (${altChain}).`,
      giveUp: alt.giveUp,
      deltaUsd: alt.marginalUsd,
      unpricedNights: 0,
      truthLabel: 'estimate',
      sourceNote: 'Modeled solver comparison (quarantined out of verified totals).',
    });
  }

  // 4. Extensions from solver marginals (strictly exclude cities already included in stops!)
  const activeStopIds = new Set(stops.map((s) => s.cityId.toLowerCase()));
  const activeStopNames = new Set(stops.map((s) => s.cityName.trim().toLowerCase()));
  const filteredExtensions = extensionCandidates.filter((ext) => {
    const extId = ext.id.replace(/^ext-/, '').toLowerCase();
    const extCity = ext.city.trim().toLowerCase();
    return !activeStopIds.has(extId) && !activeStopNames.has(extCity);
  });

  const extensions: ExtensionIdea[] = filteredExtensions.slice(0, 4).map((ext) => ({
    id: ext.id,
    title: `Add ${ext.city} side-stop`,
    kind: 'within_trip_swap',
    transitLabel: ext.transitLabel,
    giveUp: ext.giveUp,
    estimatedDeltaNote:
      ext.modeledMarginalUsd !== null
        ? `Modeled marginal ${ext.modeledMarginalUsd >= 0 ? '+' : '−'}$${Math.abs(ext.modeledMarginalUsd)} (excluded from verified totals)`
        : 'Unpriced gap — verify live fares',
    truthLabel: ext.modeledMarginalUsd !== null ? 'estimate' : 'gap',
    gapReason: 'Optional side-stop requires live multi-city fare & hotel re-check',
  }));

  // Default preset aligns with comfortBudget elicitation (Low / Medium / High)
  const defaultPreset: PresetTier =
    answers.comfortBudget === 'luxury'
      ? 'luxury'
      : answers.comfortBudget === 'mid_sweet_spot'
        ? 'mid'
        : 'value';

  const heroStop = builtStops[0];
  const titleCities = stops.map((s) => s.cityName).join(' & ');
  const yearLabel = answers.startDate.slice(0, 4);
  const dataSource: 'database' | 'bundled_cache' = dbLookup.ok
    ? 'database'
    : 'bundled_cache';

  const freshnessNote =
    liveCount > 0
      ? `${liveCount} live + ${cachedCount} cached quotes from ${dataSource === 'database' ? 'Neon Postgres' : 'verified cache'}`
      : `${cachedCount} verified cached quotes served from ${dataSource === 'database' ? 'Neon Postgres' : 'bundled 2026-12-15 cache'}${gapCount > 0 ? ` · ${gapCount} unpriced gap${gapCount === 1 ? '' : 's'} excluded` : ''}`;

  const tripReport: RobbieTripModel = {
    id: `live-${stops.map((s) => s.cityId).join('-')}-${answers.startDate}`,
    title: `${titleCities} — ${answers.nights} Nights (${yearLabel})`,
    subtitle: `${originResolved ? `From ${originResolved.label} · ` : ''}${formatDateRangeShort(answers.startDate, answers.endDate)} · ${answers.travelers} traveler${answers.travelers === 1 ? '' : 's'} · Low (Value), Medium (Mid-Range), and High (Luxury) stay picks with curated excursions and truth-labeled totals.`,
    heroPhotoPath: heroStop?.localPhotoPath,
    heroPhotoAlt: heroStop?.localPhotoAlt,
    heroPhotoCaption: heroStop?.localPhotoCaption,
    heroPhotoAttribution: heroStop?.localPhotoAttribution,
    heroPhotoWidth: heroStop?.localPhotoWidth,
    heroPhotoHeight: heroStop?.localPhotoHeight,
    travelers: answers.travelers,
    routePills: stops.map((s) => ({
      stop: s.cityName,
      nightsLabel: `${s.nights} nights`,
    })),
    freshnessLabel: freshnessNote,
    checkedAt: latestCheckedAt,
    claimDisclaimer:
      'Verified live & cached quotes sum into totals; any unpriced legs or solver alternatives stay strictly quarantined.',
    defaultPreset,
    stops: builtStops,
    shapes,
    paymentRouting: builtPaymentRouting,
    excursions: builtExcursions,
    hops: builtHops,
    extensions,
    gaps: builtGaps,
  };

  return {
    tripReport,
    dataFreshness: {
      source: dataSource,
      liveCount,
      cachedCount,
      gapCount,
      refreshPaused,
      checkedAt: latestCheckedAt,
      note: freshnessNote,
    },
    timingMs: {
      dbCacheReadMs,
      flightLookupMs,
      liveApiMs: Math.round(liveApiMsTotal),
      reportBuildMs: Math.round(performance.now() - tReportStart),
    },
    pendingFlightCacheWrites: {
      bookable: bookableToCache,
      modeled: modeledToCache,
    },
  };
}
