import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from '../cache-first.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import { parseRetryAfterSeconds, type FetchLike } from './duffel-flights.js';
import type { AdapterCapabilityMetadata, AdapterTruthTier } from './fx-frankfurter.js';
import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './http-safety.js';

export type ClimateMonthKey =
  | 'JAN'
  | 'FEB'
  | 'MAR'
  | 'APR'
  | 'MAY'
  | 'JUN'
  | 'JUL'
  | 'AUG'
  | 'SEP'
  | 'OCT'
  | 'NOV'
  | 'DEC';

const MONTH_KEYS: readonly ClimateMonthKey[] = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

export interface MonthlyClimateNormal {
  readonly tempMaxC: number | null;
  readonly tempMinC: number | null;
  readonly precipMmPerDay: number | null;
}

export interface NasaClimateData {
  readonly lat: number;
  readonly lon: number;
  readonly monthlyNormals: Readonly<Partial<Record<ClimateMonthKey, MonthlyClimateNormal>>>;
  readonly annual: MonthlyClimateNormal | null;
  readonly source: string;
  readonly sourceUrl: string;
  readonly license: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export type NasaClimateResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly data: NasaClimateData;
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
    };

export interface NasaPowerClimateAdapterOptions {
  readonly baseUrl?: string | undefined;
  /** Default: 90 days (climatology normals change very slowly). */
  readonly ttlMs?: number | undefined;
  readonly userAgent?: string | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

export interface ClimatePointRequest {
  readonly lat: number;
  readonly lon: number;
  readonly allowLiveWhenPaused?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

interface NasaPowerPayload {
  readonly properties?: {
    readonly parameter?: {
      readonly T2M_MAX?: Record<string, unknown>;
      readonly T2M_MIN?: Record<string, unknown>;
      readonly PRECTOTCORR?: Record<string, unknown>;
    };
  };
}

const DEFAULT_NASA_BASE = 'https://power.larc.nasa.gov/api/temporal/climatology/point';
const NASA_ALLOWED_HOSTS = ['power.larc.nasa.gov'] as const;
const OPEN_METEO_ALLOWED_HOSTS = ['api.open-meteo.com', 'customer-api.open-meteo.com'] as const;
const DEFAULT_NASA_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const NASA_SOURCE = 'NASA POWER Climatology (US Gov Public Domain)';
const NASA_LICENSE = 'Public domain (US Government — NASA POWER)';
const DEFAULT_USER_AGENT =
  'TripBuilderPort/1.0 (read-only climatology seasonality; https://github.com/tripbuilderport)';

function cleanNasaValue(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= -900) {
    return null;
  }
  return Math.round(raw * 100) / 100;
}

function isValidCoordinates(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Commercial-safe NASA POWER Climatology adapter (US Gov Public Domain, 90d TTL).
 */
export class NasaPowerClimateAdapter {
  readonly providerId = 'nasa_power';
  readonly isReadOnlySearch = true as const;
  readonly metadata: AdapterCapabilityMetadata = {
    providerId: 'nasa_power',
    category: 'weather',
    keyRequired: false,
    commercialSafe: true,
    bookability: 'meta',
    hasSla: true,
    isReadOnlySearch: true,
  };

  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #userAgent: string;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<string, { data: NasaClimateData; fetchedAtMs: number }>();

  constructor(options: NasaPowerClimateAdapterOptions = {}) {
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? DEFAULT_NASA_BASE,
      NASA_ALLOWED_HOSTS,
      'NasaPowerClimateAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? DEFAULT_NASA_TTL_MS);
    this.#userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  async getClimatology(request: ClimatePointRequest): Promise<NasaClimateResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();

    if (!isValidCoordinates(request.lat, request.lon)) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Invalid coordinates for NASA POWER climatology: (${request.lat}, ${request.lon}).`,
        source: NASA_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    const latFixed = request.lat.toFixed(2);
    const lonFixed = request.lon.toFixed(2);
    const cacheKey = `${latFixed},${lonFixed}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        data: { ...cached.data, truthTier: 'cached' },
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live NASA POWER climatology request.',
        source: NASA_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'NASA POWER climatology provider is currently in HTTP 429 cooldown.',
        source: NASA_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    const params = new URLSearchParams({
      parameters: 'T2M_MAX,T2M_MIN,PRECTOTCORR',
      community: 'RE',
      longitude: lonFixed,
      latitude: latFixed,
      format: 'JSON',
    });
    const sourceUrl = `${this.#baseUrl}?${params.toString().replace(/%2C/g, ',')}`;

    try {
      const response = await this.#fetchFn(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.#userAgent,
        },
        signal: withDefaultTimeout(request.signal),
      });

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          nowMs,
        );
        this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds,
          gapReason: 'provider_cooldown',
          detail: 'NASA POWER Climatology API returned HTTP 429.',
          source: NASA_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: `NASA POWER Climatology API returned HTTP ${response.status}.`,
          source: NASA_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      const payload = (await response.json()) as NasaPowerPayload;
      const paramBlock = payload.properties?.parameter;
      const maxMap = paramBlock?.T2M_MAX;
      const minMap = paramBlock?.T2M_MIN;
      const precipMap = paramBlock?.PRECTOTCORR;

