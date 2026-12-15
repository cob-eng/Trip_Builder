export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CooldownConfig {
  /** Initial backoff delay on first HTTP 429 (milliseconds). Default: 30_000 ms (30s). */
  readonly baseDelayMs: number;
  /** Maximum backoff delay cap including jitter (milliseconds). Default: 1_800_000 ms (30m). */
  readonly maxDelayMs: number;
  /** Bounded positive jitter fraction in [0, 1]. Default: 0.25 (up to +25%, still capped by maxDelayMs). */
  readonly jitterRatio: number;
  /** Injectable clock for deterministic testing. */
  readonly nowFn?: (() => number) | undefined;
  /** Injectable PRNG returning [0, 1) for deterministic jitter testing. */
  readonly randomFn?: (() => number) | undefined;
}

export interface CooldownSnapshot {
  readonly provider: string;
  readonly state: CircuitState;
  readonly consecutive429s: number;
  readonly total429Count: number;
  readonly cooldownUntilMs: number | null;
  readonly last429AtMs: number | null;
  readonly probeInFlight: boolean;
}

interface MutableProviderState {
  consecutive429s: number;
  total429Count: number;
  cooldownUntilMs: number | null;
  last429AtMs: number | null;
  probeInFlight: boolean;
}

const DEFAULT_COOLDOWN_CONFIG: Required<Pick<CooldownConfig, 'baseDelayMs' | 'maxDelayMs' | 'jitterRatio'>> = {
  baseDelayMs: 30_000,
  maxDelayMs: 1_800_000,
  jitterRatio: 0.25,
};

/**
 * Per-provider HTTP 429 exponential backoff tracker with bounded jitter cap
 * and circuit-breaker state machine ('closed' -> 'open' -> 'half_open' -> 'closed').
 */
export class ProviderCooldownTracker {
  readonly #baseDelayMs: number;
  readonly #maxDelayMs: number;
  readonly #jitterRatio: number;
  readonly #nowFn: () => number;
  readonly #randomFn: () => number;
  readonly #states = new Map<string, MutableProviderState>();

  constructor(config: Partial<CooldownConfig> = {}) {
    this.#baseDelayMs = Math.max(100, config.baseDelayMs ?? DEFAULT_COOLDOWN_CONFIG.baseDelayMs);
    this.#maxDelayMs = Math.max(this.#baseDelayMs, config.maxDelayMs ?? DEFAULT_COOLDOWN_CONFIG.maxDelayMs);
    this.#jitterRatio = Math.min(1, Math.max(0, config.jitterRatio ?? DEFAULT_COOLDOWN_CONFIG.jitterRatio));
    this.#nowFn = config.nowFn ?? (() => Date.now());
    this.#randomFn = config.randomFn ?? (() => Math.random());
  }

