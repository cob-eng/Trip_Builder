import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDreamIntentCache,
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

test('parseDreamIntent uses thinkingConfig minimization, responseSchema, filters thought parts, and falls back cleanly', async () => {
  // 1. Mocked Gemini 4 Hydrogen response with thought:true part that must be excluded
  let capturedBody: Record<string, unknown> | undefined;
  const okRes = await parseDreamIntent('12 days in Porto and Madrid for a couple on a budget', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    fetchFn: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  { thought: true, text: 'Internal reasoning that is not valid JSON' },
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
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 64, thoughtsTokenCount: 12 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  assert.equal(okRes.parserMode, 'llm_flash_lite');
  assert.equal(okRes.modelUsed, 'gemini-4-hydrogen');
  assert.deepEqual([...okRes.targetCities], ['Porto', 'Madrid']);
  assert.equal(okRes.budgetHint, 'value');

  const genCfg = capturedBody?.generationConfig as Record<string, unknown>;
  assert.equal(genCfg.maxOutputTokens, 1024);
  assert.equal(genCfg.responseMimeType, 'application/json');
  assert.ok(genCfg.responseSchema && typeof genCfg.responseSchema === 'object');
  assert.deepEqual(genCfg.thinkingConfig, { thinkingLevel: 'LOW', includeThoughts: false });

  // 2. Gemini 2.5 models send thinkingBudget: 0 (not thinkingLevel)
  let captured25: Record<string, unknown> | undefined;
  const res25 = await parseDreamIntent('7 nights in Lisbon', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    model: 'gemini-2.5-flash-lite',
    fetchFn: async (_url, init) => {
      captured25 = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: JSON.stringify({ targetCities: ['Lisbon'], nightsHint: 7 }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  assert.equal(res25.parserMode, 'llm_flash_lite');
  assert.deepEqual((captured25?.generationConfig as Record<string, unknown>).thinkingConfig, {
    thinkingBudget: 0,
    includeThoughts: false,
  });

  // 3. Gemini 3.x sends MINIMAL and self-heals once if HTTP 400 rejects MINIMAL -> retries with LOW
  const attemptedLevels: unknown[] = [];
  const healedRes = await parseDreamIntent('10 nights in Athens', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    model: 'gemini-3.1-flash-lite',
    fetchFn: async (_url, init) => {
      const b = JSON.parse(String(init?.body ?? '{}')) as {
        generationConfig?: { thinkingConfig?: { thinkingLevel?: string } };
      };
      attemptedLevels.push(b.generationConfig?.thinkingConfig?.thinkingLevel);
      if (attemptedLevels.length === 1) {
        return new Response('thinkingLevel MINIMAL is not supported for this model', { status: 400 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: JSON.stringify({ targetCities: ['Athens'], nightsHint: 10 }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  assert.deepEqual(attemptedLevels, ['MINIMAL', 'LOW']);
  assert.equal(healedRes.parserMode, 'llm_flash_lite');
  assert.deepEqual([...healedRes.targetCities], ['Athens']);

  // 4. Graceful fallback on HTTP 429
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

test('parseDreamIntent reuses 10m in-memory prompt cache on repeat solves without re-calling LLM', async () => {
  clearDreamIntentCache();
  let calls = 0;
  const fetchFn = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    originHint: 'IAD',
                    targetCities: ['London', 'Paris'],
                    targetRegions: ['Europe'],
                    nightsHint: 10,
                    travelersHint: 2,
                    paceHint: 'balanced',
                    budgetHint: 'mid_sweet_spot',
                    transitHint: 'moderate',
                    focusHint: 'food_culture',
                    monthHints: ['June'],
                    keywords: ['food', 'museums'],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const r1 = await parseDreamIntent('10 days in London and Paris with great food', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    fetchFn,
  });
  const r2 = await parseDreamIntent('10 days in London and Paris with great food', {
    llmEnabled: true,
    apiKey: 'test-key-not-real',
    fetchFn,
  });
  assert.equal(calls, 1);
  assert.equal(r1.parserMode, 'llm_flash_lite');
  assert.equal(r2.parserMode, 'llm_flash_lite');
  assert.deepEqual([...r2.targetCities], ['London', 'Paris']);
  clearDreamIntentCache();
});
