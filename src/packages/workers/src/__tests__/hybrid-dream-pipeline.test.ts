import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDreamIntent,
  parseDreamIntentDeterministic,
  LiteApiHotelsAdapter,
  AllowlistDealScout,
  DEFAULT_ALLOWLIST_SOURCES,
  isUrlAllowedForScout,
  parseRssDealItems,
} from '../index.js';

test('parseDreamIntentDeterministic extracts cities, nights, travelers, origin, and vibe', () => {
  const res = parseDreamIntentDeterministic(
    '10 nights in Lisbon and Athens from JFK for 2 travelers in June, slow food and coast',
  );
  assert.equal(res.parserMode, 'deterministic_fallback');
  assert.equal(res.originHint, 'JFK');
  assert.deepEqual([...res.targetCities], ['Lisbon', 'Athens']);
  assert.equal(res.nightsHint, 10);
  assert.equal(res.travelersHint, 2);
  assert.equal(res.paceHint, 'slow_deep');
  assert.equal(res.focusHint, 'food_culture');
  assert.ok(res.monthHints.includes('June'));
});

test('parseDreamIntent uses lightweight Gemini Flash-Lite when enabled and falls back on error', async () => {
  // 1. Mocked Gemini Flash-Lite JSON response
  const okRes = await parseDreamIntent('12 days in Porto and Madrid for a couple on a budget', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      originHint: 'BOS',
                      targetCities: ['Porto', 'Madrid'],
                      targetRegions: ['Europe'],
                      nightsHint: 12,
                      travelersHint: 2,
                      paceHint: 'balanced',
                      budgetHint: 'value',
                      transitHint: 'moderate',
                      focusHint: 'food_culture',
                      monthHints: ['September'],
                      keywords: ['budget', 'food'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
  });
  assert.equal(okRes.parserMode, 'llm_flash_lite');
  assert.equal(okRes.modelUsed, 'gemini-2.5-flash-lite');
  assert.deepEqual([...okRes.targetCities], ['Porto', 'Madrid']);
  assert.equal(okRes.budgetHint, 'value');

  // 2. Graceful fallback on HTTP 429
  const fallbackRes = await parseDreamIntent('7 nights in Lisbon for 2', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    fetchFn: async () => new Response('rate limited', { status: 429 }),
  });
  assert.equal(fallbackRes.parserMode, 'deterministic_fallback');
  assert.match(fallbackRes.fallbackReason ?? '', /429/);
  assert.deepEqual([...fallbackRes.targetCities], ['Lisbon']);
});

test('LiteApiHotelsAdapter enforces REFRESH_PAUSED, missing key, 429 cooldown, and live rate parsing', async () => {
  // Paused -> honest gap
  const pausedAdapter = new LiteApiHotelsAdapter({
    apiKey: 'test-key',
    isRefreshPaused: () => true,
  });
  const pausedRes = await pausedAdapter.searchRates({
    cityName: 'Lisbon',
    countryCode: 'PT',
    checkin: '2027-06-03',
    checkout: '2027-06-07',
  });
  assert.equal(pausedRes.status, 'gap');
  assert.equal(pausedRes.gapReason, 'portal_gated');

  // Active mocked live search -> parses retail total + payable-at-property fees + caches
  let fetchCalls = 0;
  const liveAdapter = new LiteApiHotelsAdapter({
    apiKey: 'test-key',
    isRefreshPaused: () => false,
    fetchFn: async () => {
      fetchCalls++;
      return new Response(
        JSON.stringify({
          data: [
            {
              hotelId: 'htl-lis-1',
              hotelName: 'AlmaLusa Baixa/Chiado',
              expiresAt: '2026-12-15T22:00:00Z',
              roomTypes: [
                {
                  rates: [
                    {
                      retailRate: {
                        total: [{ amount: 940.5, currency: 'USD' }],
                        taxesAndFees: [{ included: false, amount: 24 }],
                      },
                      cancellationPolicies: { refundableTag: 'RFN' },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });

  const r1 = await liveAdapter.searchRates({
    cityName: 'Lisbon',
    countryCode: 'PT',
    checkin: '2027-06-03',
    checkout: '2027-06-07',
  });
  assert.equal(r1.status, 'ok');
  assert.equal(r1.cached, false);
  assert.equal(r1.offers.length, 1);
  assert.equal(r1.offers[0]?.totalAmount, 940.5);
  assert.equal(r1.offers[0]?.payableAtPropertyUsd, 24);
  assert.equal(r1.offers[0]?.refundable, true);
  assert.equal(r1.offers[0]?.truthTier, 'live');

  // Second call hits cache (zero additional fetch calls)
  const r2 = await liveAdapter.searchRates({
    cityName: 'Lisbon',
    countryCode: 'PT',
    checkin: '2027-06-03',
    checkout: '2027-06-07',
  });
  assert.equal(r2.status, 'ok');
  assert.equal(r2.cached, true);
  assert.equal(fetchCalls, 1);
});

test('AllowlistDealScout blocks prohibited OTA/Google hosts and parses allowlisted RSS as indicative_lead', async () => {
  const allowedHosts = new Set(DEFAULT_ALLOWLIST_SOURCES.map((s) => s.host));
  assert.equal(isUrlAllowedForScout('https://www.google.com/travel/flights', allowedHosts).ok, false);
  assert.equal(isUrlAllowedForScout('https://www.booking.com/hotel/pt/lisbon.html', allowedHosts).ok, false);
  assert.equal(isUrlAllowedForScout('https://www.theflightdeal.com/feed/', allowedHosts).ok, true);

  const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
    <rss><channel>
      <item>
        <title><![CDATA[New York to Lisbon – $468: Roundtrip (Including all Taxes)]]></title>
        <link>https://www.theflightdeal.com/2026/12/15/jfk-lisbon-468/</link>
        <pubDate>Tue, 15 Dec 2026 14:00:00 +0000</pubDate>
        <description><![CDATA[Great summer fare to Lisbon, Portugal on TAP.]]></description>
      </item>
    </channel></rss>`;

  const leads = parseRssDealItems(
    sampleRss,
    DEFAULT_ALLOWLIST_SOURCES[0]!,
    ['Lisbon', 'Athens'],
    '2026-12-15T20:45:00Z',
  );
  assert.equal(leads.length, 1);
  assert.equal(leads[0]?.inferredPriceUsd, 468);
  assert.deepEqual([...(leads[0]?.matchedCities ?? [])], ['Lisbon']);
  assert.equal(leads[0]?.truthTier, 'cached');
  assert.equal(leads[0]?.bookability, 'indicative_lead');

  const scout = new AllowlistDealScout({
    isRefreshPaused: () => false,
    fetchFn: async () => new Response(sampleRss, { status: 200 }),
  });
  const res = await scout.fetchFeed('the-flight-deal-rss', ['Lisbon']);
  assert.equal(res.status, 'ok');
  assert.equal(res.leads.length, 1);
});
