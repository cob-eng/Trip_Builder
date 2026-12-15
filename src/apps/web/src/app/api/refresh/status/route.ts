import { NextResponse } from 'next/server';
import { PROVIDER_COOLDOWN_STATUS } from '@/lib/sample-data';

/**
 * GET /api/refresh/status
 * Strictly read-only provider cooldown and cache freshness status.
 * Never triggers live API spend, provider refreshes, or checkout calls.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    readOnly: true,
    liveSpendTriggered: false,
    checkedAt: new Date().toISOString(),
    providers: PROVIDER_COOLDOWN_STATUS,
  });
}
