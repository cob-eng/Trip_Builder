import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FetchLike } from '../adapters/duffel-flights.js';
import {
  assertSafeHttpsBaseUrl,
  SerialRateLimiter,
  withDefaultTimeout,
} from '../adapters/http-safety.js';
import { FrankfurterFxAdapter } from '../adapters/fx-frankfurter.js';
import {
  NasaPowerClimateAdapter,
  OpenMeteoForecastAdapter,
  WeatherClimateService,
} from '../adapters/weather-climate.js';
import { WikimediaCommonsPhotoAdapter } from '../adapters/photos-wikimedia.js';
import {
  NominatimGeocoderAdapter,
  WikivoyagePlacesAdapter,
} from '../adapters/places-wikivoyage-osm.js';
import {
  AmtrakMobilityCatalog,
  DbTransportRestScheduleAdapter,
} from '../adapters/rail-amtrak-mobility.js';
import { TravelpayoutsFlightsAdapter } from '../adapters/flights-travelpayouts.js';
import { TicketmasterEventsAdapter } from '../adapters/events-ticketmaster.js';
import { UnsplashPhotoAdapter } from '../adapters/photos-unsplash.js';
import { ProviderCooldownTracker } from '../cooldown.js';
import {
  TravelDataGovernor,
  type GovernorFetchHandler,
  type GovernorRow,
} from '../travel-governor.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
  });
}

describe('FrankfurterFxAdapter (ECB Reference Rates)', () => {
  it('parses latest FX rates, serves 24h cache hits with zero extra calls, and enters 429 cooldown', async () => {
    let nowMs = Date.parse('2026-12-15T12:00:00Z');
    let calls = 0;
    const cooldowns = new ProviderCooldownTracker({ nowFn: () => nowMs, randomFn: () => 0 });

    const mockFetch: FetchLike = async (input) => {
      calls += 1;
      const url = String(input);
      if (calls === 1) {
        assert.match(url, /\/latest\?base=USD&symbols=EUR,GBP,JPY$/);
        return jsonResponse({
          amount: 1,
          base: 'USD',
          date: '2026-12-15',
          rates: { EUR: 0.92, GBP: 0.79, JPY: 152.4 },
        });
      }
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'retry-after': '120' },
      });
    };

    const adapter = new FrankfurterFxAdapter({
      fetchFn: mockFetch,
      cooldowns,
      isRefreshPaused: () => false,
      nowFn: () => new Date(nowMs),
    });

    // 1. Live fetch
    const res1 = await adapter.getLatestRates({ base: 'usd', symbols: ['jpy', 'eur', 'gbp'] });
    assert.equal(res1.status, 'ok');
    assert.equal(res1.cached, false);
    assert.equal(res1.data.base, 'USD');
    assert.equal(res1.data.date, '2026-12-15');
    assert.equal(res1.data.rates['EUR'], 0.92);
    assert.equal(res1.data.truthTier, 'live');
    assert.equal(calls, 1);

    // 2. Within 24h TTL -> cache hit, zero network calls
    nowMs += 6 * 60 * 60 * 1000;
    const res2 = await adapter.getLatestRates({ base: 'USD', symbols: ['GBP', 'EUR', 'JPY'] });
    assert.equal(res2.status, 'ok');
    assert.equal(res2.cached, true);
    assert.equal(res2.data.truthTier, 'cached');
    assert.equal(calls, 1);

    // 3. Past 24h TTL -> hits 429, enters cooldown, and subsequent call is blocked without network
    nowMs += 20 * 60 * 60 * 1000;
    const res3 = await adapter.getLatestRates({ base: 'USD', symbols: ['EUR', 'GBP', 'JPY'] });
    assert.equal(res3.status, 'rate_limited');
    assert.equal(res3.httpStatus, 429);
    assert.equal(res3.retryAfterSeconds, 120);
    assert.equal(cooldowns.getState('frankfurter'), 'open');
    assert.equal(calls, 2);

    const res4 = await adapter.getLatestRates({ base: 'USD', symbols: ['CHF'] });
    assert.equal(res4.status, 'gap');
    assert.equal(res4.gapReason, 'provider_cooldown');
    assert.equal(calls, 2);
  });

  it('refuses live calls when REFRESH_PAUSED unless explicit smoke opt-in is passed', async () => {
    let calls = 0;
    const mockFetch: FetchLike = async () => {
      calls += 1;
      return jsonResponse({ amount: 1, base: 'USD', date: '2026-12-15', rates: { EUR: 0.91 } });
    };

    const adapter = new FrankfurterFxAdapter({
      fetchFn: mockFetch,
      isRefreshPaused: () => true,
    });

    const blocked = await adapter.getLatestRates({ base: 'USD', symbols: ['EUR'] });
    assert.equal(blocked.status, 'gap');
    assert.equal(blocked.gapReason, 'not_researched');
    assert.equal(calls, 0);

    const optIn = await adapter.getLatestRates({
      base: 'USD',
      symbols: ['EUR'],
      allowLiveWhenPaused: true,
    });
    assert.equal(optIn.status, 'ok');
    assert.equal(calls, 1);
  });
});

describe('Weather & Climatology Adapters (NASA POWER + Open-Meteo Gate)', () => {
  it('parses NASA POWER monthly climatology normals and enforces commercial-safe Open-Meteo gate', async () => {
    let nasaCalls = 0;
    let openMeteoCalls = 0;

    const nasaFetch: FetchLike = async (input) => {
      nasaCalls += 1;
      assert.match(String(input), /power\.larc\.nasa\.gov\/api\/temporal\/climatology\/point/);
      return jsonResponse({
        properties: {
          parameter: {
            T2M_MAX: { JAN: 14.5, JUL: 27.8, ANN: 20.4 },
            T2M_MIN: { JAN: 8.2, JUL: 18.1, ANN: 13.0 },
            PRECTOTCORR: { JAN: 3.1, JUL: 0.1, ANN: 1.8 },
          },
        },
      });
    };

    const openMeteoFetch: FetchLike = async () => {
      openMeteoCalls += 1;
      return jsonResponse({ daily: { time: ['2026-12-16'], temperature_2m_max: [16], temperature_2m_min: [9], precipitation_sum: [0.4] } });
    };

    const nasa = new NasaPowerClimateAdapter({
      fetchFn: nasaFetch,
      isRefreshPaused: () => false,
    });

    const openMeteoCommercialNoKey = new OpenMeteoForecastAdapter({
      commercialMode: true,
      apiKey: undefined,
      env: {},
      fetchFn: openMeteoFetch,
      isRefreshPaused: () => false,
    });

    // Direct Open-Meteo call in commercial mode without key MUST refuse with portal_gated & 0 calls
    const blockedForecast = await openMeteoCommercialNoKey.getForecast({ lat: 38.72, lon: -9.14 });
    assert.equal(blockedForecast.status, 'gap');
    assert.equal(blockedForecast.gapReason, 'portal_gated');
    assert.equal(openMeteoCalls, 0);

    // Unified service falls back to commercial-safe NASA POWER when Open-Meteo is commercial-blocked
    const service = new WeatherClimateService({
      climateAdapter: nasa,
      forecastAdapter: openMeteoCommercialNoKey,
    });

    const weather = await service.getSeasonalityOrForecast({ lat: 38.72, lon: -9.14 });
    assert.equal(weather.status, 'ok');
    assert.equal(weather.kind, 'climatology');
    assert.equal(weather.fallbackFromOpenMeteo, true);
    assert.equal(weather.data.monthlyNormals['JUL']?.tempMaxC, 27.8);
    assert.equal(weather.data.annual?.precipMmPerDay, 1.8);
    assert.equal(nasaCalls, 1);
    assert.equal(openMeteoCalls, 0);
  });
});

