import {
  clearProviderCooldown,
  getSharedPool,
  readProviderCooldowns,
  upsertProviderCooldown,
  type ProviderCooldownRow,
  type QueryExecutor,
  type UpsertProviderCooldownInput,
} from '@tripbuilder/db';

export type CircuitState = 'closed' | 'open' | 'half_open';

export const DEFAULT_COOLDOWN_L1_CACHE_TTL_MS = 10_000;

export interface CooldownPersistenceStore {
  readCooldowns(): Promise<readonly ProviderCooldownRow[]>;
  upsertCooldown(input: UpsertProviderCooldownInput): Promise<ProviderCooldownRow>;
  clearCooldown?(providerId: string): Promise<void>;
}

export function createDbCooldownStore(db: QueryExecutor): CooldownPersistenceStore {
  return {
    readCooldowns: () => readProviderCooldowns(db),
    upsertCooldown: (input) => upsertProviderCooldown(db, input),
    clearCooldown: (providerId) => clearProviderCooldown(db, providerId),
  };
}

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
  /** Optional DB-backed persistence store (provider_cooldown_state) for multi-instance serverless sync. */
  readonly persistence?: CooldownPersistenceStore | undefined;
  /** L1 in-memory cache TTL in ms before re-querying DB persistence. Default: 10_000 ms (10s). */
  readonly l1CacheTtlMs?: number | undefined;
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
 * Per-provider HTTP 429 exponential backoff tracker with bounded jitter cap,
 * circuit-breaker state machine ('closed' -> 'open' -> 'half_open' -> 'closed'),
 * and optional 10s L1-cached PostgreSQL persistence (provider_cooldown_state).
 */
export class ProviderCooldownTracker {
  readonly #baseDelayMs: number;
  readonly #maxDelayMs: number;
  readonly #jitterRatio: number;
  readonly #nowFn: () => number;
  readonly #randomFn: () => number;
  readonly #persistence: CooldownPersistenceStore | undefined;
  readonly #l1CacheTtlMs: number;
  readonly #states = new Map<string, MutableProviderState>();
  #lastDbSyncMs: number | null = null;