      if (!maxMap && !minMap && !precipMap) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: 'NASA POWER response lacked T2M_MAX/T2M_MIN/PRECTOTCORR parameter maps.',
          source: NASA_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      const monthlyNormals: Partial<Record<ClimateMonthKey, MonthlyClimateNormal>> = {};
      for (const month of MONTH_KEYS) {
        const tMax = cleanNasaValue(maxMap?.[month]);
        const tMin = cleanNasaValue(minMap?.[month]);
        const precip = cleanNasaValue(precipMap?.[month]);
        if (tMax !== null || tMin !== null || precip !== null) {
          monthlyNormals[month] = {
            tempMaxC: tMax,
            tempMinC: tMin,
            precipMmPerDay: precip,
          };
        }
      }

      const annMax = cleanNasaValue(maxMap?.['ANN']);
      const annMin = cleanNasaValue(minMap?.['ANN']);
      const annPrecip = cleanNasaValue(precipMap?.['ANN']);
      const annual: MonthlyClimateNormal | null =
        annMax !== null || annMin !== null || annPrecip !== null
          ? { tempMaxC: annMax, tempMinC: annMin, precipMmPerDay: annPrecip }
          : null;

      this.#cooldowns.recordSuccess(this.providerId);
      const data: NasaClimateData = {
        lat: Number(latFixed),
        lon: Number(lonFixed),
        monthlyNormals,
        annual,
        source: NASA_SOURCE,
        sourceUrl,
        license: NASA_LICENSE,
        fetchedAt: now.toISOString(),
        truthTier: 'live',
      };

      this.#cache.set(cacheKey, { data, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        data,
      };
    } catch (err: unknown) {
      this.#cooldowns.releaseProbe(this.providerId);
      if (request.signal?.aborted) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `NASA POWER climatology request failed cleanly: ${message}`,
        source: NASA_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }
  }
}

export interface OpenMeteoForecastDay {
  readonly date: string;
  readonly tempMaxC: number | null;
  readonly tempMinC: number | null;
  readonly precipMm: number | null;
}

export interface OpenMeteoForecastData {
  readonly lat: number;
  readonly lon: number;
  readonly days: readonly OpenMeteoForecastDay[];
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly truthTier: AdapterTruthTier;
}

export type OpenMeteoForecastResult =
  | {
      readonly status: 'ok';
      readonly httpStatus: number;
      readonly cached: boolean;
      readonly data: OpenMeteoForecastData;
    }
  | {
      readonly status: 'rate_limited';
      readonly httpStatus: 429;
      readonly retryAfterSeconds?: number | undefined;
      readonly gapReason: 'provider_cooldown';
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
    }
  | {
      readonly status: 'gap';
      readonly httpStatus?: number | undefined;
      readonly gapReason: GapReason;
      readonly detail: string;
      readonly source: string;
      readonly fetchedAt: string;
    };

export interface OpenMeteoForecastAdapterOptions {
  /** Defaults to true (fail-closed commercial compliance). */
  readonly commercialMode?: boolean | undefined;
  readonly apiKey?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly baseUrl?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly nowFn?: (() => Date) | undefined;
}

interface OpenMeteoPayload {
  readonly daily?: {
    readonly time?: readonly string[];
    readonly temperature_2m_max?: readonly (number | null)[];
    readonly temperature_2m_min?: readonly (number | null)[];
    readonly precipitation_sum?: readonly (number | null)[];
  };
}

const OPEN_METEO_SOURCE = 'Open-Meteo Forecast API';

