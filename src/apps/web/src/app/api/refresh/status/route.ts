import { NextRequest, NextResponse } from 'next/server';
import type { ProviderCooldownStatus } from '@tripbuilder/ui';
import { fetchPersistedProviderCooldowns } from '@tripbuilder/workers';
import { checkRateLimit } from '@/lib/rate-limit';
import { PROVIDER_COOLDOWN_STATUS } from '@/lib/sample-data';

export const dynamic = 'force-dynamic';

const STATUS_DB_DEADLINE_MS = 5_000;

/**
 * GET /api/refresh/status
 * Strictly read-only provider cooldown and cache freshness status.
 * Never triggers live API spend, provider refreshes, or checkout calls.
 * Queries provider_cooldown_state with a 5s AbortSignal deadline when DATABASE_URL is set,
 * failing open to local PROVIDER_COOLDOWN_STATUS + degraded=true on error/timeout (HTTP 200, never 504).
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const rl = checkRateLimit(req, {
    keyPrefix: 'api:refresh:status',
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded. Please retry shortly.',
        retryAfterSec: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSec),
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const checkedAt = new Date();
  const checkedAtIso = checkedAt.toISOString();
  const hasDatabaseUrl = Boolean(process.env['DATABASE_URL']?.trim());

  if (!hasDatabaseUrl) {
    return NextResponse.json(
      {
        readOnly: true,
        liveSpendTriggered: false,
        degraded: true,
        source: 'local_fallback',
        checkedAt: checkedAtIso,
        providers: PROVIDER_COOLDOWN_STATUS,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  try {
    const dbRows = await fetchPersistedProviderCooldowns({
      signal: AbortSignal.timeout(STATUS_DB_DEADLINE_MS),
      timeoutMs: STATUS_DB_DEADLINE_MS,
    });

    const dbByProvider = new Map(dbRows.map((r) => [r.providerId, r]));
    const merged: ProviderCooldownStatus[] = PROVIDER_COOLDOWN_STATUS.map((baseline) => {
      const dbRow = dbByProvider.get(baseline.provider);
      if (!dbRow) {
        return baseline;
      }
      dbByProvider.delete(baseline.provider);
      const inCooldown = dbRow.cooldownUntil.getTime() > checkedAt.getTime();
      return {
        provider: baseline.provider,
        status: inCooldown ? 'cooldown' : 'ok',
        lastCheckedAt: dbRow.updatedAt.toISOString(),
        cooldownUntil: inCooldown ? dbRow.cooldownUntil.toISOString() : null,
        cacheAgeMinutes: Math.max(
          0,
          Math.round((checkedAt.getTime() - dbRow.updatedAt.getTime()) / 60_000),
        ),
        note: inCooldown
          ? (dbRow.lastError ??
            `HTTP ${dbRow.httpStatus} cooldown active (${dbRow.consecutiveHits} consecutive hit(s)).`)
          : 'Persisted provider cooldown cleared; eligible for scheduled refresh.',
      };
    });

    for (const extra of dbByProvider.values()) {
      const inCooldown = extra.cooldownUntil.getTime() > checkedAt.getTime();
      merged.push({
        provider: extra.providerId,
        status: inCooldown ? 'cooldown' : 'ok',
        lastCheckedAt: extra.updatedAt.toISOString(),
        cooldownUntil: inCooldown ? extra.cooldownUntil.toISOString() : null,
        cacheAgeMinutes: Math.max(
          0,
          Math.round((checkedAt.getTime() - extra.updatedAt.getTime()) / 60_000),
        ),
        note: inCooldown
          ? (extra.lastError ??
            `HTTP ${extra.httpStatus} cooldown active (${extra.consecutiveHits} consecutive hit(s)).`)
          : 'Persisted provider cooldown cleared; eligible for scheduled refresh.',
      });
    }

    return NextResponse.json(
      {
        readOnly: true,
        liveSpendTriggered: false,
        degraded: false,
        source: 'database',
        checkedAt: checkedAtIso,
        providers: merged,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (err: unknown) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError');
    console.error('[api/refresh/status] DB cooldown lookup degraded:', err);
    return NextResponse.json(
      {
        readOnly: true,
        liveSpendTriggered: false,
        degraded: true,
        degradedReason: isTimeout ? 'database_timeout' : 'database_unavailable',
        source: 'local_fallback',
        checkedAt: checkedAtIso,
        providers: PROVIDER_COOLDOWN_STATUS,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}