  constructor(config: Partial<CooldownConfig> = {}) {
    this.#baseDelayMs = Math.max(100, config.baseDelayMs ?? DEFAULT_COOLDOWN_CONFIG.baseDelayMs);
    this.#maxDelayMs = Math.max(this.#baseDelayMs, config.maxDelayMs ?? DEFAULT_COOLDOWN_CONFIG.maxDelayMs);
    this.#jitterRatio = Math.min(1, Math.max(0, config.jitterRatio ?? DEFAULT_COOLDOWN_CONFIG.jitterRatio));
    this.#nowFn = config.nowFn ?? (() => Date.now());
    this.#randomFn = config.randomFn ?? (() => Math.random());
    this.#persistence = config.persistence;
    this.#l1CacheTtlMs = Math.max(0, config.l1CacheTtlMs ?? DEFAULT_COOLDOWN_L1_CACHE_TTL_MS);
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
   * Synchronizes in-memory L1 state from persisted provider_cooldown_state when the 10s L1 cache expires.
   * Safely falls back to local in-memory state if DB persistence is unset or unavailable.
   */
  async syncFromDb(force = false): Promise<{ synced: boolean; degraded: boolean }> {
    if (!this.#persistence) {
      return { synced: false, degraded: false };
    }
    const nowMs = this.#nowFn();
    if (
      !force &&
      this.#lastDbSyncMs !== null &&
      nowMs - this.#lastDbSyncMs < this.#l1CacheTtlMs
    ) {
      return { synced: true, degraded: false };
    }

    try {
      const rows = await this.#persistence.readCooldowns();
      const syncTimeMs = this.#nowFn();
      for (const row of rows) {
        const untilMs = row.cooldownUntil.getTime();
        if (untilMs > syncTimeMs) {
          this.seedFromPersistence(row.providerId, row.cooldownUntil, row.consecutiveHits);
        } else {
          const local = this.#states.get(row.providerId);
          if (
            local &&
            local.cooldownUntilMs !== null &&
            local.cooldownUntilMs <= syncTimeMs &&
            (local.last429AtMs === null || row.updatedAt.getTime() > local.last429AtMs)
          ) {
            local.cooldownUntilMs = null;
            local.consecutive429s = 0;
            local.probeInFlight = false;
          }
        }
      }
      this.#lastDbSyncMs = syncTimeMs;
      return { synced: true, degraded: false };
    } catch {
      return { synced: false, degraded: true };
    }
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

  async canAttemptWithDb(provider: string): Promise<boolean> {
    await this.syncFromDb(false);
    return this.canAttempt(provider);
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
   * Records an HTTP 429 rate limit locally and persists to provider_cooldown_state when DB is configured.
   */
  async recordRateLimitWithDb(
    provider: string,
    retryAfterSeconds?: number,
    lastError?: string,
  ): Promise<CooldownSnapshot> {
    const localSnap = this.recordRateLimit(provider, retryAfterSeconds);
    if (!this.#persistence || localSnap.cooldownUntilMs === null) {
      return localSnap;
    }
    try {
      const saved = await this.#persistence.upsertCooldown({
        providerId: provider,
        httpStatus: 429,
        cooldownUntil: new Date(localSnap.cooldownUntilMs),
        lastError: lastError ?? null,
      });
      const entry = this.#getOrCreate(provider);
      entry.cooldownUntilMs = Math.max(entry.cooldownUntilMs ?? 0, saved.cooldownUntil.getTime());
      entry.consecutive429s = Math.max(entry.consecutive429s, saved.consecutiveHits);
      this.#lastDbSyncMs = this.#nowFn();
      return this.getSnapshot(provider);
    } catch {
      return localSnap;
    }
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

  async recordSuccessWithDb(provider: string): Promise<CooldownSnapshot> {
    const localSnap = this.recordSuccess(provider);
    if (!this.#persistence?.clearCooldown) {
      return localSnap;
    }
    try {
      await this.#persistence.clearCooldown(provider);
      this.#lastDbSyncMs = this.#nowFn();
    } catch {
      // Conservative fallback to local memory when DB is unavailable.
    }
    return localSnap;
  }

  /**
   * Hydrates cooldown state from persisted provider_refresh_runs or provider_cooldown_state.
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

  async getSnapshotWithDb(provider: string): Promise<CooldownSnapshot> {
    await this.syncFromDb(false);
    return this.getSnapshot(provider);
  }

  snapshotAll(): Record<string, CooldownSnapshot> {
    const out: Record<string, CooldownSnapshot> = {};
    for (const provider of this.#states.keys()) {
      out[provider] = this.getSnapshot(provider);
    }
    return out;
  }

  async snapshotAllWithDb(): Promise<Record<string, CooldownSnapshot>> {
    await this.syncFromDb(false);
    return this.snapshotAll();
  }
}

/**
 * Reads persisted provider_cooldown_state rows via the shared Fluid Compute pool
 * under a strict AbortSignal / timeout deadline (default 5,000ms).
 */
export async function fetchPersistedProviderCooldowns(
  options: {
    readonly signal?: AbortSignal | undefined;
    readonly timeoutMs?: number | undefined;
  } = {},
): Promise<readonly ProviderCooldownRow[]> {
  const timeoutMs = options.timeoutMs ?? 5_000;
  const signal = options.signal ?? AbortSignal.timeout(timeoutMs);

  if (signal.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new Error('Cooldown status query aborted');
  }

  const pool = getSharedPool();
  return await new Promise<readonly ProviderCooldownRow[]>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (!settled) {
        settled = true;
        reject(
          signal.reason instanceof Error
            ? signal.reason
            : new Error(`Cooldown status query timed out after ${timeoutMs}ms`),
        );
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });

    readProviderCooldowns(pool)
      .then((rows) => {
        if (!settled) {
          settled = true;
          signal.removeEventListener('abort', onAbort);
          resolve(rows);
        }
      })
      .catch((err: unknown) => {
        if (!settled) {
          settled = true;
          signal.removeEventListener('abort', onAbort);
          reject(err);
        }
      });
  });
}