describe('WikimediaCommonsPhotoAdapter', () => {
  it('filters strictly for commercial-safe open licenses, rejects non-free/AI files, and sets neverUseAsBookingUrl', async () => {
    const seenUserAgents: string[] = [];
    const mockFetch: FetchLike = async (_input, init) => {
      const headers = new Headers(init?.headers);
      const ua = headers.get('user-agent');
      if (ua) seenUserAgents.push(ua);
      return jsonResponse({
        query: {
          pages: {
            '1': {
              title: 'File:Acropolis Athens Sunset.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Acropolis_Athens_Sunset.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Acropolis_Athens_Sunset.jpg/1200px-Acropolis_Athens_Sunset.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acropolis_Athens_Sunset.jpg',
                  width: 3000,
                  height: 2000,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                    Artist: { value: '<a href="https://commons.wikimedia.org">Jane Photographer</a>' },
                    ImageDescription: { value: 'Parthenon and Acropolis in Athens at dusk' },
                  },
                },
              ],
            },
            '2': {
              title: 'File:Acropolis AI Generated Midjourney.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/b/b2/Acropolis_AI.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/Acropolis_AI.jpg/1200px-Acropolis_AI.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acropolis_AI.jpg',
                  width: 2048,
                  height: 1536,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC0' },
                    Artist: { value: 'AI Bot' },
                    ImageDescription: { value: 'AI-generated rendering via Midjourney' },
                  },
                },
              ],
            },
            '3': {
              title: 'File:Acropolis NonCommercial.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/c/c3/Acropolis_NC.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/Acropolis_NC.jpg/1200px-Acropolis_NC.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acropolis_NC.jpg',
                  width: 2000,
                  height: 1333,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-NC 4.0' },
                    Artist: { value: 'NonComm Author' },
                  },
                },
              ],
            },
            '4': {
              title: 'File:Acropolis Fair Use Poster.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/d/d4/Poster.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/Poster.jpg/800px-Poster.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Poster.jpg',
                  width: 1200,
                  height: 800,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'Fair use' },
                    Artist: { value: 'Unknown' },
                  },
                },
              ],
            },
          },
        },
      });
    };

    const adapter = new WikimediaCommonsPhotoAdapter({
      fetchFn: mockFetch,
      isRefreshPaused: () => false,
    });

    const result = await adapter.searchPhotos({ query: 'Acropolis Athens', limit: 5 });
    assert.equal(result.status, 'ok');
    assert.ok(seenUserAgents[0]?.includes('TripBuilderPort'));
    assert.equal(result.candidates.length, 1);
    assert.equal(result.rejectedCount, 3);

    const photo = result.candidates[0]!;
    assert.equal(photo.title, 'File:Acropolis Athens Sunset.jpg');
    assert.equal(photo.license, 'CC BY-SA 4.0');
    assert.equal(photo.artist, 'Jane Photographer');
    assert.equal(photo.localCacheAllowed, true);
    assert.equal(photo.neverUseAsBookingUrl, true);
    assert.match(photo.attributionText, /Jane Photographer/);
    assert.match(photo.attributionText, /CC BY-SA 4\.0/);
  });

  it('returns named gap when zero photos qualify after license/AI filtering', async () => {
    const adapter = new WikimediaCommonsPhotoAdapter({
      fetchFn: async () =>
        jsonResponse({
          query: {
            pages: {
              '9': {
                title: 'File:Copyrighted.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/9/99/Copyrighted.jpg',
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/9/99/Copyrighted.jpg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Copyrighted.jpg',
                    width: 1200,
                    height: 800,
                    mime: 'image/jpeg',
                    extmetadata: {
                      LicenseShortName: { value: 'Copyrighted' },
                    },
                  },
                ],
              },
            },
          },
        }),
      isRefreshPaused: () => false,
    });

    const result = await adapter.searchPhotos({ query: 'No Free Photos' });
    assert.equal(result.status, 'gap');
    assert.equal(result.gapReason, 'no_coverage');
    assert.equal(result.candidates.length, 0);
  });

  it('detects MediaWiki HTTP 200 error payloads (cirrussearch-too-busy-error) and triggers provider_cooldown', async () => {
    const cooldowns = new ProviderCooldownTracker({ randomFn: () => 0 });
    const adapter = new WikimediaCommonsPhotoAdapter({
      cooldowns,
      isRefreshPaused: () => false,
      fetchFn: async () =>
        jsonResponse({
          error: {
            code: 'cirrussearch-too-busy-error',
            info: 'Search is currently too busy. Please try again later.',
          },
        }),
    });

    const result = await adapter.searchPhotos({ query: 'Acropolis Athens' });
    assert.equal(result.status, 'rate_limited');
    assert.equal(result.gapReason, 'provider_cooldown');
    assert.match(result.detail, /cirrussearch-too-busy-error/);
    assert.equal(cooldowns.getState('wikimedia_commons'), 'open');
  });
});

