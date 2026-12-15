export type ClaimKind =
  | 'bookable'
  | 'least_money'
  | 'planning_estimate'
  | 'modeled_comparison';

export interface BookabilityAudit {
  readonly trackABookable: number;
  readonly trackBBookable: number;
  readonly totalLineItems?: number;
  readonly withinTwoPctRatio: number;
  readonly p0Count: number;
  readonly auditedAt?: string;
}

export interface ClaimEvaluation {
  readonly allowed: boolean;
  readonly claim: ClaimKind;
  readonly copy: string;
  readonly fallbackCopy: string;
  readonly failedChecks: readonly string[];
}

export const CLAIM_CEILING_THRESHOLDS = Object.freeze({
  minTrackABookable: 14,
  minTrackBBookable: 14,
  minWithinTwoPctRatio: 0.9,
  maxP0Count: 0,
});

const DEFAULT_ALLOWED_COPY: Readonly<Record<ClaimKind, string>> = Object.freeze({
  bookable: 'Verified bookable across audited components',
  least_money: 'Verified lowest-cost bookable option',
  planning_estimate: 'Planning estimate — live checkout verification not yet completed',
  modeled_comparison: 'Modeled comparison — quarantined estimates, not a bookable quote',
});

const SAFE_FALLBACK_COPY: Readonly<Record<ClaimKind, string>> = Object.freeze({
  bookable:
    'Planning range — not yet verified bookable across all components (live checkout verification pending)',
  least_money:
    'Modeled cost comparison — cannot claim lowest bookable price until live verification passes all gates',
  planning_estimate: 'Planning estimate — live checkout verification not yet completed',
  modeled_comparison: 'Modeled comparison — quarantined estimates, not a bookable quote',
});

/**
 * Enforces the Bookability Proof claim ceiling:
 * Blocks "bookable" or "least_money" claims unless:
 *   trackABookable >= 14 &&
 *   trackBBookable >= 14 &&
 *   withinTwoPctRatio >= 0.9 &&
 *   p0Count === 0
 *
 * Returns safe fallback copy whenever any gate fails.
 */
export function assertClaimAllowed(
  claim: ClaimKind,
  bookabilityAudit: BookabilityAudit,
  requestedCopy?: string
): ClaimEvaluation {
  const fallbackCopy = SAFE_FALLBACK_COPY[claim];

  if (claim === 'planning_estimate' || claim === 'modeled_comparison') {
    return {
      allowed: true,
      claim,
      copy: requestedCopy ?? DEFAULT_ALLOWED_COPY[claim],
      fallbackCopy,
      failedChecks: [],
    };
  }

  const failedChecks: string[] = [];

  if (
    !Number.isFinite(bookabilityAudit.trackABookable) ||
    bookabilityAudit.trackABookable < CLAIM_CEILING_THRESHOLDS.minTrackABookable
  ) {
    failedChecks.push(
      `Track A artifact bookability ${String(bookabilityAudit.trackABookable)} < ${String(CLAIM_CEILING_THRESHOLDS.minTrackABookable)}`
    );
  }

  if (
    !Number.isFinite(bookabilityAudit.trackBBookable) ||
    bookabilityAudit.trackBBookable < CLAIM_CEILING_THRESHOLDS.minTrackBBookable
  ) {
    failedChecks.push(
      `Track B market bookability ${String(bookabilityAudit.trackBBookable)} < ${String(CLAIM_CEILING_THRESHOLDS.minTrackBBookable)}`
    );
  }

  if (
    !Number.isFinite(bookabilityAudit.withinTwoPctRatio) ||
    bookabilityAudit.withinTwoPctRatio < CLAIM_CEILING_THRESHOLDS.minWithinTwoPctRatio
  ) {
    failedChecks.push(
      `Within-2% quote accuracy ratio ${String(bookabilityAudit.withinTwoPctRatio)} < ${String(CLAIM_CEILING_THRESHOLDS.minWithinTwoPctRatio)}`
    );
  }

  if (
    !Number.isFinite(bookabilityAudit.p0Count) ||
    bookabilityAudit.p0Count !== CLAIM_CEILING_THRESHOLDS.maxP0Count
  ) {
    failedChecks.push(
      `Open P0 count ${String(bookabilityAudit.p0Count)} !== ${String(CLAIM_CEILING_THRESHOLDS.maxP0Count)}`
    );
  }

  const allowed = failedChecks.length === 0;
  return {
    allowed,
    claim,
    copy: allowed ? (requestedCopy ?? DEFAULT_ALLOWED_COPY[claim]) : fallbackCopy,
    fallbackCopy,
    failedChecks,
  };
}
