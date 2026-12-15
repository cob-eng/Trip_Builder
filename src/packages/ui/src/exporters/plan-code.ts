/**
 * Lossless, versioned, URL-safe Plan Code encoder/decoder for Robbie & Dream Flow exports.
 * Pure UTF-8 -> base64url JSON serialization with strict structural validation
 * and zero personal account data.
 */

export interface PlanCodeEnvelope<T> {
  v: 1;
  kind: 'robbie' | 'dream';
  payload: T;
}

function toBase64Url(utf8: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(utf8, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  const bytes = new TextEncoder().encode(utf8);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const padded = b64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const PLAN_CODE_PREFIX = 'TBP1.';

export function encodePlanCode<T>(
  kind: 'robbie' | 'dream',
  payload: T
): string {
  const envelope: PlanCodeEnvelope<T> = { v: 1, kind, payload };
  return `${PLAN_CODE_PREFIX}${toBase64Url(JSON.stringify(envelope))}`;
}

export function decodePlanCode<T>(
  rawCode: string,
  expectedKind?: 'robbie' | 'dream'
): PlanCodeEnvelope<T> | null {
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith(PLAN_CODE_PREFIX)) {
    return null;
  }
  const body = trimmed.slice(PLAN_CODE_PREFIX.length);
  if (!body || !/^[A-Za-z0-9_-]+$/.test(body)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fromBase64Url(body)) as Partial<
      PlanCodeEnvelope<T>
    >;
    if (
      parsed.v !== 1 ||
      (parsed.kind !== 'robbie' && parsed.kind !== 'dream') ||
      parsed.payload === undefined ||
      parsed.payload === null ||
      typeof parsed.payload !== 'object'
    ) {
      return null;
    }
    if (expectedKind && parsed.kind !== expectedKind) {
      return null;
    }
    return parsed as PlanCodeEnvelope<T>;
  } catch {
    return null;
  }
}

/**
 * Validates social-feel links: strictly YouTube-only (zero Instagram or TikTok).
 */
export function isYoutubeOnlyUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (host === 'www.youtube.com' ||
        host === 'youtube.com' ||
        host === 'youtu.be' ||
        host === 'm.youtube.com')
    );
  } catch {
    return false;
  }
}

/**
 * Validates stay / entry / season links: never Wikipedia photo/file pages.
 */
export function isNonWikipediaBookingUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (host.includes('wikipedia.org') || host.includes('wikimedia.org')) {
      return false;
    }
    if (path.includes('/wiki/file:')) {
      return false;
    }
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
