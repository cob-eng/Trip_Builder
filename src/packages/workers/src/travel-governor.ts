import { createHash } from 'node:crypto';
import type { GapReason } from '@tripbuilder/db';
import { isRefreshPausedFromEnv } from './cache-first.js';
import { ProviderCooldownTracker, type CooldownSnapshot } from './cooldown.js';
import type { FreeAdapterBookability } from './adapters/fx-frankfurter.js';
import {
  hasAiGeneratedSignal,
  isCommercialSafeOpenLicense,
} from './adapters/photos-wikimedia.js';
import type { PlaceIdentityCandidate } from './adapters/places-wikivoyage-osm.js';

export type GovernorCategory = 'flight' | 'hotel' | 'excursion' | 'hop' | 'photo' | 'place' | 'fx' | 'weather' | 'event' | 'ground';
export type GovernorTruthTier = 'live' | 'cached' | 'stale' | 'estimate' | 'gap';
export type GovernorRefusalReason = 'REFRESH_PAUSED' | 'budget' | '429';

export interface GovernorRow {
  readonly id: string;
  readonly category: GovernorCategory;
  readonly city: string;
  readonly title: string;
  readonly source: string;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly truthTier: GovernorTruthTier;
  readonly priceCents: number | null;
  readonly currency: string | null;
  readonly bookability: FreeAdapterBookability;
  readonly gaps: readonly string[];
}

export interface GovernorGap {
  readonly city: string;
  readonly category: string;
  readonly reason: GapReason;
  readonly detail: string;
}

export interface GovernorLedger {
  readonly providerCalls: number;
  readonly cacheHits: number;
  readonly rateLimited: readonly string[];
  readonly coalescedHits: number;
  readonly negativeCacheHits: number;
}

export interface AdapterRegistryEntry {
  readonly providerId: string;
  readonly category: string;
  readonly keyRequired: boolean;
  readonly configured: boolean;
  readonly commercialSafe: boolean;
  readonly bookability: FreeAdapterBookability;
  readonly hasSla: boolean;
}

export interface GovernorSearchScope {
  readonly city?: string | undefined;
  readonly category?: GovernorCategory | undefined;
}

export interface GovernorSearchFilters {
  readonly truthTier?: GovernorTruthTier | undefined;
  /** Defaults to false (TRUTH-02 estimate quarantine). */
  readonly includeEstimates?: boolean | undefined;
}

export interface GovernorSearchCachedResult {
  readonly status: 'DONE' | 'PARTIAL';
  readonly rows: readonly GovernorRow[];
  readonly gaps: readonly GovernorGap[];
  readonly ledger: GovernorLedger;
}

export interface GovernorRefreshScope {
  readonly provider: string;
  readonly city: string;
  readonly category: GovernorCategory;
  readonly params?: Readonly<Record<string, unknown>> | undefined;
}

export interface GovernorRefreshOptions {
  readonly maxCalls: number;
  readonly maxTokens?: number | undefined;
  readonly reason: string;
  readonly signal?: AbortSignal | undefined;
}

export type GovernorRefreshResult =
  | {
      readonly status: 'DONE' | 'PARTIAL';
      readonly rows: readonly GovernorRow[];
      readonly gaps: readonly GovernorGap[];
      readonly ledger: GovernorLedger;
      readonly queryHash: string;
    }
  | {
      readonly status: 'REFUSED';
      readonly refusalReason: GovernorRefusalReason;
      readonly detail: string;
      readonly rows: readonly [];
      readonly gaps: readonly GovernorGap[];
      readonly ledger: GovernorLedger;
    };

export type GovernorFetchOutcome =
  | {
      readonly kind: 'rows';
      readonly provider: string;
      readonly rows: readonly GovernorRow[];
    }
  | {
      readonly kind: 'empty';
      readonly provider: string;
      readonly gapReason: GapReason;
      readonly detail: string;
    }
  | {
      readonly kind: 'rate_limited';
      readonly provider: string;
      readonly retryAfterSeconds?: number | undefined;
      readonly detail: string;
    };

export type GovernorFetchHandler = (
  scope: GovernorRefreshScope,
  signal?: AbortSignal,
) => Promise<GovernorFetchOutcome>;

