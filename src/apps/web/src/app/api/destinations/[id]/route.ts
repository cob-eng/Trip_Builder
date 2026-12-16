import { NextRequest, NextResponse } from 'next/server';
import detailsMap from '@/lib/explore110-details.json';

type DetailsDict = Record<string, unknown>;
const DETAILS = detailsMap as unknown as DetailsDict;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const cleanId = id.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const record = DETAILS[cleanId];
  if (!record) {
    return NextResponse.json(
      { error: `City detail "${cleanId}" not found.` },
      { status: 404 }
    );
  }
  return NextResponse.json(record, {
    headers: {
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