describe('WikivoyagePlacesAdapter & NominatimGeocoderAdapter', () => {
  it('returns identity_only attraction candidates with zero prices from Wikivoyage', async () => {
    const mockFetch: FetchLike = async () =>
      jsonResponse({
        query: {
          search: [
            {
              pageid: 101,
              title: 'Lisbon/Alfama',
              snippet: 'Historic hillside district with <span class="searchmatch">fado</span> houses and narrow lanes.',
            },
            {
              pageid: 102,
              title: 'Lisbon/Belém',
              snippet: 'Monastery, riverfront tower, and pastelarias.',
            },
          ],
        },
      });

    const adapter = new WikivoyagePlacesAdapter({
      fetchFn: mockFetch,
      isRefreshPaused: () => false,
    });

    const res = await adapter.discoverPlaces({ city: 'Lisbon', category: 'district', limit: 5 });
    assert.equal(res.status, 'ok');
    assert.equal(res.candidates.length, 2);
    for (const c of res.candidates) {
      assert.equal(c.bookability, 'identity_only');
      assert.equal(c.priceCents, null);
      assert.ok(!c.snippet.includes('<span'));
      assert.match(c.sourceUrl, /^https:\/\/en\.wikivoyage\.org\/wiki\//);
    }
  });

  it('enforces >=1100ms polite rate limiter and descriptive User-Agent in NominatimGeocoderAdapter', async () => {
    let nowMs = 10_000;
    const sleeps: number[] = [];
    const seenAgents: string[] = [];

    const mockFetch: FetchLike = async (_input, init) => {
      const headers = new Headers(init?.headers);
      seenAgents.push(headers.get('user-agent') ?? '');
      return jsonResponse([
        {
          place_id: 555,
          osm_type: 'way',
          osm_id: 9991,
          lat: '38.7139',
          lon: '-9.1394',
          display_name: 'Hotel AlmaLusa, Baixa, Lisbon, Portugal',
        },
      ]);
    };

    const geocoder = new NominatimGeocoderAdapter({
      fetchFn: mockFetch,
      isRefreshPaused: () => false,
      nowFn: () => new Date(nowMs),
      sleepFn: async (ms) => {
        sleeps.push(ms);
        nowMs += ms;
      },
    });

    const r1 = await geocoder.geocodeAddress({ address: 'Praça do Município 21, Lisbon' });
    assert.equal(r1.status, 'ok');
    assert.equal(r1.data.lat, 38.7139);
    assert.equal(r1.data.lon, -9.1394);
    assert.equal(r1.data.bookability, 'identity_only');
    assert.equal(sleeps.length, 0);

    // Advance only 300ms -> rate limiter must wait >= 800ms to reach 1100ms spacing
    nowMs += 300;
    const r2 = await geocoder.geocodeAddress({ address: 'Rua Augusta 100, Lisbon' });
    assert.equal(r2.status, 'ok');
    assert.equal(sleeps.length, 1);
    assert.ok(sleeps[0]! >= 800);
    assert.ok(seenAgents.every((ua) => ua.includes('TripBuilderPort')));
  });
});

describe('Rail / Ground Schedule Adapters (Amtrak GTFS + DB transport.rest)', () => {
  it('provides open GTFS catalog metadata and flags DB transport.rest as hasSla=false with explicit price gap', async () => {
    const catalog = AmtrakMobilityCatalog.getFeeds();
    assert.ok(catalog.some((f) => f.providerId === 'amtrak_gtfs' && f.gtfsUrl.includes('amtrak.com')));
    assert.ok(catalog.some((f) => f.providerId === 'mobility_database'));

    const dbAdapter = new DbTransportRestScheduleAdapter({
      isRefreshPaused: () => false,
      fetchFn: async () =>
        jsonResponse({
          journeys: [
            {
              legs: [
                {
                  origin: { id: '8011160', name: 'Berlin Hbf' },
                  destination: { id: '8000261', name: 'München Hbf' },
                  departure: '2026-12-20T08:00:00+01:00',
                  arrival: '2026-12-20T12:15:00+01:00',
                  line: { name: 'ICE 505' },
                },
              ],
            },
          ],
        }),
    });

    assert.equal(dbAdapter.hasSla, false);
    assert.equal(dbAdapter.bookability, 'identity_only');

    const res = await dbAdapter.getScheduleDurations({
      fromStationId: '8011160',
      toStationId: '8000261',
      departureIso: '2026-12-20T08:00:00+01:00',
    });
    assert.equal(res.status, 'ok');
    assert.equal(res.hasSla, false);
    assert.equal(res.bookability, 'identity_only');
    assert.equal(res.schedules.length, 1);
    assert.equal(res.schedules[0]!.durationMinutes, 255);
    assert.equal(res.schedules[0]!.price, null);
    assert.equal(res.schedules[0]!.priceGap.gapReason, 'no_coverage');
  });
});

describe('Key-Gated Adapters (Fail-Closed portal_gated + Parsed Guardrails)', () => {
  it('Travelpayouts fails closed with portal_gated when key unset, and strictly tags parsed leads as cached + indicative_lead', async () => {
    let calls = 0;
    const unconfigured = new TravelpayoutsFlightsAdapter({
      env: {},
      fetchFn: async () => {
        calls += 1;
        return jsonResponse({});
      },
      isRefreshPaused: () => false,
    });
    assert.equal(unconfigured.isConfigured(), false);
    const gap = await unconfigured.searchIndicativeLeads({
      originIata: 'IAD',
      destinationIata: 'LIS',
      departDate: '2027-06-10',
    });
    assert.equal(gap.status, 'gap');
    assert.equal(gap.gapReason, 'portal_gated');
    assert.equal(calls, 0);

    let seenToken: string | null = null;
    const configured = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      isRefreshPaused: () => false,
      fetchFn: async (_input, init) => {
        calls += 1;
        seenToken = new Headers(init?.headers).get('x-access-token');
        return jsonResponse({
          success: true,
          currency: 'usd',
          data: [
            {
              origin: 'IAD',
              destination: 'LIS',
              airline: 'TP',
              flight_number: '232',
              departure_at: '2027-06-10T18:00:00-04:00',
              return_at: '2027-06-20T12:00:00+01:00',
              transfers: 0,
              price: 684,
              link: '/search/IAD1006LIS20061',
            },
          ],
        });
      },
    });

    const leads = await configured.searchIndicativeLeads({
      originIata: 'IAD',
      destinationIata: 'LIS',
      departDate: '2027-06-10',
      returnDate: '2027-06-20',
    });
    assert.equal(leads.status, 'ok');
    assert.equal(seenToken, 'tp-test-token');
    assert.equal(leads.rows.length, 1);
    const row = leads.rows[0]!;
    assert.equal(row.valueCents, 68400);
    assert.equal(row.matchGranularity, 'exact_date');
    assert.equal(row.truthStatus, 'cached');
    assert.equal(row.bookability, 'indicative_lead');
    assert.equal(row.quarantinedFromBookableTotals, true);
  });

  it('Travelpayouts falls back to YYYY-MM month window and picks closest date lead', async () => {
    const seenUrls: string[] = [];
    const adapter = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      isRefreshPaused: () => false,
      fetchFn: async (input) => {
        const url = String(input);
        seenUrls.push(url);
        if (url.includes('departure_at=2027-06-03')) {
          return jsonResponse({ success: true, currency: 'usd', data: [] });
        }
        return jsonResponse({
          success: true,
          currency: 'usd',
          data: [
            {
              origin: 'JFK',
              destination: 'LHR',
              airline: 'VS',
              departure_at: '2027-06-22T20:00:00Z',
              return_at: '2027-06-29T10:00:00Z',
              transfers: 0,
              price: 410,
              link: '/search/JFK2206LHR29061',
            },
            {
              origin: 'JFK',
              destination: 'LHR',
              airline: 'EI',
              departure_at: '2027-06-05T18:00:00Z',
              return_at: '2027-06-15T12:00:00Z',
              transfers: 1,
              price: 455,
              link: '/search/JFK0506LHR15061',
            },
          ],
        });
      },
    });

    const res = await adapter.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'LHR',
      departDate: '2027-06-03',
      returnDate: '2027-06-13',
    });
    assert.equal(res.status, 'ok');
    assert.equal(seenUrls.length, 2);
    assert.match(seenUrls[0]!, /departure_at=2027-06-03&.*return_at=2027-06-13/);
    assert.match(seenUrls[1]!, /departure_at=2027-06&.*return_at=2027-06/);
    assert.equal(res.rows[0]!.matchGranularity, 'month_window');
    assert.equal(res.rows[0]!.airline, 'EI');
    assert.equal(res.rows[0]!.valueCents, 45500);
    assert.equal(res.rows[0]!.truthStatus, 'cached');
    assert.equal(res.rows[0]!.bookability, 'indicative_lead');
    assert.equal(res.rows[0]!.quarantinedFromBookableTotals, true);
  });

  it('Travelpayouts falls back to parallel split one-way legs and sums fares when roundtrip month returns empty', async () => {
    const adapter = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      isRefreshPaused: () => false,
      fetchFn: async (input) => {
        const u = new URL(String(input));
        const hasReturn = u.searchParams.has('return_at');
        if (hasReturn) {
          return jsonResponse({ success: true, currency: 'usd', data: [] });
        }
        const orig = u.searchParams.get('origin');
        const dest = u.searchParams.get('destination');
        if (orig === 'JFK' && dest === 'LIS') {
          return jsonResponse({
            success: true,
            currency: 'usd',
            data: [
              {
                origin: 'JFK',
                destination: 'LIS',
                airline: 'TP',
                departure_at: '2027-06-03T19:00:00Z',
                transfers: 0,
                price: 310,
                link: '/search/JFK0306LIS1',
              },
            ],
          });
        }
        if (orig === 'LIS' && dest === 'JFK') {
          return jsonResponse({
            success: true,
            currency: 'usd',
            data: [
              {
                origin: 'LIS',
                destination: 'JFK',
                airline: 'DL',
                departure_at: '2027-06-13T11:00:00Z',
                transfers: 1,
                price: 340,
                link: '/search/LIS1306JFK1',
              },
            ],
          });
        }
        return jsonResponse({ success: true, currency: 'usd', data: [] });
      },
    });

    const res = await adapter.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'LIS',
      departDate: '2027-06-03',
      returnDate: '2027-06-13',
    });
    assert.equal(res.status, 'ok');
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0]!.matchGranularity, 'split_one_way');
    assert.equal(res.rows[0]!.valueCents, 65000);
    assert.equal(res.rows[0]!.airline, 'TP/DL');
    assert.equal(res.rows[0]!.transfers, 1);
    assert.equal(res.rows[0]!.truthStatus, 'cached');
    assert.equal(res.rows[0]!.bookability, 'indicative_lead');
  });

  it('Travelpayouts fails closed immediately on 401 and 429 without fallback calls', async () => {
    let authCalls = 0;
    const authFail = new TravelpayoutsFlightsAdapter({
      apiToken: 'bad-token',
      isRefreshPaused: () => false,
      fetchFn: async () => {
        authCalls += 1;
        return new Response('Unauthorized', { status: 401 });
      },
    });
    const r401 = await authFail.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'LHR',
      departDate: '2027-06-03',
      returnDate: '2027-06-13',
    });
    assert.equal(r401.status, 'gap');
    assert.equal(r401.gapReason, 'portal_gated');
    assert.equal(authCalls, 1);

    let limitCalls = 0;
    const rateLimited = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      isRefreshPaused: () => false,
      fetchFn: async () => {
        limitCalls += 1;
        return new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '45' } });
      },
    });
    const r429 = await rateLimited.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'LHR',
      departDate: '2027-06-03',
      returnDate: '2027-06-13',
    });
    assert.equal(r429.status, 'rate_limited');
    assert.equal(r429.retryAfterSeconds, 45);
    assert.equal(limitCalls, 1);
  });

  it('Travelpayouts filters inverted split_one_way dates and records parallel 429 once', async () => {
    // 1. Chronological filter: skip June 2 return when outbound is June 15; pair with June 18 return
    const chronoAdapter = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      isRefreshPaused: () => false,
      fetchFn: async (input) => {
        const u = new URL(String(input));
        if (u.searchParams.has('return_at')) {
          return jsonResponse({ success: true, currency: 'usd', data: [] });
        }
        const orig = u.searchParams.get('origin');
        if (orig === 'JFK') {
          return jsonResponse({
            success: true,
            currency: 'usd',
            data: [
              { origin: 'JFK', destination: 'CDG', airline: 'AF', departure_at: '2027-06-15T18:00:00Z', price: 320, link: '/search/out' },
            ],
          });
        }
        return jsonResponse({
          success: true,
          currency: 'usd',
          data: [
            { origin: 'CDG', destination: 'JFK', airline: 'DL', departure_at: '2027-06-02T10:00:00Z', price: 250, link: '/search/bad' },
            { origin: 'CDG', destination: 'JFK', airline: 'DL', departure_at: '2027-06-18T12:00:00Z', price: 360, link: '/search/ok' },
          ],
        });
      },
    });
    const chronoRes = await chronoAdapter.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'CDG',
      departDate: '2027-06-15',
      returnDate: '2027-06-18',
    });
    assert.equal(chronoRes.status, 'ok');
    assert.equal(chronoRes.rows[0]!.valueCents, 68000);
    assert.equal(chronoRes.rows[0]!.returnAt, '2027-06-18T12:00:00Z');

    // 2. Parallel split_one_way 429 on second leg wins over gap on first leg and counts 429 only once
    const cooldowns = new ProviderCooldownTracker();
    const parallel429 = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-test-token',
      cooldowns,
      isRefreshPaused: () => false,
      fetchFn: async (input) => {
        const u = new URL(String(input));
        if (u.searchParams.has('return_at')) {
          return jsonResponse({ success: true, currency: 'usd', data: [] });
        }
        if (u.searchParams.get('origin') === 'JFK') {
          return new Response('Bad Gateway', { status: 502 });
        }
        return new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '30' } });
      },
    });
    const pRes = await parallel429.searchIndicativeLeads({
      originIata: 'JFK',
      destinationIata: 'CDG',
      departDate: '2027-06-03',
      returnDate: '2027-06-13',
    });
    assert.equal(pRes.status, 'rate_limited');
    assert.equal(pRes.retryAfterSeconds, 30);
    assert.equal(cooldowns.getSnapshot('travelpayouts').consecutive429s, 1);
  });

  it('Ticketmaster fails closed when key unset, parses events, and emits named gap when priceRanges absent', async () => {
    const unconfigured = new TicketmasterEventsAdapter({ env: {}, isRefreshPaused: () => false });
    assert.equal(unconfigured.isConfigured(), false);
    const gated = await unconfigured.searchEvents({ city: 'Lisbon' });
    assert.equal(gated.status, 'gap');
    assert.equal(gated.gapReason, 'portal_gated');

    const sleeps: number[] = [];
    let tmNowMs = Date.parse('2026-12-15T12:00:00Z');
    const configured = new TicketmasterEventsAdapter({
      apiKey: 'tm-secret-key',
      isRefreshPaused: () => false,
      nowFn: () => new Date(tmNowMs),
      sleepFn: async (ms) => {
        sleeps.push(ms);
        tmNowMs += ms;
      },
      fetchFn: async (input) => {
        assert.match(String(input), /apikey=tm-secret-key/);
        return jsonResponse({
          _embedded: {
            events: [
              {
                id: 'tm-evt-1',
                name: 'Lisbon Symphony Night',
                url: 'https://www.ticketmaster.com/event/tm-evt-1',
                dates: { start: { localDate: '2027-06-12', localTime: '20:00:00' } },
                _embedded: { venues: [{ name: 'Coliseu dos Recreios', city: { name: 'Lisbon' } }] },
                priceRanges: [{ currency: 'EUR', min: 35, max: 95 }],
              },
              {
                id: 'tm-evt-2',
                name: 'Fado Festival Showcase',
                url: 'https://www.ticketmaster.com/event/tm-evt-2',
                dates: { start: { localDate: '2027-06-13' } },
                _embedded: { venues: [{ name: 'Teatro Tivoli', city: { name: 'Lisbon' } }] },
              },
            ],
          },
        });
      },
    });

    const res = await configured.searchEvents({ city: 'Lisbon' });
    assert.equal(res.status, 'ok');
    assert.equal(res.events.length, 2);
    // Secret key must never leak into provenance sourceUrl
    assert.ok(!res.sourceUrl.includes('tm-secret-key'));

    // Second live query 50ms later triggers 5 req/s spacing guard (>=150ms sleep)
    tmNowMs += 50;
    const res2 = await configured.searchEvents({ city: 'Porto' });
    assert.equal(res2.status, 'ok');
    assert.equal(sleeps.length, 1);
    assert.ok(sleeps[0]! >= 150);

    const priced = res.events[0]!;
    assert.equal(priced.id, 'tm-evt-1');
    assert.equal(priced.minCents, 3500);
    assert.equal(priced.maxCents, 9500);
    assert.equal(priced.priceGap, null);

    const unpriced = res.events[1]!;
    assert.equal(unpriced.id, 'tm-evt-2');
    assert.equal(unpriced.minCents, null);
    assert.equal(unpriced.priceGap?.status, 'gap');
    assert.equal(unpriced.priceGap?.gapReason, 'no_coverage');
  });

  it('Unsplash fails closed when key unset, enforces hotlinkOnly=true, localCacheAllowed=false, UTM attribution & downloadLocationUrl', async () => {
    const unconfigured = new UnsplashPhotoAdapter({ env: {}, isRefreshPaused: () => false });
    assert.equal(unconfigured.isConfigured(), false);
    const gated = await unconfigured.searchPhotos({ query: 'Lisbon tram' });
    assert.equal(gated.status, 'gap');
    assert.equal(gated.gapReason, 'portal_gated');

    const configured = new UnsplashPhotoAdapter({
      accessKey: 'unspl-test-key',
      isRefreshPaused: () => false,
      fetchFn: async (_input, init) => {
        assert.equal(new Headers(init?.headers).get('authorization'), 'Client-ID unspl-test-key');
        return jsonResponse({
          results: [
            {
              id: 'u-1',
              width: 4000,
              height: 2667,
              alt_description: 'Yellow tram in Lisbon',
              urls: {
                regular: 'https://images.unsplash.com/photo-1?w=1080',
                small: 'https://images.unsplash.com/photo-1?w=400',
              },
              links: {
                html: 'https://unsplash.com/photos/u-1',
                download_location: 'https://api.unsplash.com/photos/u-1/download',
              },
              user: {
                name: 'Maria Silva',
                links: { html: 'https://unsplash.com/@mariasilva' },
              },
            },
          ],
        });
      },
    });

    const res = await configured.searchPhotos({ query: 'Lisbon tram' });
    assert.equal(res.status, 'ok');
    assert.equal(res.candidates.length, 1);
    const p = res.candidates[0]!;
    assert.equal(p.hotlinkOnly, true);
    assert.equal(p.localCacheAllowed, false);
    assert.equal(p.neverUseAsBookingUrl, true);
    assert.equal(p.photographerName, 'Maria Silva');
    assert.match(p.photographerProfileUrl, /utm_source=tripbuilderport/);
    assert.match(p.photographerProfileUrl, /utm_medium=referral/);
    assert.equal(p.downloadLocationUrl, 'https://api.unsplash.com/photos/u-1/download');
  });
});

