import { after, NextRequest, NextResponse } from 'next/server';
import {
  getSharedPool,
  readFreshBookableFlights,
  readFreshModeledFlights,
  readFreshModeledFlightsInWindow,
  upsertBookableFlightsBatch,
  upsertModeledFlightsBatch,
  type FlightCacheLookupKey,
  type UpsertFlightArcInput,
} from '@tripbuilder/db';
import { formatAirlineLabel } from '@tripbuilder/ui';
import { isRefreshPausedFromEnv } from '@tripbuilder/workers';
import { getCityIata } from '@/lib/city-iata';
import officialCorridorHopsRaw from '@/lib/official-corridor-hops.json';
import { checkRateLimit } from '@/lib/rate-limit';
import { getSharedFlightProviders } from '@/lib/shared-flight-providers';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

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

interface HopPriceRequestItem {
  readonly id: string;
  readonly fromCityId: string;
  readonly toCityId: string;
  readonly originIata?: string | undefined;
  readonly destinationIata?: string | undefined;
  readonly departDate: string;
  readonly returnDate?: string | null | undefined;
  readonly travelers?: number | undefined;
}

export interface ResolvedHopPriceItem {
  readonly id: string;
  readonly status: 'live' | 'cached' | 'gap';
  readonly fareUsd: number | null;
  readonly durationLabel?: string | undefined;
  readonly source: string;
  readonly sourceUrl?: string | undefined;
  readonly checkedAt: string;
  readonly gapReason?: string | undefined;
  readonly leads: readonly string[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IATA_RE = /^[A-Z]{3}$/;

function safeHttpUrl(raw: string | null | undefined): string | undefined {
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

function googleFlightsOutboundUrl(item: HopPriceRequestItem): string {
  const from = item.originIata ?? item.fromCityId;
  const to = item.destinationIata ?? item.toCityId;
  const q = item.returnDate
    ? `Flights from ${from} to ${to} on ${item.departDate} through ${item.returnDate}`
    : `Flights from ${from} to ${to} on ${item.departDate}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}

function findCorridorHop(fromCityId: string, toCityId: string): OfficialCorridorHop | undefined {
  const fromNorm = fromCityId.trim().toLowerCase();
  const toNorm = toCityId.trim().toLowerCase();
  return OFFICIAL_CORRIDOR_HOPS.find(
    (h) =>
      (h.fromCityId === fromNorm && h.toCityId === toNorm) ||
      (h.toCityId === fromNorm && h.fromCityId === toNorm),
  );
}

/**
 * POST /api/hops/price
 * Bounded parallel hop pricer (Option A ready-to-activate + Option B DB/corridor cache):
 * 1. Checks official rail/ferry corridor cache + Neon Postgres flight_arc_cache.
 * 2. When REFRESH_PAUSED=false AND a flight API key (DUFFEL_API_KEY / TRAVELPAYOUTS_API_TOKEN)
 *    is present, fetches uncached flight hops in parallel and persists to flight_arc_cache via after().
 * 3. Returns honest 'gap' when paused or unkeyed (zero fabricated fares).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const tStart = performance.now();
  const rl = checkRateLimit(req, {
    keyPrefix: 'api:hops:price',
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please retry shortly.', retryAfterSec: rl.retryAfterSec },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body.' }, { status: 400 });
  }

  const rawHops =
    body && typeof body === 'object' && Array.isArray((body as { hops?: unknown }).hops)
      ? ((body as { hops: unknown[] }).hops.slice(0, 5) as unknown[])
      : null;

  if (!rawHops || rawHops.length === 0) {
    return NextResponse.json({ error: 'Request must include a non-empty hops array.' }, { status: 400 });
  }

  const items: HopPriceRequestItem[] = [];
  for (const raw of rawHops) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 64) : '';
    const fromCityId = typeof rec.fromCityId === 'string' ? rec.fromCityId.trim().slice(0, 64) : '';
    const toCityId = typeof rec.toCityId === 'string' ? rec.toCityId.trim().slice(0, 64) : '';
    const departDate = typeof rec.departDate === 'string' ? rec.departDate.trim() : '';
    if (!id || !fromCityId || !toCityId || !ISO_DATE_RE.test(departDate)) continue;
    const rawReturnDate =
      typeof rec.returnDate === 'string' && ISO_DATE_RE.test(rec.returnDate.trim())
        ? rec.returnDate.trim()
        : null;
    const returnDate = rawReturnDate && rawReturnDate >= departDate ? rawReturnDate : null;
    const originIata =
      typeof rec.originIata === 'string' && IATA_RE.test(rec.originIata.trim().toUpperCase())
        ? rec.originIata.trim().toUpperCase()
        : (getCityIata(fromCityId) ?? undefined);
    const destinationIata =
      typeof rec.destinationIata === 'string' && IATA_RE.test(rec.destinationIata.trim().toUpperCase())
        ? rec.destinationIata.trim().toUpperCase()
        : (getCityIata(toCityId) ?? undefined);
    const travelers =
      typeof rec.travelers === 'number' && Number.isInteger(rec.travelers)
        ? Math.min(6, Math.max(1, rec.travelers))
        : 2;

    items.push({
      id,
      fromCityId,
      toCityId,
      originIata,
      destinationIata,
      departDate,
      returnDate,
      travelers,
    });
  }

  if (items.length === 0) {
    return NextResponse.json({ error: 'No valid hop lookup items provided.' }, { status: 400 });
  }

  const refreshPaused = isRefreshPausedFromEnv();
  const hasDb = Boolean(process.env['DATABASE_URL']?.trim());
  const { duffel, travelpayouts } = getSharedFlightProviders();
  const liveEnabled = !refreshPaused && (duffel.isConfigured() || travelpayouts.isConfigured());

  const tCorridorStart = performance.now();
  const resolvedMap = new Map<string, ResolvedHopPriceItem>();
  const pendingCacheLookup: Array<{ item: HopPriceRequestItem; key: FlightCacheLookupKey }> = [];

  for (const item of items) {
    const corridor = findCorridorHop(item.fromCityId, item.toCityId);
    if (corridor) {
      const pax = item.travelers ?? 2;
      resolvedMap.set(item.id, {
        id: item.id,
        status: 'cached',
        fareUsd: Math.round((corridor.fareUsdForTwo * pax) / 2),
        durationLabel: corridor.durationLabel,
        source: corridor.source,
        sourceUrl: corridor.sourceUrl,
        checkedAt: corridor.checkedAt,
        leads: corridor.leads,
      });
      continue;
    }

    if (item.originIata && item.destinationIata && item.originIata !== item.destinationIata) {
      pendingCacheLookup.push({
        item,
        key: {
          originIata: item.originIata,
          destinationIata: item.destinationIata,
          departLocalDate: item.departDate,
          returnLocalDate: item.returnDate ?? null,
          passengers: item.travelers ?? 2,
          currencyCode: 'USD',
        },
      });
    }
  }
  const corridorLookupMs = Math.round(performance.now() - tCorridorStart);

  // 1. Check Neon Postgres flight_arc_cache (bookable first, then modeled/indicative)
  const tDbFlightStart = performance.now();
  const unresolvedForLive: HopPriceRequestItem[] = [];
  if (hasDb && pendingCacheLookup.length > 0) {
    try {
      const pool = getSharedPool({ max: 2, connectionTimeoutMillis: 3_000, queryTimeoutMs: 3_000 });
      const keys = pendingCacheLookup.map((p) => p.key);
      const [bookableRows, modeledRows] = await Promise.all([
        readFreshBookableFlights(pool, keys),
        readFreshModeledFlights(pool, keys),
      ]);

      for (const { item, key } of pendingCacheLookup) {
        const expectedReturn = key.returnLocalDate ?? null;
        const expectedPax = key.passengers ?? 2;
        const bookHit = bookableRows
          .filter(
            (r) =>
              r.originIata === key.originIata &&
              r.destinationIata === key.destinationIata &&
              r.departLocalDate === key.departLocalDate &&
              (r.returnLocalDate ?? null) === expectedReturn &&
              r.passengers === expectedPax,
          )
          .sort((a, b) => a.totalCents - b.totalCents)[0];
        if (bookHit) {
          const bookCarrier = formatAirlineLabel(bookHit.carrierCode);
          resolvedMap.set(item.id, {
            id: item.id,
            status: 'live',
            fareUsd: Math.round(bookHit.totalCents / 100),
            source: bookHit.source,
            sourceUrl: safeHttpUrl(bookHit.deepLinkUrl) ?? googleFlightsOutboundUrl(item),
            checkedAt: bookHit.observedAt.toISOString().slice(0, 10),
            leads: [bookCarrier ?? bookHit.source],
          });
          continue;
        }
        const modHit = modeledRows
          .filter(
            (r) =>
              r.originIata === key.originIata &&
              r.destinationIata === key.destinationIata &&
              r.departLocalDate === key.departLocalDate &&
              (r.returnLocalDate ?? null) === expectedReturn &&
              r.passengers === expectedPax,
          )
          .sort((a, b) => a.totalCents - b.totalCents)[0];
        if (modHit) {
          const modCarrier = formatAirlineLabel(modHit.carrierCode);
          resolvedMap.set(item.id, {
            id: item.id,
            status: 'cached',
            fareUsd: Math.round(modHit.totalCents / 100),
            source: modHit.source,
            sourceUrl: safeHttpUrl(modHit.deepLinkUrl) ?? googleFlightsOutboundUrl(item),
            checkedAt: modHit.observedAt.toISOString().slice(0, 10),
            leads: [modCarrier ? `${modCarrier} (${modHit.source})` : modHit.source],
          });
          continue;
        }
        unresolvedForLive.push(item);
      }

      // 1b. Fallback to month-window modeled cache before hitting live APIs
      if (unresolvedForLive.length > 0) {
        const missingPairs = pendingCacheLookup.filter((p) =>
          unresolvedForLive.some((u) => u.id === p.item.id),
        );
        const windowRows = await readFreshModeledFlightsInWindow(
          pool,
          missingPairs.map((p) => p.key),
        );
        const remainingAfterWindow: HopPriceRequestItem[] = [];
        for (const { item, key } of missingPairs) {
          const expectedReturn = key.returnLocalDate ?? null;
          const expectedPax = Math.max(1, key.passengers ?? 2);
          const wHit = windowRows.find(
            (r) =>
              r.originIata === key.originIata &&
              r.destinationIata === key.destinationIata &&
              r.requestedDepartLocalDate === key.departLocalDate &&
              (r.requestedReturnLocalDate ?? null) === expectedReturn &&
              r.requestedPassengers === expectedPax,
          );
          if (wHit) {
            const wCarrier = formatAirlineLabel(wHit.carrierCode);
            resolvedMap.set(item.id, {
              id: item.id,
              status: 'cached',
              fareUsd: Math.round(wHit.scaledTotalCents / 100),
              source: wHit.source,
              sourceUrl: safeHttpUrl(wHit.deepLinkUrl) ?? googleFlightsOutboundUrl(item),
              checkedAt: wHit.observedAt.toISOString().slice(0, 10),
              leads: [
                wCarrier ? `${wCarrier} (month lead ${wHit.departLocalDate})` : wHit.source,
              ],
            });
          } else {
            remainingAfterWindow.push(item);
          }
        }
        unresolvedForLive.length = 0;
        unresolvedForLive.push(...remainingAfterWindow);
      }
    } catch {
      for (const { item } of pendingCacheLookup) {
        unresolvedForLive.push(item);
      }
    }
  } else {
    for (const { item } of pendingCacheLookup) {
      unresolvedForLive.push(item);
    }
  }
  const dbFlightCacheMs = Math.round(performance.now() - tDbFlightStart);

  // 2. Bounded parallel live read-through (ONLY when REFRESH_PAUSED=false + key configured)
  const tLiveFlightStart = performance.now();
  const bookableToCache: UpsertFlightArcInput[] = [];
  const modeledToCache: UpsertFlightArcInput[] = [];
  const gapReasonsById = new Map<string, string>();

  if (liveEnabled && unresolvedForLive.length > 0) {
    await Promise.allSettled(
      unresolvedForLive.map(async (item) => {
        if (!item.originIata || !item.destinationIata) return;

        // Prefer Duffel live if configured, else Travelpayouts cached leads
        if (duffel.isConfigured()) {
          try {
            const res = await duffel.fetch(
              {
                cityId: item.fromCityId,
                destinationCityId: item.toCityId,
                originIata: item.originIata,
                destinationIata: item.destinationIata,
                component: 'hop',
                departDate: item.departDate,
                returnDate: item.returnDate ?? null,
                travelers: item.travelers ?? 2,
                currency: 'USD',
              },
              AbortSignal.timeout(6_500),
            );
            if (res.kind === 'observation' && res.observation.valueCents > 0) {
              const obs = res.observation;
              const nowIso = new Date().toISOString();
              const safeDeepLink = safeHttpUrl(obs.deepLink) ?? googleFlightsOutboundUrl(item);
              resolvedMap.set(item.id, {
                id: item.id,
                status: 'live',
                fareUsd: Math.round(obs.valueCents / 100),
                source: obs.sourceLabel,
                sourceUrl: safeDeepLink,
                checkedAt: nowIso.slice(0, 10),
                leads: [obs.optionName ?? obs.sourceLabel],
              });
              bookableToCache.push({
                originIata: item.originIata,
                destinationIata: item.destinationIata,
                departLocalDate: item.departDate,
                arrivalLocalDate: obs.arrivalLocalDate ?? item.departDate,
                returnLocalDate: item.returnDate ?? null,
                passengers: item.travelers ?? 2,
                stopsBucket: 'nonstop',
                totalCents: obs.valueCents,
                currencyCode: 'USD',
                taxInclusive: true,
                deepLinkUrl: safeDeepLink,
                source: obs.sourceLabel,
                observedAt: nowIso,
                staleAfterHours: 1,
              });
              return;
            }
          } catch {
            // Fall through cleanly to Travelpayouts / gap
          }
        }

        if (travelpayouts.isConfigured()) {
          try {
            const tpRes = await travelpayouts.searchIndicativeLeads({
              originIata: item.originIata,
              destinationIata: item.destinationIata,
              departDate: item.departDate,
              returnDate: item.returnDate ?? undefined,
              currency: 'USD',
              limit: 3,
              signal: AbortSignal.timeout(5_000),
            });
            if (tpRes.status === 'ok' && tpRes.rows.length > 0) {
              const lead = tpRes.rows[0]!;
              const pax = item.travelers ?? 2;
              const totalCents = lead.valueCents * pax;
              const nowIso = new Date().toISOString();
              const safeLeadUrl = safeHttpUrl(lead.deepLink) ?? googleFlightsOutboundUrl(item);
              const tpCarrier = formatAirlineLabel(lead.airline) ?? lead.airline;
              resolvedMap.set(item.id, {
                id: item.id,
                status: 'cached',
                fareUsd: Math.round(totalCents / 100),
                source: lead.source,
                sourceUrl: safeLeadUrl,
                checkedAt: lead.fetchedAt.slice(0, 10),
                leads: [`${tpCarrier} (${lead.transfers} stop${lead.transfers === 1 ? '' : 's'})`],
              });
              modeledToCache.push({
                originIata: item.originIata,
                destinationIata: item.destinationIata,
                departLocalDate: item.departDate,
                arrivalLocalDate: item.departDate,
                returnLocalDate: item.returnDate ?? null,
                passengers: pax,
                stopsBucket: lead.transfers === 0 ? 'nonstop' : lead.transfers === 1 ? 'one_stop' : 'multi_stop',
                stops: lead.transfers,
                totalCents,
                currencyCode: 'USD',
                carrierCode: lead.airline.slice(0, 8),
                taxInclusive: false,
                deepLinkUrl: safeLeadUrl,
                source: lead.source,
                observedAt: nowIso,
                staleAfterHours: 24,
              });
            } else if (tpRes.status === 'rate_limited' || tpRes.status === 'gap') {
              gapReasonsById.set(item.id, tpRes.detail);
            }
          } catch {
            gapReasonsById.set(
              item.id,
              `Travelpayouts lookup timed out for ${item.originIata}->${item.destinationIata}; verify direct carrier fare.`,
            );
          }
        }
      }),
    );
  }

  // Persist fresh quotes asynchronously via Next.js after() so user response is never delayed
  if (hasDb && (bookableToCache.length > 0 || modeledToCache.length > 0)) {
    after(async () => {
      try {
        const pool = getSharedPool({ max: 2, connectionTimeoutMillis: 3_000, queryTimeoutMs: 5_000 });
        if (bookableToCache.length > 0) {
          await upsertBookableFlightsBatch(pool, bookableToCache, { bestEffort: true });
        }
        if (modeledToCache.length > 0) {
          await upsertModeledFlightsBatch(pool, modeledToCache, { bestEffort: true });
        }
      } catch {
        // Best-effort write-through cache
      }
    });
  }

  const finalHops: ResolvedHopPriceItem[] = items.map((item) => {
    const found = resolvedMap.get(item.id);
    if (found) return found;
    return {
      id: item.id,
      status: 'gap',
      fareUsd: null,
      source: 'Direct carrier check required',
      sourceUrl: googleFlightsOutboundUrl(item),
      checkedAt: new Date().toISOString().slice(0, 10),
      gapReason: refreshPaused
        ? 'Live flight pricing paused (REFRESH_PAUSED=true) and no cached flight/rail quote on this corridor.'
        : !liveEnabled
          ? 'Add TRAVELPAYOUTS_API_TOKEN or DUFFEL_API_KEY in Vercel to price flight hops live.'
          : (gapReasonsById.get(item.id) ??
            'No cached Travelpayouts lead found for this route/window; verify direct carrier fare.'),
      leads: !liveEnabled
        ? ['Verify direct carrier fare or add Travelpayouts/Duffel token']
        : ['Verify direct carrier fare or add DUFFEL_API_KEY for live exact-date quotes'],
    };
  });

  const liveFlightApiMs =
    liveEnabled && unresolvedForLive.length > 0
      ? Math.round(performance.now() - tLiveFlightStart)
      : 0;

  return NextResponse.json({
    refreshPaused,
    liveEnabled,
    hops: finalHops,
    timingMs: {
      corridorLookupMs,
      dbFlightCacheMs,
      liveFlightApiMs,
      totalMs: Math.round(performance.now() - tStart),
    },
  });
}
