import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/health
 * Deployment readiness & liveness probe.
 * Returns only non-sensitive runtime flags; zero secrets or DB credentials.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: 'ok',
      service: 'tripbuilder-web',
      version: '1.0.0',
      refreshPaused: process.env.REFRESH_PAUSED !== 'false',
      devVerifyEnabled: process.env.ENABLE_DEV_VERIFY_ROUTES === 'true',
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
