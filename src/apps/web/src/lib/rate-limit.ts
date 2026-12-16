export interface RateLimitOptions {
  readonly keyPrefix: string;
  readonly maxRequests: number;
  readonly windowMs: number;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterSec: number;
}

export interface HeaderReadableRequest {
  readonly headers: {
    get(name: string): string | null;
  };
}

const MAX_KEYS = 2_000;
const buckets = new Map<string, number[]>();

/**
 * Extracts client IP from x-forwarded-for (first hop), x-real-ip, or falls back to 'local'.
 */
export function extractClientIp(req: HeaderReadableRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const firstHop = xff.split(',')[0]?.trim();
    if (firstHop) {
      return firstHop;
    }
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  return 'local';
}

function pruneExpiredKeys(cutoffMs: number): void {
  for (const [key, timestamps] of buckets.entries()) {
    const last = timestamps[timestamps.length - 1];
    if (last === undefined || last <= cutoffMs) {
      buckets.delete(key);
    }
  }
}

function enforceCapacity(cutoffMs: number): void {
  if (buckets.size < MAX_KEYS) {
    return;
  }
  pruneExpiredKeys(cutoffMs);
  while (buckets.size >= MAX_KEYS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    buckets.delete(oldestKey);
  }
}

/**
 * Zero-dependency sliding-window per-client-IP in-memory rate limiter.
 * Caps internal Map size at 2,000 keys with expired + LRU eviction.
 */
export function checkRateLimit(
  req: HeaderReadableRequest,
  options: RateLimitOptions,
  nowMs: number = Date.now()
): RateLimitResult {
  const { keyPrefix, maxRequests, windowMs } = options;
  const clientIp = extractClientIp(req);
  const key = `${keyPrefix}:${clientIp}`;
  const cutoffMs = nowMs - windowMs;

  const existing = buckets.get(key);
  const active = existing ? existing.filter((ts) => ts > cutoffMs) : [];

  // Re-insert on touch to maintain LRU ordering in Map iteration
  if (existing !== undefined) {
    buckets.delete(key);
  }

  if (active.length >= maxRequests) {
    buckets.set(key, active);
    const oldestInWindow = active[0] ?? nowMs;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestInWindow + windowMs - nowMs) / 1000)
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  if (existing === undefined) {
    enforceCapacity(cutoffMs);
  }

  active.push(nowMs);
  buckets.set(key, active);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSec: 0,
  };
}
