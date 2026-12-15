#!/usr/bin/env node
/**
 * Bounded 4-call max, zero-key, read-only live smoke test for TripBuilderPort free API adapters.
 * Calls (1 each, strictly read-only, descriptive User-Agent, zero scraping, zero keys):
 *   1. Frankfurter ECB FX: USD -> EUR, JPY, GBP
 *   2. NASA POWER Climatology: Lisbon (38.72, -9.14)
 *   3. Wikimedia Commons Action API: "Acropolis Athens" open-licensed real photos
 *   4. Wikivoyage MediaWiki API: "Lisbon" identity-only discovery (0 prices)
 */

import {
  FrankfurterFxAdapter,
  NasaPowerClimateAdapter,
  WikimediaCommonsPhotoAdapter,
  WikivoyagePlacesAdapter,
} from '../packages/workers/dist/index.js';

const USER_AGENT =
  'TripBuilderPort/1.0-smoke (read-only 4-call verification; https://github.com/tripbuilderport)';
const MAX_CALLS = 4;
let callCount = 0;

/** @type {typeof globalThis.fetch} */
async function boundedFetch(input, init) {
  callCount += 1;
  if (callCount > MAX_CALLS) {
    throw new Error(`Hard cap exceeded: smoke_free_apis.mjs allows at most ${MAX_CALLS} calls.`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    return await globalThis.fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function timed(fn) {
  const start = performance.now();
  const result = await fn();
  const latencyMs = Math.round(performance.now() - start);
  return { result, latencyMs };
}

async function main() {
  const fx = new FrankfurterFxAdapter({ userAgent: USER_AGENT, fetchFn: boundedFetch });
  const nasa = new NasaPowerClimateAdapter({ userAgent: USER_AGENT, fetchFn: boundedFetch });
  const commons = new WikimediaCommonsPhotoAdapter({ userAgent: USER_AGENT, fetchFn: boundedFetch });
  const wikivoyage = new WikivoyagePlacesAdapter({ userAgent: USER_AGENT, fetchFn: boundedFetch });

  const evidence = [];

  // 1. Frankfurter ECB FX (USD -> EUR, JPY, GBP)
  const fxRun = await timed(() =>
    fx.getLatestRates({
      base: 'USD',
      symbols: ['EUR', 'JPY', 'GBP'],
      allowLiveWhenPaused: true,
    }),
  );
  if (fxRun.result.status === 'ok') {
    evidence.push({
      provider: 'frankfurter',
      status: fxRun.result.status,
      httpStatus: fxRun.result.httpStatus,
      latencyMs: fxRun.latencyMs,
      license: 'MIT / ECB Reference Rates',
      provenance: {
        date: fxRun.result.data.date,
        rates: fxRun.result.data.rates,
        sourceUrl: fxRun.result.data.sourceUrl,
        fetchedAt: fxRun.result.data.fetchedAt,
        truthTier: fxRun.result.data.truthTier,
      },
    });
  } else {
    evidence.push({
      provider: 'frankfurter',
      status: fxRun.result.status,
      httpStatus: fxRun.result.httpStatus ?? null,
      latencyMs: fxRun.latencyMs,
      gapReason: fxRun.result.gapReason,
      detail: fxRun.result.detail,
    });
  }

  // 2. NASA POWER Climatology (Lisbon: 38.72, -9.14)
  const nasaRun = await timed(() =>
    nasa.getClimatology({
      lat: 38.72,
      lon: -9.14,
      allowLiveWhenPaused: true,
    }),
  );
  if (nasaRun.result.status === 'ok') {
    evidence.push({
      provider: 'nasa_power',
      status: nasaRun.result.status,
      httpStatus: nasaRun.result.httpStatus,
      latencyMs: nasaRun.latencyMs,
      license: nasaRun.result.data.license,
      provenance: {
        lat: nasaRun.result.data.lat,
        lon: nasaRun.result.data.lon,
        jan: nasaRun.result.data.monthlyNormals.JAN ?? null,
        jul: nasaRun.result.data.monthlyNormals.JUL ?? null,
        annual: nasaRun.result.data.annual,
        sourceUrl: nasaRun.result.data.sourceUrl,
        fetchedAt: nasaRun.result.data.fetchedAt,
        truthTier: nasaRun.result.data.truthTier,
      },
    });
  } else {
    evidence.push({
      provider: 'nasa_power',
      status: nasaRun.result.status,
      httpStatus: nasaRun.result.httpStatus ?? null,
      latencyMs: nasaRun.latencyMs,
      gapReason: nasaRun.result.gapReason,
      detail: nasaRun.result.detail,
    });
  }

  // 3. Wikimedia Commons ("Acropolis Athens")
  const commonsRun = await timed(() =>
    commons.searchPhotos({
      query: 'Acropolis Athens',
      limit: 3,
      allowLiveWhenPaused: true,
    }),
  );
  if (commonsRun.result.status === 'ok') {
    const top = commonsRun.result.candidates[0];
    evidence.push({
      provider: 'wikimedia_commons',
      status: commonsRun.result.status,
      httpStatus: commonsRun.result.httpStatus,
      latencyMs: commonsRun.latencyMs,
      license: top?.license ?? null,
      provenance: {
        qualifiedCount: commonsRun.result.candidates.length,
        rejectedCount: commonsRun.result.rejectedCount,
        sampleTitle: top?.title ?? null,
        artist: top?.artist ?? null,
        sourcePageUrl: top?.sourcePageUrl ?? null,
        localCacheAllowed: top?.localCacheAllowed ?? null,
        neverUseAsBookingUrl: top?.neverUseAsBookingUrl ?? null,
        fetchedAt: top?.fetchedAt ?? null,
      },
    });
  } else {
    evidence.push({
      provider: 'wikimedia_commons',
      status: commonsRun.result.status,
      httpStatus: commonsRun.result.httpStatus ?? null,
      latencyMs: commonsRun.latencyMs,
      gapReason: commonsRun.result.gapReason,
      detail: commonsRun.result.detail,
      rejectedCount: commonsRun.result.rejectedCount,
    });
  }

  // 4. Wikivoyage ("Lisbon")
  const wvRun = await timed(() =>
    wikivoyage.discoverPlaces({
      city: 'Lisbon',
      category: 'destination',
      limit: 3,
      allowLiveWhenPaused: true,
    }),
  );
  if (wvRun.result.status === 'ok') {
    const top = wvRun.result.candidates[0];
    evidence.push({
      provider: 'wikivoyage',
      status: wvRun.result.status,
      httpStatus: wvRun.result.httpStatus,
      latencyMs: wvRun.latencyMs,
      license: wvRun.result.license,
      provenance: {
        candidateCount: wvRun.result.candidates.length,
        titles: wvRun.result.candidates.map((c) => c.name),
        bookability: top?.bookability ?? null,
        priceCents: top?.priceCents ?? null,
        sourceUrl: top?.sourceUrl ?? null,
        fetchedAt: top?.fetchedAt ?? null,
      },
    });
  } else {
    evidence.push({
      provider: 'wikivoyage',
      status: wvRun.result.status,
      httpStatus: wvRun.result.httpStatus ?? null,
      latencyMs: wvRun.latencyMs,
      gapReason: wvRun.result.gapReason,
      detail: wvRun.result.detail,
    });
  }

  const summary = {
    mode: 'read_only_smoke_4_call_max',
    totalCallsExecuted: callCount,
    maxCallsAllowed: MAX_CALLS,
    refreshPausedEnv: process.env.REFRESH_PAUSED ?? 'unset (default paused)',
    evidence,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