describe('TravelDataGovernor (Phase-2 6-Tool Read-Only Interface)', () => {
  function sampleRow(id: string, city: string, category: GovernorRow['category'] = 'flight'): GovernorRow {
    return {
      id,
      category,
      city,
      title: `Validated ${category} in ${city}`,
      source: 'Duffel',
      sourceUrl: `https://example.com/${id}`,
      fetchedAt: '2026-12-15T10:00:00Z',
      truthTier: 'cached',
      priceCents: category === 'place' || category === 'photo' ? null : 50000,
      currency: 'USD',
      bookability: category === 'flight' ? 'live_bookable' : 'identity_only',
      gaps: [],
    };
  }

  it('enforces REFRESH_PAUSED refusal, budget refusal, canonical dedup, negative cache, 429 hard stop, zero-price forum candidates & licensed photo manifest', async () => {
    let paused = true;
    let nowMs = Date.parse('2026-12-15T12:00:00Z');
    const cooldowns = new ProviderCooldownTracker({ nowFn: () => nowMs, randomFn: () => 0 });
    let providerCalls = 0;

    const handler: GovernorFetchHandler = async (scope) => {
      providerCalls += 1;
      if (scope.city === 'RateLimitCity') {
        return {
          kind: 'rate_limited',
          provider: scope.provider,
          retryAfterSeconds: 60,
          detail: 'HTTP 429 upstream',
        };
      }
      if (scope.city === 'EmptyCity') {
        return {
          kind: 'empty',
          provider: scope.provider,
          gapReason: 'no_coverage',
          detail: 'No rows found',
        };
      }
      return {
        kind: 'rows',
        provider: scope.provider,
        rows: [sampleRow(`row-${scope.city}-${scope.category}`, scope.city, scope.category)],
      };
    };

    const gov = new TravelDataGovernor({
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchHandler: handler,
      initialRows: [sampleRow('seed-1', 'Lisbon', 'flight')],
      adapters: [
        {
          providerId: 'frankfurter',
          category: 'fx',
          keyRequired: false,
          configured: true,
          commercialSafe: true,
          bookability: 'meta',
          hasSla: true,
        },
        {
          providerId: 'travelpayouts',
          category: 'flight',
          keyRequired: true,
          configured: false,
          commercialSafe: true,
          bookability: 'indicative_lead',
          hasSla: true,
        },
      ],
    });

    // Tool 1: searchCached -> 0 provider calls even while paused
    const cached = gov.searchCached({ city: 'Lisbon' });
    assert.equal(cached.rows.length, 1);
    assert.equal(cached.ledger.providerCalls, 0);
    assert.equal(providerCalls, 0);

    // Tool 2: refresh while REFRESH_PAUSED=true -> explicit REFUSED(REFRESH_PAUSED)
    const refusedPaused = await gov.refresh(
      { provider: 'frankfurter', city: 'Porto', category: 'place' },
      { maxCalls: 5, reason: 'unit test' },
    );
    assert.equal(refusedPaused.status, 'REFUSED');
    assert.equal(refusedPaused.refusalReason, 'REFRESH_PAUSED');
    assert.equal(providerCalls, 0);

    // Unpause for budget, dedup, negative cache, and 429 tests
    paused = false;

    // Budget refusal when maxCalls <= 0
    const refusedBudget = await gov.refresh(
      { provider: 'frankfurter', city: 'Porto', category: 'place' },
      { maxCalls: 0, reason: 'zero budget test' },
    );
    assert.equal(refusedBudget.status, 'REFUSED');
    assert.equal(refusedBudget.refusalReason, 'budget');
    assert.equal(providerCalls, 0);

    // Canonical query deduplication + in-flight coalescing
    const [rA, rB] = await Promise.all([
      gov.refresh(
        { provider: 'wikivoyage', city: 'Porto', category: 'place', params: { b: 2, a: 1 } },
        { maxCalls: 5, reason: 'coalesce-1' },
      ),
      gov.refresh(
        { provider: 'wikivoyage', city: 'Porto', category: 'place', params: { a: 1, b: 2 } },
        { maxCalls: 5, reason: 'coalesce-2' },
      ),
    ]);
    assert.equal(rA.status, 'DONE');
    assert.equal(rB.status, 'DONE');
    assert.equal(providerCalls, 1);

    // Repeat identical query -> cache hit, still 1 provider call
    const rC = await gov.refresh(
      { provider: 'wikivoyage', city: 'Porto', category: 'place', params: { a: 1, b: 2 } },
      { maxCalls: 5, reason: 'dedup-repeat' },
    );
    assert.equal(rC.status, 'DONE');
    assert.equal(providerCalls, 1);

    // Negative cache: EmptyCity fetches once, second attempt returns gap without calling provider
    const neg1 = await gov.refresh(
      { provider: 'wikivoyage', city: 'EmptyCity', category: 'place' },
      { maxCalls: 5, reason: 'neg-1' },
    );
    assert.equal(neg1.status, 'PARTIAL');
    assert.equal(providerCalls, 2);

    const neg2 = await gov.refresh(
      { provider: 'wikivoyage', city: 'EmptyCity', category: 'place' },
      { maxCalls: 5, reason: 'neg-2' },
    );
    assert.equal(neg2.status, 'PARTIAL');
    assert.equal(providerCalls, 2);

    // HTTP 429 hard stop -> REFUSED(429) + subsequent call blocked by cooldown
    const rl1 = await gov.refresh(
      { provider: 'duffel', city: 'RateLimitCity', category: 'flight' },
      { maxCalls: 5, reason: '429-test' },
    );
    assert.equal(rl1.status, 'REFUSED');
    assert.equal(rl1.refusalReason, '429');
    assert.equal(providerCalls, 3);

    const rl2 = await gov.refresh(
      { provider: 'duffel', city: 'Lisbon', category: 'flight' },
      { maxCalls: 5, reason: '429-cooldown-blocked' },
    );
    assert.equal(rl2.status, 'REFUSED');
    assert.equal(rl2.refusalReason, '429');
    assert.equal(providerCalls, 3);

    // Tool 3: getRows(ids)
    const fetchedRows = gov.getRows(['seed-1', 'row-Porto-place', 'missing-id']);
    assert.equal(fetchedRows.rows.length, 2);
    assert.deepEqual(fetchedRows.missingIds, ['missing-id']);

    // Tool 4: forumCandidates(city, category) -> strictly enforces zero prices
    gov.seedForumCandidates('Lisbon', [
      {
        id: 'fc-1',
        name: 'Alfama District',
        category: 'district',
        city: 'Lisbon',
        snippet: 'Historic quarter',
        source: 'Wikivoyage (CC-BY-SA)',
        sourceUrl: 'https://en.wikivoyage.org/wiki/Lisbon/Alfama',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
        bookability: 'identity_only',
        priceCents: null,
      },
      // Adversarial candidate attempting to sneak a price in -> must be rejected/stripped
      {
        id: 'fc-bad',
        name: 'Priced Forum Rumor',
        category: 'district',
        city: 'Lisbon',
        snippet: 'Someone said $40',
        source: 'Forum',
        sourceUrl: 'https://example.com/rumor',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
        bookability: 'identity_only',
        priceCents: 4000 as unknown as null,
      },
    ]);
    const forumRes = gov.forumCandidates('Lisbon', 'district');
    assert.equal(forumRes.candidates.length, 1);
    assert.equal(forumRes.candidates[0]!.id, 'fc-1');
    assert.equal(forumRes.candidates[0]!.priceCents, null);
    assert.equal(forumRes.rejectedPricedCount, 1);

    // Tool 5: photoCandidates(subject) -> licensed manifest only; rejects unattributed/AI/duplicates
    gov.seedPhotoCandidates('Acropolis', [
      {
        title: 'File:Acropolis Good.jpg',
        imageUrl: 'https://upload.wikimedia.org/good.jpg',
        thumbUrl: 'https://upload.wikimedia.org/good-thumb.jpg',
        license: 'CC BY 4.0',
        artist: 'Alice',
        attributionText: 'Alice (CC BY 4.0)',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Acropolis_Good.jpg',
        width: 2000,
        height: 1333,
        localCacheAllowed: true,
        neverUseAsBookingUrl: true,
        source: 'Wikimedia Commons',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
      // Duplicate imageUrl -> rejected
      {
        title: 'File:Acropolis Dup.jpg',
        imageUrl: 'https://upload.wikimedia.org/good.jpg',
        thumbUrl: 'https://upload.wikimedia.org/good-thumb.jpg',
        license: 'CC BY 4.0',
        artist: 'Alice',
        attributionText: 'Alice (CC BY 4.0)',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Acropolis_Dup.jpg',
        width: 2000,
        height: 1333,
        localCacheAllowed: true,
        neverUseAsBookingUrl: true,
        source: 'Wikimedia Commons',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
      // Unattributed -> rejected
      {
        title: 'File:Acropolis Unattributed.jpg',
        imageUrl: 'https://upload.wikimedia.org/no-artist.jpg',
        thumbUrl: 'https://upload.wikimedia.org/no-artist-thumb.jpg',
        license: 'CC BY 4.0',
        artist: '',
        attributionText: '',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Unattributed.jpg',
        width: 2000,
        height: 1333,
        localCacheAllowed: true,
        neverUseAsBookingUrl: true,
        source: 'Wikimedia Commons',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
      // AI-tagged -> rejected
      {
        title: 'File:Acropolis Stable Diffusion.jpg',
        imageUrl: 'https://upload.wikimedia.org/ai.jpg',
        thumbUrl: 'https://upload.wikimedia.org/ai-thumb.jpg',
        license: 'CC0',
        artist: 'Bot',
        attributionText: 'Bot (CC0)',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:AI.jpg',
        width: 2000,
        height: 1333,
        localCacheAllowed: true,
        neverUseAsBookingUrl: true,
        source: 'Wikimedia Commons',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
    ]);

    const photoRes = gov.photoCandidates('Acropolis');
    assert.equal(photoRes.candidates.length, 1);
    assert.equal(photoRes.rejectedCount, 3);
    assert.equal(photoRes.candidates[0]!.neverUseAsBookingUrl, true);

    // Tool 6: status()
    const st = gov.status();
    assert.equal(st.refreshPaused, false);
    assert.equal(st.ledger.providerCalls, 3);
    assert.ok(st.ledger.cacheHits >= 1);
    assert.ok(st.ledger.rateLimited.includes('duffel'));
    assert.equal(st.cooldowns['duffel']?.state, 'open');
    assert.equal(st.adapters.length, 2);
    assert.equal(st.adapters[0]!.keyRequired, false);
    assert.equal(st.adapters[1]!.bookability, 'indicative_lead');
  });
});

describe('Security & Resilience Audit Regressions', () => {
  it('enforces HTTPS + host allowlist (SSRF/exfil protection) across adapters and attaches default timeout signal', async () => {
    assert.throws(
      () => assertSafeHttpsBaseUrl('https://evil.example/api', ['api.unsplash.com'], 'Test'),
      /not in allowed host list/,
    );
    assert.throws(
      () => assertSafeHttpsBaseUrl('http://api.unsplash.com', ['api.unsplash.com'], 'Test'),
      /must use HTTPS/,
    );
    assert.throws(
      () =>
        assertSafeHttpsBaseUrl(
          'https://user:secret@api.unsplash.com',
          ['api.unsplash.com'],
          'Test',
        ),
      /embedded credentials/,
    );
    assert.equal(
      assertSafeHttpsBaseUrl('http://127.0.0.1:8080/mock/', ['api.unsplash.com'], 'Test'),
      'http://127.0.0.1:8080/mock',
    );

    // Every adapter rejects untrusted baseUrl hosts at construction time
    assert.throws(() => new FrankfurterFxAdapter({ baseUrl: 'https://attacker.tld/v1' }));
    assert.throws(() => new NasaPowerClimateAdapter({ baseUrl: 'https://attacker.tld/nasa' }));
    assert.throws(() => new OpenMeteoForecastAdapter({ baseUrl: 'https://attacker.tld/meteo' }));
    assert.throws(() => new WikimediaCommonsPhotoAdapter({ baseUrl: 'https://attacker.tld/w' }));
    assert.throws(() => new WikivoyagePlacesAdapter({ baseUrl: 'https://attacker.tld/w' }));
    assert.throws(() => new NominatimGeocoderAdapter({ baseUrl: 'https://attacker.tld/search' }));
    assert.throws(() => new DbTransportRestScheduleAdapter({ baseUrl: 'https://attacker.tld' }));
    assert.throws(() => new TravelpayoutsFlightsAdapter({ baseUrl: 'https://attacker.tld/v3' }));
    assert.throws(() => new TicketmasterEventsAdapter({ baseUrl: 'https://attacker.tld/tm' }));
    assert.throws(() => new UnsplashPhotoAdapter({ baseUrl: 'https://attacker.tld/unsplash' }));

    // withDefaultTimeout propagates caller abort and supplies a signal even when caller omits one
    const standalone = withDefaultTimeout(undefined, 5_000);
    assert.equal(standalone.aborted, false);
    const controller = new AbortController();
    const combined = withDefaultTimeout(controller.signal, 5_000);
    controller.abort(new Error('caller cancelled'));
    assert.equal(combined.aborted, true);

    // Verify adapter passes a timeout AbortSignal into fetch even without caller signal
    const seenSignals: Array<AbortSignal | null | undefined> = [];
    const fx = new FrankfurterFxAdapter({
      isRefreshPaused: () => false,
      fetchFn: async (_input, init) => {
        seenSignals.push(init?.signal);
        return jsonResponse({ amount: 1, base: 'USD', date: '2026-12-15', rates: { EUR: 0.92 } });
      },
    });
    const res = await fx.getLatestRates({ base: 'USD', symbols: ['EUR'] });
    assert.equal(res.status, 'ok');
    assert.ok(seenSignals[0] instanceof AbortSignal);
  });

  it('serializes concurrent Nominatim calls via SerialRateLimiter without spacing race', async () => {
    let nowMs = 50_000;
    const timestamps: number[] = [];
    const sleeps: number[] = [];

    const limiter = new SerialRateLimiter({
      minIntervalMs: 1_100,
      nowFn: () => nowMs,
      sleepFn: async (ms) => {
        await Promise.resolve();
        sleeps.push(ms);
        nowMs += ms;
      },
    });
    await Promise.all([
      limiter.waitTurn().then((t) => timestamps.push(t)),
      limiter.waitTurn().then((t) => timestamps.push(t)),
      limiter.waitTurn().then((t) => timestamps.push(t)),
    ]);
    assert.deepEqual(sleeps, [1_100, 1_100]);
    assert.equal(timestamps[1]! - timestamps[0]!, 1_100);
    assert.equal(timestamps[2]! - timestamps[1]!, 1_100);

    // Concurrent Nominatim geocoder calls also serialize cleanly
    let geoNowMs = 100_000;
    const geoCallTimes: number[] = [];
    const geocoder = new NominatimGeocoderAdapter({
      isRefreshPaused: () => false,
      nowFn: () => new Date(geoNowMs),
      sleepFn: async (ms) => {
        await Promise.resolve();
        geoNowMs += ms;
      },
      fetchFn: async () => {
        geoCallTimes.push(geoNowMs);
        return jsonResponse([
          { lat: '38.72', lon: '-9.14', display_name: 'Lisbon', osm_type: 'node', osm_id: 1 },
        ]);
      },
    });

    await Promise.all([
      geocoder.geocodeAddress({ address: 'Address One, Lisbon' }),
      geocoder.geocodeAddress({ address: 'Address Two, Lisbon' }),
    ]);
    assert.equal(geoCallTimes.length, 2);
    assert.ok(geoCallTimes[1]! - geoCallTimes[0]! >= 1_100);
  });

  it('normalizes providerKey across governor cooldown calls, routes empty-provenance to negativeCache, and enforces Unsplash UTM + hotlink-only in photoCandidates', async () => {
    let nowMs = Date.parse('2026-12-15T12:00:00Z');
    const cooldowns = new ProviderCooldownTracker({
      baseDelayMs: 1_000,
      maxDelayMs: 60_000,
      jitterRatio: 0,
      nowFn: () => nowMs,
      randomFn: () => 0,
    });
    let calls = 0;

    const gov = new TravelDataGovernor({
      cooldowns,
      isRefreshPaused: () => false,
      nowFn: () => new Date(nowMs),
      fetchHandler: async (scope) => {
        calls += 1;
        if (scope.city === 'BrokenProvenance') {
          return {
            kind: 'rows',
            provider: 'DIFFERENT_CASING_PROVIDER',
            rows: [
              {
                id: 'bad-row',
                category: 'flight',
                city: 'BrokenProvenance',
                title: 'Missing sourceUrl',
                source: '',
                sourceUrl: '',
                fetchedAt: '',
                truthTier: 'live',
                priceCents: 10000,
                currency: 'USD',
                bookability: 'live_bookable',
                gaps: [],
              },
            ],
          };
        }
        if (calls === 1) {
          // Deliberately return mismatched outcome.provider casing vs scope.provider
          return {
            kind: 'rate_limited',
            provider: 'DUFFEL_UPSTREAM',
            retryAfterSeconds: 5,
            detail: '429 rate limited',
          };
        }
        return {
          kind: 'rows',
          provider: 'DUFFEL_UPSTREAM',
          rows: [
            {
              id: 'recovered-1',
              category: 'flight',
              city: 'Lisbon',
              title: 'Recovered Flight',
              source: 'Duffel',
              sourceUrl: 'https://api.duffel.com/1',
              fetchedAt: new Date(nowMs).toISOString(),
              truthTier: 'live',
              priceCents: 45000,
              currency: 'USD',
              bookability: 'live_bookable',
              gaps: [],
            },
          ],
        };
      },
    });

    // 1. Trigger 429 with mixed-case scope.provider -> normalized key 'duffel' opens circuit
    const r429 = await gov.refresh(
      { provider: ' Duffel ', city: 'Lisbon', category: 'flight' },
      { maxCalls: 5, reason: 'case-norm-429' },
    );
    assert.equal(r429.status, 'REFUSED');
    assert.equal(r429.refusalReason, '429');
    assert.equal(cooldowns.getState('duffel'), 'open');

    // Same provider in uppercase is blocked while open
    const blocked = await gov.refresh(
      { provider: 'DUFFEL', city: 'Lisbon', category: 'flight' },
      { maxCalls: 5, reason: 'case-norm-blocked' },
    );
    assert.equal(blocked.status, 'REFUSED');
    assert.equal(blocked.refusalReason, '429');

    // Advance past 5s cooldown -> half-open probe succeeds and closes circuit cleanly (no deadlock!)
    nowMs += 6_000;
    const recovered = await gov.refresh(
      { provider: 'DUFFEL', city: 'Lisbon', category: 'flight' },
      { maxCalls: 5, reason: 'half-open-probe' },
    );
    assert.equal(recovered.status, 'DONE');
    assert.equal(recovered.rows.length, 1);
    assert.equal(cooldowns.getState('duffel'), 'closed');
    assert.equal(cooldowns.getSnapshot('duffel').probeInFlight, false);

    // 2. Empty/invalid-provenance rows go to negativeCache, NOT queryCache as DONE
    const invalid1 = await gov.refresh(
      { provider: 'wikivoyage', city: 'BrokenProvenance', category: 'flight' },
      { maxCalls: 5, reason: 'bad-prov-1' },
    );
    assert.equal(invalid1.status, 'PARTIAL');
    assert.equal(invalid1.rows.length, 0);
    const callsAfterInvalid1 = calls;

    const invalid2 = await gov.refresh(
      { provider: 'wikivoyage', city: 'BrokenProvenance', category: 'flight' },
      { maxCalls: 5, reason: 'bad-prov-2' },
    );
    assert.equal(invalid2.status, 'PARTIAL');
    assert.equal(invalid2.rows.length, 0);
    assert.equal(calls, callsAfterInvalid1); // served from negativeCache, not queryCache DONE!

    // 3. photoCandidates enforces Unsplash localCacheAllowed=false & required utm_source/utm_medium
    gov.seedPhotoCandidates('Lisbon Tram', [
      {
        title: 'Bad Unsplash localCacheAllowed=true',
        imageUrl: 'https://images.unsplash.com/u1',
        thumbUrl: 'https://images.unsplash.com/u1-s',
        license: 'Unsplash License',
        artist: 'Photographer A',
        attributionText: 'Photo by Photographer A',
        sourcePageUrl: 'https://unsplash.com/photos/u1?utm_source=tripbuilderport&utm_medium=referral',
        width: 1200,
        height: 800,
        localCacheAllowed: true,
        neverUseAsBookingUrl: true,
        source: 'Unsplash API',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
      {
        title: 'Bad Unsplash missing UTM',
        imageUrl: 'https://images.unsplash.com/u2',
        thumbUrl: 'https://images.unsplash.com/u2-s',
        license: 'Unsplash License',
        artist: 'Photographer B',
        attributionText: 'Photo by Photographer B',
        sourcePageUrl: 'https://unsplash.com/photos/u2',
        width: 1200,
        height: 800,
        localCacheAllowed: false,
        neverUseAsBookingUrl: true,
        source: 'Unsplash API',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
      {
        title: 'Valid Unsplash Hotlink + UTM',
        imageUrl: 'https://images.unsplash.com/u3',
        thumbUrl: 'https://images.unsplash.com/u3-s',
        license: 'Unsplash License',
        artist: 'Photographer C',
        attributionText: 'Photo by Photographer C',
        sourcePageUrl: 'https://unsplash.com/photos/u3?utm_source=tripbuilderport&utm_medium=referral',
        width: 1200,
        height: 800,
        localCacheAllowed: false,
        neverUseAsBookingUrl: true,
        source: 'Unsplash API',
        fetchedAt: '2026-12-15T10:00:00Z',
        truthTier: 'cached',
      },
    ]);

    const photoCheck = gov.photoCandidates('Lisbon Tram');
    assert.equal(photoCheck.candidates.length, 1);
    assert.equal(photoCheck.rejectedCount, 2);
    assert.equal(photoCheck.candidates[0]!.title, 'Valid Unsplash Hotlink + UTM');
  });

  it('rejects underscored non-photo/AI filenames and non-HTTPS thumbUrls in photo adapters', async () => {
    const commons = new WikimediaCommonsPhotoAdapter({
      isRefreshPaused: () => false,
      fetchFn: async () =>
        jsonResponse({
          query: {
            pages: {
              '1': {
                title: 'File:Athens_locator_map.png',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/map.png',
                    thumburl: 'https://upload.wikimedia.org/map-t.png',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Athens_locator_map.png',
                    width: 1200,
                    height: 800,
                    mime: 'image/png',
                    extmetadata: { LicenseShortName: { value: 'CC0' }, Artist: { value: 'MapBot' } },
                  },
                ],
              },
              '2': {
                title: 'File:City_logo.png',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/logo.png',
                    thumburl: 'https://upload.wikimedia.org/logo-t.png',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:City_logo.png',
                    width: 1200,
                    height: 800,
                    mime: 'image/png',
                    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, Artist: { value: 'Org' } },
                  },
                ],
              },
              '3': {
                title: 'File:Acropolis_ai_generated.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/ai.jpg',
                    thumburl: 'https://upload.wikimedia.org/ai-t.jpg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acropolis_ai_generated.jpg',
                    width: 1200,
                    height: 800,
                    mime: 'image/jpeg',
                    extmetadata: { LicenseShortName: { value: 'CC0' }, Artist: { value: 'Gen' } },
                  },
                ],
              },
              '4': {
                title: 'File:Acropolis_HttpThumb.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/real.jpg',
                    thumburl: 'http://insecure.example/real-thumb.jpg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acropolis_HttpThumb.jpg',
                    width: 1200,
                    height: 800,
                    mime: 'image/jpeg',
                    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, Artist: { value: 'Real' } },
                  },
                ],
              },
            },
          },
        }),
    });

    const commonsRes = await commons.searchPhotos({ query: 'Athens' });
    assert.equal(commonsRes.status, 'gap');
    assert.equal(commonsRes.rejectedCount, 4);

    const unsplash = new UnsplashPhotoAdapter({
      accessKey: 'unspl-key',
      isRefreshPaused: () => false,
      fetchFn: async () =>
        jsonResponse({
          results: [
            {
              id: 'bad-thumb',
              width: 1200,
              height: 800,
              alt_description: 'Lisbon view',
              urls: {
                regular: 'https://images.unsplash.com/valid',
                small: 'http://insecure.example/thumb',
              },
              links: {
                html: 'https://unsplash.com/photos/bad-thumb',
                download_location: 'https://api.unsplash.com/photos/bad-thumb/download',
              },
              user: { name: 'Ana', links: { html: 'https://unsplash.com/@ana' } },
            },
          ],
        }),
    });
    const unsplashRes = await unsplash.searchPhotos({ query: 'Lisbon' });
    assert.equal(unsplashRes.status, 'gap');
    assert.equal(unsplashRes.gapReason, 'no_coverage');
  });

  it('includes endDateTime in Ticketmaster cacheKey and preserves stale cache during REFRESH_PAUSED/cooldown across adapters', async () => {
    let nowMs = Date.parse('2026-12-15T12:00:00Z');
    let paused = false;

    // 1. Ticketmaster endDateTime cache separation + stale fallback when paused
    let tmCalls = 0;
    const tm = new TicketmasterEventsAdapter({
      apiKey: 'tm-key',
      ttlMs: 10_000,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      sleepFn: async (ms) => {
        nowMs += ms;
      },
      fetchFn: async () => {
        tmCalls += 1;
        return jsonResponse({
          _embedded: {
            events: [
              {
                id: `evt-${tmCalls}`,
                name: `Event ${tmCalls}`,
                url: `https://www.ticketmaster.com/event/evt-${tmCalls}`,
                dates: { start: { localDate: '2027-06-15' } },
              },
            ],
          },
        });
      },
    });

    const tm1 = await tm.searchEvents({
      city: 'Lisbon',
      startDateTime: '2027-06-01T00:00:00Z',
      endDateTime: '2027-06-10T23:59:59Z',
    });
    const tm2 = await tm.searchEvents({
      city: 'Lisbon',
      startDateTime: '2027-06-01T00:00:00Z',
      endDateTime: '2027-06-20T23:59:59Z',
    });
    assert.equal(tm1.status, 'ok');
    assert.equal(tm2.status, 'ok');
    assert.equal(tmCalls, 2); // distinct endDateTime MUST NOT hit same cache entry

    // Expire TTL and pause -> preserves stale cache with truthTier='stale'
    nowMs += 20_000;
    paused = true;
    const tmStale = await tm.searchEvents({
      city: 'Lisbon',
      startDateTime: '2027-06-01T00:00:00Z',
      endDateTime: '2027-06-10T23:59:59Z',
    });
    assert.equal(tmStale.status, 'ok');
    assert.equal(tmStale.events[0]!.truthTier, 'stale');
    assert.equal(tmCalls, 2);

    // 2. Travelpayouts, Unsplash, NASA POWER, Open-Meteo, and DB transport.rest stale fallback on cooldown/pause
    paused = false;
    const cooldowns = new ProviderCooldownTracker({ nowFn: () => nowMs, randomFn: () => 0 });

    const tp = new TravelpayoutsFlightsAdapter({
      apiToken: 'tp-tok',
      ttlMs: 5_000,
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchFn: async () =>
        jsonResponse({
          currency: 'USD',
          data: [{ origin: 'IAD', destination: 'LIS', airline: 'TP', departure_at: '2027-06-10', price: 500 }],
        }),
    });
    const unspl = new UnsplashPhotoAdapter({
      accessKey: 'u-key',
      ttlMs: 5_000,
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchFn: async () =>
        jsonResponse({
          results: [
            {
              id: 'p1',
              width: 1200,
              height: 800,
              urls: { regular: 'https://images.unsplash.com/p1', small: 'https://images.unsplash.com/p1-s' },
              links: { html: 'https://unsplash.com/photos/p1', download_location: 'https://api.unsplash.com/p1/dl' },
              user: { name: 'Joao', links: { html: 'https://unsplash.com/@joao' } },
            },
          ],
        }),
    });
    const nasa = new NasaPowerClimateAdapter({
      ttlMs: 5_000,
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchFn: async () =>
        jsonResponse({ properties: { parameter: { T2M_MAX: { JAN: 15, ANN: 20 } } } }),
    });
    const meteo = new OpenMeteoForecastAdapter({
      commercialMode: true,
      apiKey: 'om-key',
      ttlMs: 5_000,
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchFn: async () =>
        jsonResponse({ daily: { time: ['2027-06-10'], temperature_2m_max: [24], temperature_2m_min: [15], precipitation_sum: [0] } }),
    });
    const dbRail = new DbTransportRestScheduleAdapter({
      ttlMs: 5_000,
      cooldowns,
      isRefreshPaused: () => paused,
      nowFn: () => new Date(nowMs),
      fetchFn: async () =>
        jsonResponse({
          journeys: [
            {
              legs: [
                {
                  origin: { name: 'Berlin' },
                  destination: { name: 'Munich' },
                  departure: '2027-06-10T08:00:00Z',
                  arrival: '2027-06-10T12:00:00Z',
                },
              ],
            },
          ],
        }),
    });

    // Seed caches while unpaused
    assert.equal((await tp.searchIndicativeLeads({ originIata: 'IAD', destinationIata: 'LIS', departDate: '2027-06-10' })).status, 'ok');
    assert.equal((await unspl.searchPhotos({ query: 'Lisbon' })).status, 'ok');
    assert.equal((await nasa.getClimatology({ lat: 38.72, lon: -9.14 })).status, 'ok');
    assert.equal((await meteo.getForecast({ lat: 38.72, lon: -9.14 })).status, 'ok');
    assert.equal((await dbRail.getScheduleDurations({ fromStationId: '1', toStationId: '2' })).status, 'ok');

    // Expire TTL and place all providers into 429 cooldown
    nowMs += 10_000;
    cooldowns.recordRateLimit('travelpayouts', 60);
    cooldowns.recordRateLimit('unsplash', 60);
    cooldowns.recordRateLimit('nasa_power', 60);
    cooldowns.recordRateLimit('open_meteo', 60);
    cooldowns.recordRateLimit('db_transport_rest', 60);

    const tpStale = await tp.searchIndicativeLeads({ originIata: 'IAD', destinationIata: 'LIS', departDate: '2027-06-10' });
    assert.equal(tpStale.status, 'ok');
    assert.equal(tpStale.rows[0]!.truthStatus, 'stale');

    const unsplStale = await unspl.searchPhotos({ query: 'Lisbon' });
    assert.equal(unsplStale.status, 'ok');
    assert.equal(unsplStale.candidates[0]!.truthTier, 'stale');

    const nasaStale = await nasa.getClimatology({ lat: 38.72, lon: -9.14 });
    assert.equal(nasaStale.status, 'ok');
    assert.equal(nasaStale.data.truthTier, 'stale');

    const meteoStale = await meteo.getForecast({ lat: 38.72, lon: -9.14 });
    assert.equal(meteoStale.status, 'ok');
    assert.equal(meteoStale.data.truthTier, 'stale');

    const railStale = await dbRail.getScheduleDurations({ fromStationId: '1', toStationId: '2' });
    assert.equal(railStale.status, 'ok');
    assert.equal(railStale.schedules[0]!.truthTier, 'stale');
  });
});
