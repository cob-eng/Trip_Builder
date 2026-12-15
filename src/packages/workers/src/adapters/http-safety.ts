/**
 * Shared HTTP safety primitives for read-only travel provider adapters:
 *  - SSRF / credential-exfiltration prevention via strict HTTPS + host allowlist
 *  - Default network timeout via AbortSignal.timeout / AbortSignal.any
 *  - Race-free promise-queue SerialRateLimiter for polite provider spacing
 */

const LOCAL_MOCK_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Validates that a configured provider baseUrl uses HTTPS and targets an explicitly
 * allowlisted hostname (permitting http://localhost or http://127.0.0.1 strictly for local test mocks).
 * Rejects embedded URL credentials to prevent secret leakage or SSRF redirection.
 */
export function assertSafeHttpsBaseUrl(
  rawUrl: string,
  allowedHosts: readonly string[],
  adapterName = 'ProviderAdapter',
): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`${adapterName}: invalid baseUrl "${rawUrl}".`);
  }

  if (parsed.username || parsed.password) {
    throw new Error(`${adapterName}: baseUrl must not contain embedded credentials.`);
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalMock = parsed.protocol === 'http:' && LOCAL_MOCK_HOSTS.has(host);
  if (isLocalMock) {
    return cleaned;
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`${adapterName}: baseUrl must use HTTPS (got "${parsed.protocol}").`);
  }

  const normalizedAllowed = new Set(allowedHosts.map((h) => h.trim().toLowerCase()));
  if (!normalizedAllowed.has(host)) {
    throw new Error(
      `${adapterName}: baseUrl host "${host}" is not in allowed host list [${Array.from(normalizedAllowed).join(', ')}].`,
    );
  }

  return cleaned;
}

/**
 * Combines an optional caller AbortSignal with a default timeout signal (15s by default)
 * so hung upstream sockets cannot block extraction workers indefinitely.
 */
export function withDefaultTimeout(
  callerSignal?: AbortSignal,
  timeoutMs = 15_000,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(Math.max(100, timeoutMs));
  if (callerSignal !== undefined) {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

export interface SerialRateLimiterOptions {
  readonly minIntervalMs: number;
  readonly nowFn?: (() => number) | undefined;
  readonly sleepFn?: ((ms: number) => Promise<void>) | undefined;
}

/**
 * Promise-queue serialized rate limiter enforcing a strict minimum interval between
 * consecutive upstream requests even under concurrent callers.
 */
export class SerialRateLimiter {
  readonly #minIntervalMs: number;
  readonly #nowFn: () => number;
  readonly #sleepFn: (ms: number) => Promise<void>;
  #tail: Promise<void> = Promise.resolve();
  #lastRequestAtMs: number | null = null;

  constructor(options: SerialRateLimiterOptions) {
    this.#minIntervalMs = Math.max(0, options.minIntervalMs);
    this.#nowFn = options.nowFn ?? (() => Date.now());
    this.#sleepFn =
      options.sleepFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async waitTurn(): Promise<number> {
    const turn = this.#tail.then(async (): Promise<number> => {
      if (this.#lastRequestAtMs !== null) {
        const elapsed = this.#nowFn() - this.#lastRequestAtMs;
        if (elapsed < this.#minIntervalMs) {
          await this.#sleepFn(this.#minIntervalMs - elapsed);
        }
      }
      const grantedAtMs = this.#nowFn();
      this.#lastRequestAtMs = grantedAtMs;
      return grantedAtMs;
    });

    this.#tail = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  }
}
