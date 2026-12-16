#!/usr/bin/env node
/**
 * Daily Travelpayouts Data API v3 pre-warmer for top US gateway hubs + top European/Asian corridors.
 * Usage:
 *   REFRESH_PAUSED=false TRAVELPAYOUTS_API_TOKEN=... DATABASE_URL_UNPOOLED=... node scripts/db/warm-travelpayouts-cache.mjs
 *   node scripts/db/warm-travelpayouts-cache.mjs --dry-run [--hubs=IAD,JFK] [--months=6]
 *
 * Truth & Safety Invariants:
 *  - Strictly skips with exit 0 when REFRESH_PAUSED !== 'false' (unless --force-unpaused).
 *  - Writes strictly to money_tier = 'modeled' via upsertModeledFlightsBatch with 24h TTL.
 *  - Never sets money_tier = 'bookable'; never stores api.travelpayouts.com as deepLinkUrl.
 *  - Respects HTTP 429 cooldowns (stops immediately and persists cooldown to provider_cooldown_state).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createMigrationPool,
  readProviderCooldowns,
  upsertModeledFlightsBatch,
  upsertProviderCooldown,
} from '@tripbuilder/db';

export const TOP_US_HUBS = [
  'IAD',
  'JFK',
  'ORD',
  'LAX',
  'SFO',
  'ATL',
  'DFW',
  'BOS',
  'MIA',
  'SEA',
];

export const INTERCITY_CORRIDOR_ORIGINS = [
  'LIS',
  'LHR',
  'CDG',
  'FCO',
  'BCN',
  'ATH',
  'HND',
];

const TP_URL = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const TP_SOURCE = 'Travelpayouts / Aviasales Data API v3 (pre-warmed month lead)';
const REQUEST_GAP_MS = 160;

export function computeUpcomingMonths(count = 6, now = new Date()) {
  const n = Math.max(1, Math.min(12, Math.floor(count)));
  const out = [];
  const startYear = now.getUTCFullYear();
  const startMonth = now.getUTCMonth(); // 0-based
  for (let i = 1; i <= n; i++) {
    const d = new Date(Date.UTC(startYear, startMonth + i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    out.push(`${y}-${m}`);
  }
  return out;
}

function safeAviasalesUrl(rawLink) {
  if (typeof rawLink !== 'string') return null;
  const trimmed = rawLink.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('/')
    ? `https://www.aviasales.com${trimmed}`
    : trimmed;
  if (!/^https:\/\//i.test(candidate)) return null;
  try {
    const host = new URL(candidate).hostname.toLowerCase();
    if (host === 'api.travelpayouts.com') return null;
    return candidate;
  } catch {
    return null;
  }
}

export function parseTravelpayoutsWarmRows(items, opts = {}) {
  const nowIso = opts.nowIso ?? new Date().toISOString();
  const isOneWay = Boolean(opts.oneWay);
  const out = [];
  if (!Array.isArray(items)) return out;

  for (const item of items) {
    const originIata = String(item?.origin ?? opts.defaultOrigin ?? '')
      .trim()
      .toUpperCase();
    const destinationIata = String(item?.destination ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(originIata) || !/^[A-Z]{3}$/.test(destinationIata)) continue;
    if (originIata === destinationIata) continue;

    const rawPrice = Number(item?.price);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) continue;
    const totalCents = Math.round(rawPrice * 100);

    const departRaw = typeof item?.departure_at === 'string' ? item.departure_at.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(departRaw)) continue;

    const retRaw =
      !isOneWay && typeof item?.return_at === 'string' ? item.return_at.slice(0, 10) : null;
    const returnLocalDate =
      retRaw && /^\d{4}-\d{2}-\d{2}$/.test(retRaw) && retRaw >= departRaw ? retRaw : null;

    if (!isOneWay && !returnLocalDate) {
      // Roundtrip queries expect a valid return_at >= depart_at
      continue;
    }

    const transfers =
      typeof item?.transfers === 'number' && Number.isFinite(item.transfers) && item.transfers >= 0
        ? Math.min(4, Math.floor(item.transfers))
        : 1;
    const stopsBucket =
      transfers === 0 ? 'nonstop' : transfers === 1 ? 'one_stop' : 'multi_stop';
    const airline = String(item?.airline ?? '').trim().toUpperCase().slice(0, 8) || null;

    out.push({
      originIata,
      destinationIata,
      departLocalDate: departRaw,
      arrivalLocalDate: departRaw,
      returnLocalDate,
      passengers: 1,
      stopsBucket,
      stops: transfers,
      totalCents,
      currencyCode: 'USD',
      carrierCode: airline,
      taxInclusive: false,
      deepLinkUrl: safeAviasalesUrl(item?.link),
      source: TP_SOURCE,
      observedAt: nowIso,
      staleAfterHours: 24,
    });
  }
  return out;
}

function parseCliArgs(argv) {
  let dryRun = false;
  let forceUnpaused = false;
  let hubs = [...TOP_US_HUBS];
  let monthsCount = 6;
  let includeIntercity = true;

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--force-unpaused') forceUnpaused = true;
    else if (arg === '--no-intercity') includeIntercity = false;
    else if (arg.startsWith('--hubs=')) {
      const parsed = arg
        .slice('--hubs='.length)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z]{3}$/.test(s));
      if (parsed.length > 0) hubs = parsed;
    } else if (arg.startsWith('--months=')) {
      const n = Number(arg.slice('--months='.length));
      if (Number.isFinite(n) && n >= 1 && n <= 12) monthsCount = Math.floor(n);
    }
  }
  return { dryRun, forceUnpaused, hubs, monthsCount, includeIntercity };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const months = computeUpcomingMonths(args.monthsCount);

  if (args.dryRun) {
    const intercityMonths = args.includeIntercity ? months.slice(0, 3) : [];
    console.log(
      JSON.stringify({
        ok: true,
        dryRun: true,
        refreshPaused: process.env.REFRESH_PAUSED !== 'false',
        hubs: args.hubs,
        months,
        intercityOrigins: args.includeIntercity ? INTERCITY_CORRIDOR_ORIGINS : [],
        intercityMonths,
        plannedRequests:
          args.hubs.length * months.length +
          (args.includeIntercity ? INTERCITY_CORRIDOR_ORIGINS.length * intercityMonths.length : 0),
      }),
    );
    return;
  }

  if (process.env.REFRESH_PAUSED !== 'false' && !args.forceUnpaused) {
    console.log(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: 'REFRESH_PAUSED',
        message: 'Set REFRESH_PAUSED=false to execute live Travelpayouts pre-warming.',
      }),
    );
    return;
  }

  const token = process.env.TRAVELPAYOUTS_API_TOKEN?.trim();
  const dbUrl = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || '').trim();
  if (!token || !dbUrl) {
    console.log(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: 'MISSING_ENV',
        hasToken: Boolean(token),
        hasDatabaseUrl: Boolean(dbUrl),
      }),
    );
    return;
  }

  const pool = createMigrationPool({
    applicationName: 'tripbuilder-warm-flights',
    queryTimeoutMs: 30_000,
  });

  const tasks = [];
  for (const hub of args.hubs) {
    for (const m of months) {
      tasks.push({ origin: hub, month: m, oneWay: false, limit: 100 });
    }
  }
  if (args.includeIntercity) {
    for (const cityIata of INTERCITY_CORRIDOR_ORIGINS) {
      for (const m of months.slice(0, 3)) {
        tasks.push({ origin: cityIata, month: m, oneWay: true, limit: 30 });
      }
    }
  }

  let callsMade = 0;
  let rowsFetched = 0;
  let rowsUpserted = 0;
  let rowsFailed = 0;
  let stoppedReason = null;

  try {
    // Check persisted provider cooldown before issuing any HTTP requests
    const cooldowns = await readProviderCooldowns(pool).catch(() => []);
    const activeTpCooldown = cooldowns.find(
      (c) => c.providerId === 'travelpayouts' && c.cooldownUntil.getTime() > Date.now(),
    );
    if (activeTpCooldown) {
      console.log(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: 'PROVIDER_COOLDOWN',
          cooldownUntil: activeTpCooldown.cooldownUntil.toISOString(),
        }),
      );
      return;
    }

    const batchBuffer = [];
    for (const t of tasks) {
      const params = new URLSearchParams({
        origin: t.origin,
        departure_at: t.month,
        currency: 'usd',
        limit: String(t.limit),
        sorting: 'price',
      });
      if (t.oneWay) {
        params.set('one_way', 'true');
      } else {
        params.set('return_at', t.month);
      }

      const res = await fetch(`${TP_URL}?${params.toString()}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Access-Token': token,
        },
        signal: AbortSignal.timeout(10_000),
      });
      callsMade += 1;

      if (res.status === 429) {
        const retrySec = Number(res.headers.get('retry-after')) || 300;
        await upsertProviderCooldown(pool, {
          providerId: 'travelpayouts',
          httpStatus: 429,
          cooldownUntil: new Date(Date.now() + retrySec * 1000),
          lastError: 'Pre-warmer hit Travelpayouts HTTP 429',
        }).catch(() => {});
        stoppedReason = `HTTP 429 (cooldown ${retrySec}s)`;
        break;
      }

      if (res.status === 401 || res.status === 403) {
        stoppedReason = `HTTP ${res.status} auth rejected`;
        break;
      }

      if (res.ok) {
        const json = await res.json().catch(() => null);
        const parsed = parseTravelpayoutsWarmRows(json?.data, {
          defaultOrigin: t.origin,
          oneWay: t.oneWay,
        });
        rowsFetched += parsed.length;
        batchBuffer.push(...parsed);

        if (batchBuffer.length >= 250) {
          const flush = batchBuffer.splice(0, batchBuffer.length);
          const up = await upsertModeledFlightsBatch(pool, flush, { bestEffort: true });
          rowsUpserted += up.affectedRows;
          rowsFailed += up.failed?.length ?? 0;
        }
      }

      await sleep(REQUEST_GAP_MS);
    }

    if (batchBuffer.length > 0) {
      const up = await upsertModeledFlightsBatch(pool, batchBuffer, { bestEffort: true });
      rowsUpserted += up.affectedRows;
      rowsFailed += up.failed?.length ?? 0;
    }

    console.log(
      JSON.stringify({
        ok: stoppedReason === null || stoppedReason.startsWith('HTTP 429'),
        plannedTasks: tasks.length,
        callsMade,
        rowsFetched,
        rowsUpserted,
        rowsFailed,
        stoppedReason,
      }),
    );

    if (stoppedReason && stoppedReason.includes('auth rejected')) {
      process.exitCode = 1;
    }
  } finally {
    await pool.close();
  }
}

const isEntrypoint =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
