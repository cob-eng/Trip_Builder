import {
  addBookableMoney,
  addModeledMoney,
  createBookableMoney,
  createModeledMoney,
  type BookableMoney,
  type CurrencyCode,
  type ModeledMoney,
} from './money.js';
import {
  isBookableStatus,
  resolveEffectiveStatus,
  type GapReasonCode,
  type ObservationDomain,
  type PricedItem,
  type TruthStatus,
} from './status.js';

export interface ReconcileLedgerOptions {
  readonly currency: CurrencyCode;
  readonly nowIso?: string;
  /**
   * When false, stale observations are quarantined as gaps ('provider_cooldown' / stale)
   * rather than summed into bookableTotal. Default: true (included with staleItemIds flagged).
   */
  readonly includeStaleInBookable?: boolean;
}

export interface NamedGap {
  readonly itemId: string;
  readonly label: string;
  readonly domain: ObservationDomain;
  readonly reason: GapReasonCode;
  readonly detail?: string;
  readonly required: boolean;
}

export interface QuarantinedEstimate {
  readonly itemId: string;
  readonly label: string;
  readonly domain: ObservationDomain;
  readonly amount: ModeledMoney;
  readonly required: boolean;
}

export interface ContingentEntry {
  readonly itemId: string;
  readonly label: string;
  readonly domain: ObservationDomain;
  readonly truthStatus: TruthStatus;
  readonly amount: BookableMoney;
  readonly reason?: string;
}

export interface LedgerReconciliation {
  readonly currency: CurrencyCode;
  /** Strictly non-contingent bookable items ONLY. NEVER includes estimate or gap dollars. */
  readonly bookableTotal: BookableMoney;
  readonly bookableItems: readonly PricedItem[];
  readonly staleItemIds: readonly string[];
  /** Quarantined estimates kept completely separate from bookableTotal. */
  readonly quarantinedEstimates: readonly QuarantinedEstimate[];
  readonly quarantinedEstimateTotal: ModeledMoney;
  /** Contingent credits or conditional items kept separate from committed bookableTotal. */
  readonly contingentItems: readonly ContingentEntry[];
  readonly contingentTotal: BookableMoney;
  /** Explicit named gaps (missing / unverified / unaligned items). */
  readonly gaps: readonly NamedGap[];
  readonly missingRequiredLabels: readonly string[];
  readonly isPartial: boolean;
  /**
   * "Bookable total" when all required items are bookable;
   * "Partial total — <missing> excluded" whenever any required item is a gap or quarantined estimate.
   */
  readonly totalLabel: string;
  readonly bookableCoverageRatio: number;
}

/**
 * Reconciles a list of PricedItems under strict truth-quarantine rules:
 * 1. NEVER adds 'estimate' or 'gap' dollars into bookableTotal.
 * 2. Separates contingent credits/items out of committed bookableTotal.
 * 3. Relabels "Partial total — <missing> excluded" whenever any required item is missing or unverified.
 * 4. Produces an explicit named gaps list.
 */
export function reconcileLedger(
  items: readonly PricedItem[],
  options: ReconcileLedgerOptions
): LedgerReconciliation {
  const { currency, nowIso, includeStaleInBookable = true } = options;

  let bookableTotal = createBookableMoney(0, currency);
  let quarantinedEstimateTotal = createModeledMoney(0, currency);
  let contingentTotal = createBookableMoney(0, currency);

  const bookableItems: PricedItem[] = [];
  const staleItemIds: string[] = [];
  const quarantinedEstimates: QuarantinedEstimate[] = [];
  const contingentItems: ContingentEntry[] = [];
  const gaps: NamedGap[] = [];
  const missingRequiredLabels: string[] = [];

  let requiredCount = 0;
  let requiredBookableCount = 0;

  for (const item of items) {
    const effectiveStatus = resolveEffectiveStatus(item, nowIso);
    const isRequiredNonContingent = item.required && item.contingent !== true;
    if (isRequiredNonContingent) {
      requiredCount += 1;
    }

    // Rule 1: Estimates are strictly quarantined — NEVER enter bookableTotal
    if (effectiveStatus === 'estimate') {
      const modeledAmount =
        item.modeledAmount ?? createModeledMoney(0, currency);
      quarantinedEstimates.push({
        itemId: item.id,
        label: item.label,
        domain: item.domain,
        amount: modeledAmount,
        required: item.required,
      });
      quarantinedEstimateTotal = addModeledMoney(
        quarantinedEstimateTotal,
        modeledAmount
      );
      if (isRequiredNonContingent) {
        missingRequiredLabels.push(item.label);
      }
      continue;
    }

    // Rule 2: Gaps (or stale items when includeStaleInBookable === false, or missing bookableAmount)
    const treatStaleAsGap = effectiveStatus === 'stale' && !includeStaleInBookable;
    if (
      effectiveStatus === 'gap' ||
      treatStaleAsGap ||
      !isBookableStatus(effectiveStatus) ||
      item.bookableAmount === undefined
    ) {
      const reason: GapReasonCode =
        item.gapReason ??
        (treatStaleAsGap ? 'provider_cooldown' : 'no_bookable_option');
      const gapEntry: NamedGap =
        item.gapDetail !== undefined
          ? {
              itemId: item.id,
              label: item.label,
              domain: item.domain,
              reason,
              detail: item.gapDetail,
              required: item.required,
            }
          : {
              itemId: item.id,
              label: item.label,
              domain: item.domain,
              reason,
              required: item.required,
            };
      gaps.push(gapEntry);
      if (isRequiredNonContingent) {
        missingRequiredLabels.push(item.label);
      }
      continue;
    }

    // Rule 3: Contingent items/credits are tracked separately from committed bookableTotal
    if (item.contingent === true) {
      const contingentEntry: ContingentEntry =
        item.contingentReason !== undefined
          ? {
              itemId: item.id,
              label: item.label,
              domain: item.domain,
              truthStatus: effectiveStatus,
              amount: item.bookableAmount,
              reason: item.contingentReason,
            }
          : {
              itemId: item.id,
              label: item.label,
              domain: item.domain,
              truthStatus: effectiveStatus,
              amount: item.bookableAmount,
            };
      contingentItems.push(contingentEntry);
      contingentTotal = addBookableMoney(contingentTotal, item.bookableAmount);
      continue;
    }

    // Rule 4: Genuine bookable item (live, cached, or permitted stale)
    bookableTotal = addBookableMoney(bookableTotal, item.bookableAmount);
    bookableItems.push({ ...item, truthStatus: effectiveStatus });
    if (effectiveStatus === 'stale') {
      staleItemIds.push(item.id);
    }
    if (isRequiredNonContingent) {
      requiredBookableCount += 1;
    }
  }

  const isPartial = missingRequiredLabels.length > 0;
  const totalLabel = isPartial
    ? `Partial total — ${missingRequiredLabels.join(', ')} excluded`
    : 'Bookable total';

  const bookableCoverageRatio =
    requiredCount === 0 ? 1 : requiredBookableCount / requiredCount;

  return {
    currency,
    bookableTotal,
    bookableItems,
    staleItemIds,
    quarantinedEstimates,
    quarantinedEstimateTotal,
    contingentItems,
    contingentTotal,
    gaps,
    missingRequiredLabels,
    isPartial,
    totalLabel,
    bookableCoverageRatio,
  };
}