  #getOrCreate(provider: string): MutableProviderState {
    const existing = this.#states.get(provider);
    if (existing) {
      return existing;
    }
    const created: MutableProviderState = {
      consecutive429s: 0,
      total429Count: 0,
      cooldownUntilMs: null,
      last429AtMs: null,
      probeInFlight: false,
    };
    this.#states.set(provider, created);
    return created;
  }

  #computeState(entry: MutableProviderState, nowMs: number): CircuitState {
    if (entry.cooldownUntilMs === null) {
      return 'closed';
    }
    if (nowMs < entry.cooldownUntilMs) {
      return 'open';
    }
    return 'half_open';
  }

  /**
   * Returns current circuit-breaker state for a provider without mutating state.
   */
  getState(provider: string): CircuitState {
    const entry = this.#states.get(provider);
    if (!entry) {
      return 'closed';
    }
    return this.#computeState(entry, this.#nowFn());
  }

  /**
   * Returns true if the provider is eligible to accept a search request now.
   * When 'half_open', allows only a single probe request at a time to prevent stampedes.
   */
  canAttempt(provider: string): boolean {
    const entry = this.#states.get(provider);
    if (!entry) {
      return true;
    }
    const state = this.#computeState(entry, this.#nowFn());
    if (state === 'open') {
      return false;
    }
    if (state === 'half_open') {
      return !entry.probeInFlight;
    }
    return true;
  }

  /**
   * Atomically claims a half-open probe slot (or approves a closed-circuit request).
   * Returns false if the circuit is open or another half-open probe is already running.
   */
  tryAcquireAttempt(provider: string): boolean {
    const entry = this.#getOrCreate(provider);
    const state = this.#computeState(entry, this.#nowFn());
    if (state === 'open') {
      return false;
    }
    if (state === 'half_open') {
      if (entry.probeInFlight) {
        return false;
      }
      entry.probeInFlight = true;
      return true;
    }
    return true;
  }

  /**
   * Releases an in-flight half-open probe on non-429 transient error without resetting backoff.
   */
  releaseProbe(provider: string): void {
    const entry = this.#states.get(provider);
    if (entry) {
      entry.probeInFlight = false;
    }
  }

  /**
   * Records an HTTP 429 rate-limit response and opens the provider's circuit
   * using exponential backoff with bounded jitter cap (respecting Retry-After when longer).
   */
  recordRateLimit(provider: string, retryAfterSeconds?: number): CooldownSnapshot {
    const nowMs = this.#nowFn();
    const entry = this.#getOrCreate(provider);
    entry.consecutive429s += 1;
    entry.total429Count += 1;
    entry.last429AtMs = nowMs;
    entry.probeInFlight = false;

    const exponent = Math.min(20, entry.consecutive429s - 1);
    const rawBackoffMs = Math.min(this.#maxDelayMs, this.#baseDelayMs * 2 ** exponent);
    const clampedRandom = Math.min(0.999999, Math.max(0, this.#randomFn()));
    const jitterMs = Math.floor(rawBackoffMs * this.#jitterRatio * clampedRandom);
    const backoffWithJitterMs = Math.min(this.#maxDelayMs, rawBackoffMs + jitterMs);

    const retryAfterMs =
      retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.min(this.#maxDelayMs, Math.ceil(retryAfterSeconds * 1000))
        : 0;

    const effectiveDelayMs = Math.max(backoffWithJitterMs, retryAfterMs);
    entry.cooldownUntilMs = nowMs + effectiveDelayMs;

    return this.getSnapshot(provider);
  }

  /**
   * Records a successful response and closes the circuit (resets consecutive 429 counter).
   */
  recordSuccess(provider: string): CooldownSnapshot {
    const entry = this.#getOrCreate(provider);
    entry.consecutive429s = 0;
    entry.cooldownUntilMs = null;
    entry.probeInFlight = false;
    return this.getSnapshot(provider);
  }

  /**
   * Hydrates cooldown state from persisted provider_refresh_runs on worker startup.
   */
  seedFromPersistence(provider: string, cooldownUntil: Date, http429Count = 1): void {
    const nowMs = this.#nowFn();
    const untilMs = cooldownUntil.getTime();
    if (untilMs <= nowMs) {
      return;
    }
    const entry = this.#getOrCreate(provider);
    if (entry.cooldownUntilMs === null || untilMs > entry.cooldownUntilMs) {
      entry.cooldownUntilMs = untilMs;
    }
    entry.consecutive429s = Math.max(entry.consecutive429s, Math.max(1, http429Count));
    entry.total429Count = Math.max(entry.total429Count, Math.max(1, http429Count));
  }

  getCooldownUntil(provider: string): Date | null {
    const entry = this.#states.get(provider);
    if (!entry || entry.cooldownUntilMs === null) {
      return null;
    }
    if (this.#nowFn() >= entry.cooldownUntilMs) {
      return null;
    }
    return new Date(entry.cooldownUntilMs);
  }

  getSnapshot(provider: string): CooldownSnapshot {
    const nowMs = this.#nowFn();
    const entry = this.#states.get(provider);
    if (!entry) {
      return {
        provider,
        state: 'closed',
        consecutive429s: 0,
        total429Count: 0,
        cooldownUntilMs: null,
        last429AtMs: null,
        probeInFlight: false,
      };
    }
    return {
      provider,
      state: this.#computeState(entry, nowMs),
      consecutive429s: entry.consecutive429s,
      total429Count: entry.total429Count,
      cooldownUntilMs: entry.cooldownUntilMs,
      last429AtMs: entry.last429AtMs,
      probeInFlight: entry.probeInFlight,
    };
  }

  snapshotAll(): Record<string, CooldownSnapshot> {
    const out: Record<string, CooldownSnapshot> = {};
    for (const provider of this.#states.keys()) {
      out[provider] = this.getSnapshot(provider);
    }
    return out;
  }
}
