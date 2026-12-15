import type { BookableMoney, ModeledMoney } from './money.js';

export type TruthStatus = 'live' | 'cached' | 'stale' | 'estimate' | 'gap';

export type GapReasonCode =
  | 'no_coverage'
  | 'provider_cooldown'
  | 'portal_gated'
  | 'not_researched'
  | 'beyond_booking_window'
  | 'no_bookable_option'
  | 'login_wall'
  | 'unverified_date_slot'
  | 'unaligned_dates';

export type ObservationDomain = 'flight' | 'hotel' | 'excursion';

export const STALENESS_TTL_HOURS: Readonly<Record<ObservationDomain, number>> = Object.freeze({
  flight: 1,
  hotel: 24,
  excursion: 168,
});

export interface Provenance {
  readonly provider: string;
  readonly fetchedAt: string;
  readonly expiresAt?: string;
  readonly sourceUrl?: string;
  readonly offerId?: string;
  readonly memberPrice?: boolean;
  readonly notes?: string;
}

export interface PricedItem {
  readonly id: string;
  readonly label: string;
  readonly domain: ObservationDomain;
  readonly required: boolean;
  readonly truthStatus: TruthStatus;
  readonly bookableAmount?: BookableMoney;
  readonly modeledAmount?: ModeledMoney;
  readonly gapReason?: GapReasonCode;
  readonly gapDetail?: string;
  readonly contingent?: boolean;
  readonly contingentReason?: string;
  readonly provenance?: Provenance;
}

export interface StalenessEvaluation {
  readonly domain: ObservationDomain;
  readonly ageHours: number;
  readonly ttlHours: number;
  readonly expiredByProvider: boolean;
  readonly isStale: boolean;
  readonly effectiveStatus: 'live' | 'cached' | 'stale';
}

const MS_PER_HOUR = 3_600_000;

function parseIsoTimestampMs(iso: string, fieldName: string): number {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    throw new RangeError(`Invalid ISO timestamp for ${fieldName}: "${iso}"`);
  }
  return ms;
}

/**
 * Evaluates whether a priced observation is stale based on domain TTLs:
 * flights = 1h, hotels = 24h, excursions = 168h, or provider expiresAt.
 */
export function evaluateStaleness(
  domain: ObservationDomain,
  fetchedAtIso: string,
  nowIso: string = new Date().toISOString(),
  options: {
    readonly baseStatus?: 'live' | 'cached';
    readonly expiresAtIso?: string;
    readonly ttlHoursOverride?: number;
  } = {}
): StalenessEvaluation {
  const fetchedMs = parseIsoTimestampMs(fetchedAtIso, 'fetchedAtIso');
  const nowMs = parseIsoTimestampMs(nowIso, 'nowIso');
  const ttlHours = options.ttlHoursOverride ?? STALENESS_TTL_HOURS[domain];
  if (!Number.isFinite(ttlHours) || ttlHours <= 0) {
    throw new RangeError(`ttlHours must be positive, received ${String(ttlHours)}`);
  }

  const ageHours = Math.max(0, (nowMs - fetchedMs) / MS_PER_HOUR);
  const expiredByProvider =
    options.expiresAtIso !== undefined
      ? nowMs >= parseIsoTimestampMs(options.expiresAtIso, 'expiresAtIso')
      : false;
  const isStale = ageHours > ttlHours || expiredByProvider;

  const baseStatus = options.baseStatus ?? (ageHours === 0 ? 'live' : 'cached');
  const effectiveStatus: 'live' | 'cached' | 'stale' = isStale ? 'stale' : baseStatus;

  return {
    domain,
    ageHours,
    ttlHours,
    expiredByProvider,
    isStale,
    effectiveStatus,
  };
}

export function isBookableStatus(status: TruthStatus): status is 'live' | 'cached' | 'stale' {
  return status === 'live' || status === 'cached' || status === 'stale';
}

export function resolveEffectiveStatus(
  item: PricedItem,
  nowIso?: string
): TruthStatus {
  if (item.truthStatus === 'estimate' || item.truthStatus === 'gap' || item.truthStatus === 'stale') {
    return item.truthStatus;
  }
  if (item.provenance === undefined || nowIso === undefined) {
    return item.truthStatus;
  }
  const evalOptions: {
    baseStatus: 'live' | 'cached';
    expiresAtIso?: string;
  } = {
    baseStatus: item.truthStatus,
  };
  if (item.provenance.expiresAt !== undefined) {
    evalOptions.expiresAtIso = item.provenance.expiresAt;
  }
  const evaluation = evaluateStaleness(
    item.domain,
    item.provenance.fetchedAt,
    nowIso,
    evalOptions
  );
  return evaluation.effectiveStatus;
}