/**
 * Optional Open-Meteo Forecast adapter strictly gated by `commercialMode`.
 * When `commercialMode === true` and `OPEN_METEO_API_KEY` is unset, refuses network calls
 * and emits an explicit `portal_gated` gap (Open-Meteo free tier is non-commercial only).
 */
export class OpenMeteoForecastAdapter {
  readonly providerId = 'open_meteo';
  readonly isReadOnlySearch = true as const;
  readonly commercialMode: boolean;

  readonly #apiKey: string | undefined;
  readonly #env: Readonly<Record<string, string | undefined>>;
  readonly #baseUrl: string;
  readonly #ttlMs: number;
  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #fetchFn: FetchLike;
  readonly #nowFn: () => Date;
  readonly #cache = new Map<string, { data: OpenMeteoForecastData; fetchedAtMs: number }>();

  constructor(options: OpenMeteoForecastAdapterOptions = {}) {
    this.commercialMode = options.commercialMode ?? true;
    this.#apiKey = options.apiKey;
    this.#env = options.env ?? process.env;
    this.#baseUrl = assertSafeHttpsBaseUrl(
      options.baseUrl ?? 'https://api.open-meteo.com/v1/forecast',
      OPEN_METEO_ALLOWED_HOSTS,
      'OpenMeteoForecastAdapter',
    );
    this.#ttlMs = Math.max(1_000, options.ttlMs ?? 6 * 60 * 60 * 1000);
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.#nowFn = options.nowFn ?? (() => new Date());
  }

  #resolveApiKey(): string | undefined {
    const raw = this.#apiKey ?? this.#env['OPEN_METEO_API_KEY'];
    const trimmed = raw?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  isConfigured(): boolean {
    if (this.commercialMode) {
      return this.#resolveApiKey() !== undefined;
    }
    return true;
  }

  get metadata(): AdapterCapabilityMetadata {
    return {
      providerId: 'open_meteo',
      category: 'weather',
      keyRequired: this.commercialMode,
      commercialSafe: !this.commercialMode || this.#resolveApiKey() !== undefined,
      bookability: 'meta',
      hasSla: this.#resolveApiKey() !== undefined,
      isReadOnlySearch: true,
    };
  }

  async getForecast(request: ClimatePointRequest): Promise<OpenMeteoForecastResult> {
    const now = this.#nowFn();
    const nowMs = now.getTime();
    const apiKey = this.#resolveApiKey();

    if (this.commercialMode && !apiKey) {
      return {
        status: 'gap',
        gapReason: 'portal_gated',
        detail:
          'Open-Meteo free tier is non-commercial only; set OPEN_METEO_API_KEY or use NASA POWER climatology.',
        source: OPEN_METEO_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    if (!isValidCoordinates(request.lat, request.lon)) {
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Invalid coordinates for Open-Meteo forecast: (${request.lat}, ${request.lon}).`,
        source: OPEN_METEO_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    const latFixed = request.lat.toFixed(2);
    const lonFixed = request.lon.toFixed(2);
    const cacheKey = `${latFixed},${lonFixed}`;
    const cached = this.#cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < this.#ttlMs) {
      return {
        status: 'ok',
        httpStatus: 200,
        cached: true,
        data: { ...cached.data, truthTier: 'cached' },
      };
    }

    if (this.#isRefreshPaused() && request.allowLiveWhenPaused !== true) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'not_researched',
        detail: 'REFRESH_PAUSED active; skipped live Open-Meteo forecast lookup.',
        source: OPEN_METEO_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(this.providerId)) {
      if (cached) {
        return {
          status: 'ok',
          httpStatus: 200,
          cached: true,
          data: { ...cached.data, truthTier: 'stale' },
        };
      }
      return {
        status: 'gap',
        gapReason: 'provider_cooldown',
        detail: 'Open-Meteo provider is currently in HTTP 429 cooldown.',
        source: OPEN_METEO_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }

    const safeParams = new URLSearchParams({
      latitude: latFixed,
      longitude: lonFixed,
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
      timezone: 'auto',
    });
    const publicSourceUrl = `${this.#baseUrl}?${safeParams.toString()}`;
    const requestParams = new URLSearchParams(safeParams);
    if (apiKey) {
      requestParams.set('apikey', apiKey);
    }
    const fetchUrl = `${this.#baseUrl}?${requestParams.toString()}`;

    try {
      const response = await this.#fetchFn(fetchUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: withDefaultTimeout(request.signal),
      });

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterSeconds(
          response.headers.get('retry-after'),
          nowMs,
        );
        this.#cooldowns.recordRateLimit(this.providerId, retryAfterSeconds);
        return {
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds,
          gapReason: 'provider_cooldown',
          detail: 'Open-Meteo returned HTTP 429 rate limit.',
          source: OPEN_METEO_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      if (!response.ok) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: response.status === 401 || response.status === 403 ? 'portal_gated' : 'no_coverage',
          detail: `Open-Meteo returned HTTP ${response.status}.`,
          source: OPEN_METEO_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      const payload = (await response.json()) as OpenMeteoPayload;
      const times = payload.daily?.time ?? [];
      const days: OpenMeteoForecastDay[] = times.map((date, idx) => ({
        date,
        tempMaxC: payload.daily?.temperature_2m_max?.[idx] ?? null,
        tempMinC: payload.daily?.temperature_2m_min?.[idx] ?? null,
        precipMm: payload.daily?.precipitation_sum?.[idx] ?? null,
      }));

      if (days.length === 0) {
        this.#cooldowns.releaseProbe(this.providerId);
        return {
          status: 'gap',
          httpStatus: response.status,
          gapReason: 'no_coverage',
          detail: 'Open-Meteo forecast returned 0 daily entries.',
          source: OPEN_METEO_SOURCE,
          fetchedAt: now.toISOString(),
        };
      }

      this.#cooldowns.recordSuccess(this.providerId);
      const data: OpenMeteoForecastData = {
        lat: Number(latFixed),
        lon: Number(lonFixed),
        days,
        source: OPEN_METEO_SOURCE,
        sourceUrl: publicSourceUrl,
        fetchedAt: now.toISOString(),
        truthTier: 'live',
      };

      this.#cache.set(cacheKey, { data, fetchedAtMs: nowMs });
      return {
        status: 'ok',
        httpStatus: response.status,
        cached: false,
        data,
      };
    } catch (err: unknown) {
      this.#cooldowns.releaseProbe(this.providerId);
      if (request.signal?.aborted) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'gap',
        gapReason: 'no_coverage',
        detail: `Open-Meteo request failed cleanly: ${message}`,
        source: OPEN_METEO_SOURCE,
        fetchedAt: now.toISOString(),
      };
    }
  }
}

export type WeatherOrClimateResult =
  | {
      readonly status: 'ok';
      readonly kind: 'forecast';
      readonly fallbackFromOpenMeteo: false;
      readonly data: OpenMeteoForecastData;
    }
  | {
      readonly status: 'ok';
      readonly kind: 'climatology';
      readonly fallbackFromOpenMeteo: boolean;
      readonly data: NasaClimateData;
    }
  | {
      readonly status: 'gap';
      readonly gapReason: GapReason;
      readonly detail: string;
    };

/**
 * Commercial-safe weather facade: uses Open-Meteo only when permitted (commercial API key or non-commercial mode),
 * and automatically falls back to NASA POWER public-domain climatology when Open-Meteo is portal_gated.
 */
export class WeatherClimateService {
  readonly #climateAdapter: NasaPowerClimateAdapter;
  readonly #forecastAdapter: OpenMeteoForecastAdapter | undefined;

  constructor(options: {
    readonly climateAdapter: NasaPowerClimateAdapter;
    readonly forecastAdapter?: OpenMeteoForecastAdapter | undefined;
  }) {
    this.#climateAdapter = options.climateAdapter;
    this.#forecastAdapter = options.forecastAdapter;
  }

  async getSeasonalityOrForecast(request: ClimatePointRequest): Promise<WeatherOrClimateResult> {
    let fallbackFromOpenMeteo = false;

    if (this.#forecastAdapter) {
      const forecast = await this.#forecastAdapter.getForecast(request);
      if (forecast.status === 'ok') {
        return {
          status: 'ok',
          kind: 'forecast',
          fallbackFromOpenMeteo: false,
          data: forecast.data,
        };
      }
      if (forecast.gapReason === 'portal_gated') {
        fallbackFromOpenMeteo = true;
      }
    }

    const climate = await this.#climateAdapter.getClimatology(request);
    if (climate.status === 'ok') {
      return {
        status: 'ok',
        kind: 'climatology',
        fallbackFromOpenMeteo,
        data: climate.data,
      };
    }

    return {
      status: 'gap',
      gapReason: climate.gapReason,
      detail: climate.detail,
    };
  }
}