export interface GovernorPhotoManifestEntry {
  readonly title: string;
  readonly imageUrl: string;
  readonly thumbUrl: string;
  readonly license: string;
  readonly artist: string;
  readonly attributionText: string;
  readonly sourcePageUrl: string;
  readonly width: number;
  readonly height: number;
  readonly localCacheAllowed: boolean;
  readonly neverUseAsBookingUrl: true;
  readonly source: string;
  readonly fetchedAt: string;
  readonly truthTier: 'live' | 'cached' | 'stale';
}

export interface GovernorForumCandidatesResult {
  readonly city: string;
  readonly category: string | null;
  readonly candidates: readonly PlaceIdentityCandidate[];
  readonly rejectedPricedCount: number;
  readonly gaps: readonly GovernorGap[];
}

export interface GovernorPhotoCandidatesResult {
  readonly subject: string;
  readonly candidates: readonly GovernorPhotoManifestEntry[];
  readonly rejectedCount: number;
  readonly gaps: readonly GovernorGap[];
}

export interface GovernorStatusSnapshot {
  readonly refreshPaused: boolean;
  readonly cooldowns: Readonly<Record<string, CooldownSnapshot>>;
  readonly ledger: {
    readonly providerCalls: number;
    readonly cacheHits: number;
    readonly rateLimited: readonly string[];
  };
  readonly cacheCoverage: {
    readonly totalRows: number;
    readonly byCategory: Readonly<Record<string, number>>;
    readonly negativeCacheEntries: number;
  };
  readonly adapters: readonly AdapterRegistryEntry[];
}

export interface TravelDataGovernorOptions {
  readonly cooldowns?: ProviderCooldownTracker | undefined;
  readonly isRefreshPaused?: (() => boolean) | undefined;
  readonly nowFn?: (() => Date) | undefined;
  readonly queryCacheTtlMs?: number | undefined;
  readonly negativeCacheTtlMs?: number | undefined;
  readonly dailyHardCallCap?: number | undefined;
  readonly fetchHandler?: GovernorFetchHandler | undefined;
  readonly initialRows?: readonly GovernorRow[] | undefined;
  readonly adapters?: readonly AdapterRegistryEntry[] | undefined;
}

function stableCanonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonicalStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableCanonicalStringify(v)}`).join(',')}}`;
}

