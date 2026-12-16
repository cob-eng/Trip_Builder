import { NextRequest, NextResponse } from 'next/server';
import {
  renderOfflineRobbieHtml,
  type RobbieTripModel,
} from '@tripbuilder/ui';
import {
  containsForbiddenPersonalContent,
  getSnapshotById,
  listSnapshotIds,
  saveImmutableSnapshot,
} from '@/lib/sample-data';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/snapshots?id=<snapshotId>&format=json|html
 * Fetches sanitized immutable trip snapshots or renders a 100% offline HTML snapshot.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const format = searchParams.get('format') ?? 'json';

  if (!id) {
    return NextResponse.json({
      snapshots: listSnapshotIds(),
      note: 'Pass ?id=<id> for JSON or ?id=<id>&format=html for an offline HTML snapshot.',
    });
  }

  const snap = getSnapshotById(id);
  if (!snap) {
    return NextResponse.json(
      { error: `Snapshot "${id}" not found.` },
      { status: 404 }
    );
  }

  if (format === 'html') {
    const html = renderOfflineRobbieHtml(snap);
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'",
      },
    });
  }

  return NextResponse.json({
    id: snap.id,
    immutable: true,
    snapshot: snap,
  });
}

/**
 * POST /api/snapshots
 * Creates a sanitized immutable trip snapshot (rejects any personal account data
 * or dev-verify markup; never triggers booking or live provider spend).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const rl = checkRateLimit(req, {
    keyPrefix: 'api:snapshots',
    maxRequests: 20,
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
        headers: { 'Retry-After': String(rl.retryAfterSec) },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Malformed JSON body.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { error: 'Snapshot payload must be a JSON object.' },
      { status: 400 }
    );
  }

  const rawText = JSON.stringify(body);
  if (rawText.length > 262_144) {
    return NextResponse.json(
      { error: 'Snapshot payload exceeds 256 KB limit.' },
      { status: 413 }
    );
  }

  if (containsForbiddenPersonalContent(body)) {
    return NextResponse.json(
      {
        error:
          'Snapshot rejected: personal account data, credentials, or dev-verify panels are prohibited.',
      },
      { status: 400 }
    );
  }

  const candidate = body as Partial<RobbieTripModel>;
  const validStops =
    Array.isArray(candidate.stops) &&
    candidate.stops.length > 0 &&
    candidate.stops.every(
      (s) =>
        s &&
        typeof s === 'object' &&
        typeof s.id === 'string' &&
        typeof s.city === 'string' &&
        typeof s.nights === 'number' &&
        Number.isInteger(s.nights) &&
        s.nights > 0 &&
        Array.isArray(s.hotels)
    );
  const validArrays =
    Array.isArray(candidate.routePills) &&
    Array.isArray(candidate.shapes) &&
    Array.isArray(candidate.paymentRouting) &&
    Array.isArray(candidate.excursions) &&
    Array.isArray(candidate.hops) &&
    Array.isArray(candidate.extensions) &&
    Array.isArray(candidate.gaps);
  const validTravelers =
    typeof candidate.travelers === 'number' &&
    Number.isInteger(candidate.travelers) &&
    candidate.travelers >= 1 &&
    candidate.travelers <= 12;
  const validEraser =
    candidate.eraserOption === undefined ||
    (typeof candidate.eraserOption === 'object' &&
      candidate.eraserOption !== null &&
      typeof candidate.eraserOption.maxOffsetUsd === 'number' &&
      Number.isFinite(candidate.eraserOption.maxOffsetUsd));

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.title !== 'string' ||
    !validStops ||
    !validArrays ||
    !validTravelers ||
    !validEraser
  ) {
    return NextResponse.json(
      {
        error:
          'Invalid snapshot: requires string id/title, integer travelers, valid stops with numeric nights, and required arrays (routePills, shapes, paymentRouting, excursions, hops, extensions, gaps).',
      },
      { status: 400 }
    );
  }

  const saved = saveImmutableSnapshot(candidate as RobbieTripModel);
  return NextResponse.json(
    {
      id: saved.id,
      created: saved.created,
      sharePath: `/trips/${saved.id}`,
      offlineHtmlUrl: `/api/snapshots?id=${saved.id}&format=html`,
    },
    { status: saved.created ? 201 : 200 }
  );
}