export function computeCanonicalQueryHash(scope: GovernorRefreshScope): string {
  const canonical = stableCanonicalStringify({
    provider: scope.provider.trim().toLowerCase(),
    city: scope.city.trim().toLowerCase(),
    category: scope.category,
    params: scope.params ?? {},
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

function isProvenanceComplete(row: GovernorRow): boolean {
  return (
    row.id.trim().length > 0 &&
    row.source.trim().length > 0 &&
    row.sourceUrl.trim().length > 0 &&
    row.fetchedAt.trim().length > 0
  );
}

function hasRequiredUtmParams(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const source = parsed.searchParams.get('utm_source')?.trim();
    const medium = parsed.searchParams.get('utm_medium')?.trim();
    return Boolean(source && medium);
  } catch {
    return false;
  }
}

function isLicensedPhotoManifestValid(photo: GovernorPhotoManifestEntry): boolean {
  const isUnsplash = photo.license === 'Unsplash License';
  const licenseOk = isUnsplash || isCommercialSafeOpenLicense(photo.license);
  if (!licenseOk) {
    return false;
  }
  if (
    !photo.imageUrl.startsWith('https://') ||
    !photo.thumbUrl.startsWith('https://') ||
    !photo.sourcePageUrl.startsWith('https://') ||
    photo.artist.trim().length === 0 ||
    photo.attributionText.trim().length === 0 ||
    photo.neverUseAsBookingUrl !== true
  ) {
    return false;
  }
  if (isUnsplash) {
    // Unsplash API policy: hotlink only (localCacheAllowed must be false) + mandatory UTM referral params
    if (photo.localCacheAllowed !== false || !hasRequiredUtmParams(photo.sourcePageUrl)) {
      return false;
    }
  }
  if (hasAiGeneratedSignal(`${photo.title} ${photo.artist} ${photo.attributionText}`)) {
    return false;
  }
  return true;
}

/**
 * Phase-2 Read-Only TravelDataGovernor implementing the exact 6-tool surface from TRAVEL_AGENT.md:
 *   1. searchCached(scope, filters)
 *   2. refresh(scope, opts)
 *   3. getRows(ids)
 *   4. forumCandidates(city, category)
 *   5. photoCandidates(subject)
 *   6. status()
 *
 * Strictly read-only: NO booking, payment, cancellation, credential, or personal-data tools exist.
 */
export class TravelDataGovernor {
  readonly isReadOnly = true as const;

  readonly #cooldowns: ProviderCooldownTracker;
  readonly #isRefreshPaused: () => boolean;
  readonly #nowFn: () => Date;
  readonly #queryCacheTtlMs: number;
  readonly #negativeCacheTtlMs: number;
  readonly #dailyHardCallCap: number;
  readonly #fetchHandler: GovernorFetchHandler | undefined;
  readonly #adapters: readonly AdapterRegistryEntry[];

  readonly #rowsById = new Map<string, GovernorRow>();
  readonly #queryCache = new Map<string, { rowIds: readonly string[]; fetchedAtMs: number }>();
  readonly #negativeCache = new Map<
    string,
    { gap: GovernorGap; expiresAtMs: number }
  >();
  readonly #inFlight = new Map<string, Promise<GovernorRefreshResult>>();
  readonly #forumByCity = new Map<string, PlaceIdentityCandidate[]>();
  readonly #photosBySubject = new Map<string, GovernorPhotoManifestEntry[]>();

  #providerCalls = 0;
  #cacheHits = 0;
  #coalescedHits = 0;
  #negativeCacheHits = 0;
  readonly #rateLimitedProviders = new Set<string>();

  constructor(options: TravelDataGovernorOptions = {}) {
    this.#cooldowns = options.cooldowns ?? new ProviderCooldownTracker();
    this.#isRefreshPaused = options.isRefreshPaused ?? (() => isRefreshPausedFromEnv());
    this.#nowFn = options.nowFn ?? (() => new Date());
    this.#queryCacheTtlMs = Math.max(1_000, options.queryCacheTtlMs ?? 24 * 60 * 60 * 1000);
    this.#negativeCacheTtlMs = Math.max(1_000, options.negativeCacheTtlMs ?? 15 * 60 * 1000);
    this.#dailyHardCallCap = Math.max(1, options.dailyHardCallCap ?? 60);
    this.#fetchHandler = options.fetchHandler;
    this.#adapters = options.adapters ? [...options.adapters] : [];

    for (const row of options.initialRows ?? []) {
      if (isProvenanceComplete(row)) {
        this.#rowsById.set(row.id, row);
      }
    }
  }

  #snapshotLedger(): GovernorLedger {
    return {
      providerCalls: this.#providerCalls,
      cacheHits: this.#cacheHits,
      rateLimited: Array.from(this.#rateLimitedProviders).sort(),
      coalescedHits: this.#coalescedHits,
      negativeCacheHits: this.#negativeCacheHits,
    };
  }

  seedForumCandidates(city: string, candidates: readonly PlaceIdentityCandidate[]): void {
    const key = city.trim().toLowerCase();
    const existing = this.#forumByCity.get(key) ?? [];
    existing.push(...candidates);
    this.#forumByCity.set(key, existing);
  }

  seedPhotoCandidates(subject: string, candidates: readonly GovernorPhotoManifestEntry[]): void {
    const key = subject.trim().toLowerCase();
    const existing = this.#photosBySubject.get(key) ?? [];
    existing.push(...candidates);
    this.#photosBySubject.set(key, existing);
  }

  /**
   * Tool 1: searchCached(scope, filters) — guaranteed 0 provider calls.
   */
  searchCached(
    scope: GovernorSearchScope = {},
    filters: GovernorSearchFilters = {},
  ): GovernorSearchCachedResult {
    const includeEstimates = filters.includeEstimates === true;
    const cityNeedle = scope.city?.trim().toLowerCase();
    const matched: GovernorRow[] = [];

    for (const row of this.#rowsById.values()) {
      if (!isProvenanceComplete(row)) {
        continue;
      }
      if (!includeEstimates && row.truthTier === 'estimate') {
        continue;
      }
      if (cityNeedle && row.city.trim().toLowerCase() !== cityNeedle) {
        continue;
      }
      if (scope.category && row.category !== scope.category) {
        continue;
      }
      if (filters.truthTier && row.truthTier !== filters.truthTier) {
        continue;
      }
      matched.push(row);
    }

    if (matched.length > 0) {
      this.#cacheHits += 1;
    }

    const gaps: GovernorGap[] =
      matched.length === 0
        ? [
            {
              city: scope.city ?? 'all',
              category: scope.category ?? 'all',
              reason: 'not_researched',
              detail: 'No matching validated cached rows found; 0 provider calls made.',
            },
          ]
        : [];

    return {
      status: matched.length > 0 ? 'DONE' : 'PARTIAL',
      rows: matched,
      gaps,
      ledger: this.#snapshotLedger(),
    };
  }

  /**
   * Tool 2: refresh(scope, opts) — enforces REFRESH_PAUSED, budget caps, 429 hard stop,
   * canonical query hash deduplication, in-flight coalescing, and negative cache.
   */
  async refresh(
    scope: GovernorRefreshScope,
    opts: GovernorRefreshOptions,
  ): Promise<GovernorRefreshResult> {
    // Gate 1: REFRESH_PAUSED (checked before ANY network call)
    if (this.#isRefreshPaused()) {
      return {
        status: 'REFUSED',
        refusalReason: 'REFRESH_PAUSED',
        detail: 'REFRESH_PAUSED=true; live provider refresh refused before network call.',
        rows: [],
        gaps: [
          {
            city: scope.city,
            category: scope.category,
            reason: 'not_researched',
            detail: 'Refresh paused by REFRESH_PAUSED invariant.',
          },
        ],
        ledger: this.#snapshotLedger(),
      };
    }

    // Gate 2: Call budget & daily hard cap
    if (opts.maxCalls <= 0 || this.#providerCalls >= this.#dailyHardCallCap) {
      return {
        status: 'REFUSED',
        refusalReason: 'budget',
        detail: `Refresh refused by budget cap (maxCalls=${opts.maxCalls}, used=${this.#providerCalls}/${this.#dailyHardCallCap}).`,
        rows: [],
        gaps: [
          {
            city: scope.city,
            category: scope.category,
            reason: 'not_researched',
            detail: 'Provider call budget exhausted.',
          },
        ],
        ledger: this.#snapshotLedger(),
      };
    }

    const providerKey = scope.provider.trim().toLowerCase();
    const queryHash = computeCanonicalQueryHash(scope);
    const nowMs = this.#nowFn().getTime();

    // Canonical query cache deduplication
    const cachedQuery = this.#queryCache.get(queryHash);
    if (cachedQuery && nowMs - cachedQuery.fetchedAtMs < this.#queryCacheTtlMs) {
      this.#cacheHits += 1;
      const rows = cachedQuery.rowIds
        .map((id) => this.#rowsById.get(id))
        .filter((r): r is GovernorRow => r !== undefined);
      return {
        status: 'DONE',
        rows,
        gaps: [],
        ledger: this.#snapshotLedger(),
        queryHash,
      };
    }

    // Negative cache (avoid repeating empty/unmatched queries within negative TTL)
    const negativeHit = this.#negativeCache.get(queryHash);
    if (negativeHit && nowMs < negativeHit.expiresAtMs) {
      this.#negativeCacheHits += 1;
      return {
        status: 'PARTIAL',
        rows: [],
        gaps: [negativeHit.gap],
        ledger: this.#snapshotLedger(),
        queryHash,
      };
    }

    // Gate 3: HTTP 429 circuit-breaker check before attempting provider (using normalized providerKey)
    if (!this.#cooldowns.canAttempt(providerKey)) {
      this.#rateLimitedProviders.add(providerKey);
      return {
        status: 'REFUSED',
        refusalReason: '429',
        detail: `Provider "${providerKey}" is in HTTP 429 cooldown; refresh refused.`,
        rows: [],
        gaps: [
          {
            city: scope.city,
            category: scope.category,
            reason: 'provider_cooldown',
            detail: `Provider ${providerKey} cooldown active.`,
          },
        ],
        ledger: this.#snapshotLedger(),
      };
    }

    // In-flight coalescing: identical canonical queries share one upstream fetch
    const existingFlight = this.#inFlight.get(queryHash);
    if (existingFlight) {
      this.#coalescedHits += 1;
      return existingFlight;
    }

    if (!this.#fetchHandler) {
      return {
        status: 'PARTIAL',
        rows: [],
        gaps: [
          {
            city: scope.city,
            category: scope.category,
            reason: 'no_coverage',
            detail: 'No fetchHandler configured on TravelDataGovernor.',
          },
        ],
        ledger: this.#snapshotLedger(),
        queryHash,
      };
    }

    if (!this.#cooldowns.tryAcquireAttempt(providerKey)) {
      this.#rateLimitedProviders.add(providerKey);
      return {
        status: 'REFUSED',
        refusalReason: '429',
        detail: `Provider "${providerKey}" half-open probe already in flight or open.`,
        rows: [],
        gaps: [
          {
            city: scope.city,
            category: scope.category,
            reason: 'provider_cooldown',
            detail: `Provider ${providerKey} cooldown active.`,
          },
        ],
        ledger: this.#snapshotLedger(),
      };
    }

    const promise = (async (): Promise<GovernorRefreshResult> => {
      this.#providerCalls += 1;
      try {
        const outcome = await this.#fetchHandler!(scope, opts.signal);

        if (outcome.kind === 'rate_limited') {
          this.#cooldowns.recordRateLimit(providerKey, outcome.retryAfterSeconds);
          this.#rateLimitedProviders.add(providerKey);
          return {
            status: 'REFUSED',
            refusalReason: '429',
            detail: outcome.detail,
            rows: [],
            gaps: [
              {
                city: scope.city,
                category: scope.category,
                reason: 'provider_cooldown',
                detail: outcome.detail,
              },
            ],
            ledger: this.#snapshotLedger(),
          };
        }

        if (outcome.kind === 'empty') {
          this.#cooldowns.recordSuccess(providerKey);
          const gap: GovernorGap = {
            city: scope.city,
            category: scope.category,
            reason: outcome.gapReason,
            detail: outcome.detail,
          };
          this.#negativeCache.set(queryHash, {
            gap,
            expiresAtMs: this.#nowFn().getTime() + this.#negativeCacheTtlMs,
          });
          return {
            status: 'PARTIAL',
            rows: [],
            gaps: [gap],
            ledger: this.#snapshotLedger(),
            queryHash,
          };
        }

        this.#cooldowns.recordSuccess(providerKey);
        const validatedRows = outcome.rows.filter(isProvenanceComplete);

        if (validatedRows.length === 0) {
          const gap: GovernorGap = {
            city: scope.city,
            category: scope.category,
            reason: 'no_coverage',
            detail: 'Provider returned rows lacking required provenance fields.',
          };
          this.#negativeCache.set(queryHash, {
            gap,
            expiresAtMs: this.#nowFn().getTime() + this.#negativeCacheTtlMs,
          });
          return {
            status: 'PARTIAL',
            rows: [],
            gaps: [gap],
            ledger: this.#snapshotLedger(),
            queryHash,
          };
        }

        const storedIds: string[] = [];
        for (const row of validatedRows) {
          this.#rowsById.set(row.id, row);
          storedIds.push(row.id);
        }

        this.#queryCache.set(queryHash, {
          rowIds: storedIds,
          fetchedAtMs: this.#nowFn().getTime(),
        });

        return {
          status: 'DONE',
          rows: validatedRows,
          gaps: [],
          ledger: this.#snapshotLedger(),
          queryHash,
        };
      } catch (err: unknown) {
        this.#cooldowns.releaseProbe(providerKey);
        if (opts.signal?.aborted) {
          throw err;
        }
        const message = err instanceof Error ? err.message : String(err);
        return {
          status: 'PARTIAL',
          rows: [],
          gaps: [
            {
              city: scope.city,
              category: scope.category,
              reason: 'no_coverage',
              detail: `Provider fetch error: ${message}`,
            },
          ],
          ledger: this.#snapshotLedger(),
          queryHash,
        };
      } finally {
        this.#inFlight.delete(queryHash);
      }
    })();

    this.#inFlight.set(queryHash, promise);
    return promise;
  }

  /**
   * Tool 3: getRows(ids) — returns provenance-validated rows by ID.
   */
  getRows(ids: readonly string[]): {
    readonly rows: readonly GovernorRow[];
    readonly missingIds: readonly string[];
  } {
    const rows: GovernorRow[] = [];
    const missingIds: string[] = [];

    for (const id of ids) {
      const row = this.#rowsById.get(id);
      if (row && isProvenanceComplete(row)) {
        rows.push(row);
      } else {
        missingIds.push(id);
      }
    }

    return { rows, missingIds };
  }

  /**
   * Tool 4: forumCandidates(city, category) — candidate identities only, strictly ZERO prices!
   */
  forumCandidates(city: string, category?: string): GovernorForumCandidatesResult {
    const key = city.trim().toLowerCase();
    const catNeedle = category?.trim().toLowerCase() ?? null;
    const raw = this.#forumByCity.get(key) ?? [];

    const candidates: PlaceIdentityCandidate[] = [];
    let rejectedPricedCount = 0;

    for (const item of raw) {
      if (catNeedle && item.category.trim().toLowerCase() !== catNeedle) {
        continue;
      }
      // Enforce EXC-01: forum/discovery candidates MUST carry zero prices (priceCents === null)
      if (item.priceCents !== null || item.bookability !== 'identity_only') {
        rejectedPricedCount += 1;
        continue;
      }
      candidates.push(item);
    }

    const gaps: GovernorGap[] =
      candidates.length === 0
        ? [
            {
              city,
              category: category ?? 'place',
              reason: 'not_researched',
              detail: `No identity-only forum/discovery candidates cached for "${city}".`,
            },
          ]
        : [];

    return {
      city,
      category: category ?? null,
      candidates,
      rejectedPricedCount,
      gaps,
    };
  }

  /**
   * Tool 5: photoCandidates(subject) — licensed manifest only; rejects unattributed, AI-tagged, or duplicate URLs.
   */
  photoCandidates(subject: string): GovernorPhotoCandidatesResult {
    const key = subject.trim().toLowerCase();
    const raw = this.#photosBySubject.get(key) ?? [];
    const seenUrls = new Set<string>();
    const candidates: GovernorPhotoManifestEntry[] = [];
    let rejectedCount = 0;

    for (const photo of raw) {
      if (
        !isLicensedPhotoManifestValid(photo) ||
        seenUrls.has(photo.imageUrl) ||
        seenUrls.has(photo.sourcePageUrl)
      ) {
        rejectedCount += 1;
        continue;
      }
      seenUrls.add(photo.imageUrl);
      seenUrls.add(photo.sourcePageUrl);
      candidates.push(photo);
    }

    const gaps: GovernorGap[] =
      candidates.length === 0
        ? [
            {
              city: subject,
              category: 'photo',
              reason: 'no_coverage',
              detail: `No licensed, attributed, non-AI photo candidates qualified for "${subject}".`,
            },
          ]
        : [];

    return {
      subject,
      candidates,
      rejectedCount,
      gaps,
    };
  }

  /**
   * Tool 6: status() — returns refreshPaused, active cooldowns, ledger, cache coverage, and adapter capability registry.
   */
  status(): GovernorStatusSnapshot {
    const byCategory: Record<string, number> = {};
    for (const row of this.#rowsById.values()) {
      byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
    }

    return {
      refreshPaused: this.#isRefreshPaused(),
      cooldowns: this.#cooldowns.snapshotAll(),
      ledger: {
        providerCalls: this.#providerCalls,
        cacheHits: this.#cacheHits,
        rateLimited: Array.from(this.#rateLimitedProviders).sort(),
      },
      cacheCoverage: {
        totalRows: this.#rowsById.size,
        byCategory,
        negativeCacheEntries: this.#negativeCache.size,
      },
      adapters: this.#adapters,
    };
  }
}
