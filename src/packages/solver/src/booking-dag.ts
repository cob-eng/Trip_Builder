/**
 * Booking Action DAG ordering & mandatory 5-point Transfer Guardrail.
 *
 * Canonical ordering:
 *   refundable holds -> confirm availability -> verify terms ->
 *   transfer points (5-point gated) -> book award -> book cash -> apply credit
 *
 * Pure TypeScript (zero Node/DOM deps). Never executes bookings or transfers.
 */

export type BookingActionKind =
  | 'hold'
  | 'confirm_availability'
  | 'verify_terms'
  | 'transfer_points'
  | 'book_award'
  | 'book_cash'
  | 'apply_credit';

export type IrreversibilityLevel = 'reversible' | 'costly' | 'irreversible';

export type InventoryConfidence = 'held' | 'seen' | 'estimated' | 'modeled';

export interface TransferGuardrailInput {
  /** Point 1: Live award space confirmed (never modeled/estimated) */
  readonly awardSpaceConfirmed: boolean;
  readonly inventoryConfidence: InventoryConfidence;
  readonly checkedAtIso?: string;
  readonly nowIso?: string;
  readonly maxFreshnessMinutes?: number;
  /** Point 2: Exact seat count >= required travelers */
  readonly seatsAvailable: number;
  readonly travelersRequired: number;
  /** Point 3: Taxes, carrier surcharges, and transfer fees verified */
  readonly feesChecked: boolean;
  /** Point 4: Award cancellation / redeposit / change terms verified */
  readonly cancellationTermsChecked: boolean;
  /** Point 5: Explicit human confirmation before irreversible points transfer */
  readonly humanConfirmedIrreversibleTransfer: boolean;
}

export interface TransferGuardrailResult {
  readonly passed: boolean;
  readonly checks: {
    readonly confirmedAwardSpace: boolean;
    readonly exactSeatCount: boolean;
    readonly checkedFees: boolean;
    readonly cancellationTerms: boolean;
    readonly humanConfirmation: boolean;
  };
  readonly failedChecks: readonly string[];
}

export interface BookingActionInput {
  readonly id: string;
  readonly kind: BookingActionKind;
  readonly label: string;
  readonly dependsOn?: readonly string[];
  readonly irreversibility: IrreversibilityLevel;
  /** Required for 'transfer_points' actions; fails closed if omitted */
  readonly transferGuardrail?: TransferGuardrailInput;
}

export interface ScheduledBookingAction {
  readonly id: string;
  readonly kind: BookingActionKind;
  readonly label: string;
  readonly dependsOn: readonly string[];
  readonly irreversibility: IrreversibilityLevel;
  readonly orderIndex: number;
  readonly guardrail?: TransferGuardrailResult;
  readonly blocked: boolean;
  readonly blockedReasons: readonly string[];
}

export interface BookingDagPlan {
  readonly orderedActions: readonly ScheduledBookingAction[];
  readonly hasBlockedActions: boolean;
  readonly blockedActionIds: readonly string[];
}

const CANONICAL_KIND_PRIORITY: Readonly<Record<BookingActionKind, number>> = Object.freeze({
  hold: 0,
  confirm_availability: 1,
  verify_terms: 2,
  transfer_points: 3,
  book_award: 4,
  book_cash: 5,
  apply_credit: 6,
});

const MS_PER_MINUTE = 60_000;

/**
 * Evaluates the mandatory 5-point Transfer Guardrail before any irreversible points transfer:
 *   1. Confirmed live/held award space (never modeled/estimated; fresh within window)
 *   2. Exact seat count >= travelersRequired
 *   3. Fees (taxes/surcharges) checked
 *   4. Cancellation / redeposit terms checked
 *   5. Explicit human confirmation obtained
 */
export function evaluateTransferGuardrail(
  input: TransferGuardrailInput
): TransferGuardrailResult {
  const failedChecks: string[] = [];

  // Point 1: Confirmed live award space (plus freshness check if timestamps provided)
  let freshnessOk = true;
  if (input.checkedAtIso !== undefined && input.nowIso !== undefined) {
    const checkedMs = Date.parse(input.checkedAtIso);
    const nowMs = Date.parse(input.nowIso);
    const maxMin = input.maxFreshnessMinutes ?? 15;
    if (!Number.isFinite(checkedMs) || !Number.isFinite(nowMs)) {
      freshnessOk = false;
      failedChecks.push('Point 1 failed: invalid award check timestamp');
    } else {
      const ageMin = (nowMs - checkedMs) / MS_PER_MINUTE;
      if (ageMin > maxMin) {
        freshnessOk = false;
        failedChecks.push(
          `Point 1 failed: award availability check is stale (${String(Math.round(ageMin))}m > ${String(maxMin)}m)`
        );
      }
    }
  }

  const liveConfidence =
    input.inventoryConfidence === 'seen' || input.inventoryConfidence === 'held';
  const confirmedAwardSpace =
    input.awardSpaceConfirmed && liveConfidence && freshnessOk;
  if (!input.awardSpaceConfirmed || !liveConfidence) {
    failedChecks.push(
      `Point 1 failed: award space must be live-confirmed (confirmed=${String(input.awardSpaceConfirmed)}, confidence=${input.inventoryConfidence})`
    );
  }

  // Point 2: Exact seat count
  const exactSeatCount =
    Number.isSafeInteger(input.travelersRequired) &&
    input.travelersRequired > 0 &&
    Number.isSafeInteger(input.seatsAvailable) &&
    input.seatsAvailable >= input.travelersRequired;
  if (!exactSeatCount) {
    failedChecks.push(
      `Point 2 failed: seats available (${String(input.seatsAvailable)}) < travelers required (${String(input.travelersRequired)})`
    );
  }

  // Point 3: Checked fees
  const checkedFees = input.feesChecked === true;
  if (!checkedFees) {
    failedChecks.push('Point 3 failed: award taxes, surcharges, and transfer fees not verified');
  }

  // Point 4: Cancellation terms
  const cancellationTerms = input.cancellationTermsChecked === true;
  if (!cancellationTerms) {
    failedChecks.push('Point 4 failed: cancellation and redeposit terms not verified');
  }

  // Point 5: Human confirmation required before irreversible transfer
  const humanConfirmation = input.humanConfirmedIrreversibleTransfer === true;
  if (!humanConfirmation) {
    failedChecks.push(
      'Point 5 failed: explicit human confirmation required before irreversible points transfer'
    );
  }

  const passed =
    confirmedAwardSpace &&
    exactSeatCount &&
    checkedFees &&
    cancellationTerms &&
    humanConfirmation;

  return {
    passed,
    checks: {
      confirmedAwardSpace,
      exactSeatCount,
      checkedFees,
      cancellationTerms,
      humanConfirmation,
    },
    failedChecks,
  };
}

/**
 * Topologically orders booking actions using canonical risk-minimizing priority,
 * rejects cyclic dependency graphs, enforces the 5-point Transfer Guardrail on
 * every 'transfer_points' node (fail-closed), and propagates blocked status downstream.
 */
export function buildBookingDag(actions: readonly BookingActionInput[]): BookingDagPlan {
  const byId = new Map<string, BookingActionInput>();
  for (const a of actions) {
    if (byId.has(a.id)) {
      throw new Error(`buildBookingDag: duplicate action id "${a.id}"`);
    }
    byId.set(a.id, a);
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const a of actions) {
    inDegree.set(a.id, 0);
    dependents.set(a.id, []);
  }

  for (const a of actions) {
    const deps = a.dependsOn ?? [];
    for (const depId of deps) {
      if (!byId.has(depId)) {
        throw new Error(
          `buildBookingDag: action "${a.id}" depends on unknown action "${depId}"`
        );
      }
      inDegree.set(a.id, (inDegree.get(a.id) ?? 0) + 1);
      const list = dependents.get(depId);
      if (list !== undefined) {
        list.push(a.id);
      }
    }
  }

  // Kahn's topological sort with deterministic priority tie-breaking
  const ready: BookingActionInput[] = [];
  for (const a of actions) {
    if ((inDegree.get(a.id) ?? 0) === 0) {
      ready.push(a);
    }
  }

  const compareReady = (x: BookingActionInput, y: BookingActionInput): number => {
    const pDiff = CANONICAL_KIND_PRIORITY[x.kind] - CANONICAL_KIND_PRIORITY[y.kind];
    if (pDiff !== 0) {
      return pDiff;
    }
    return x.id.localeCompare(y.id);
  };

  const sortedInputs: BookingActionInput[] = [];
  while (ready.length > 0) {
    ready.sort(compareReady);
    const current = ready.shift();
    if (current === undefined) {
      break;
    }
    sortedInputs.push(current);
    const children = dependents.get(current.id) ?? [];
    for (const childId of children) {
      const nextDeg = (inDegree.get(childId) ?? 0) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg === 0) {
        const child = byId.get(childId);
        if (child !== undefined) {
          ready.push(child);
        }
      }
    }
  }

  if (sortedInputs.length !== actions.length) {
    throw new Error('buildBookingDag: cycle detected in booking action dependencies');
  }

  // Evaluate guardrails & propagate blocked status in topological order
  const scheduledById = new Map<string, ScheduledBookingAction>();
  const orderedActions: ScheduledBookingAction[] = [];
  const blockedActionIds: string[] = [];

  for (let idx = 0; idx < sortedInputs.length; idx += 1) {
    const a = sortedInputs[idx];
    if (a === undefined) {
      continue;
    }
    const deps = a.dependsOn ?? [];
    const blockedReasons: string[] = [];
    let guardrailResult: TransferGuardrailResult | undefined;

    for (const depId of deps) {
      const depNode = scheduledById.get(depId);
      if (depNode !== undefined && depNode.blocked) {
        blockedReasons.push(`Upstream dependency "${depId}" is blocked`);
      }
    }

    if (a.kind === 'transfer_points') {
      if (a.transferGuardrail === undefined) {
        guardrailResult = {
          passed: false,
          checks: {
            confirmedAwardSpace: false,
            exactSeatCount: false,
            checkedFees: false,
            cancellationTerms: false,
            humanConfirmation: false,
          },
          failedChecks: [
            'Transfer guardrail payload missing (fail-closed: all 5 checks required)',
          ],
        };
      } else {
        guardrailResult = evaluateTransferGuardrail(a.transferGuardrail);
      }

      if (!guardrailResult.passed) {
        blockedReasons.push(...guardrailResult.failedChecks);
      }
    }

    const blocked = blockedReasons.length > 0;
    if (blocked) {
      blockedActionIds.push(a.id);
    }

    const node: ScheduledBookingAction =
      guardrailResult !== undefined
        ? {
            id: a.id,
            kind: a.kind,
            label: a.label,
            dependsOn: deps,
            irreversibility: a.irreversibility,
            orderIndex: idx,
            guardrail: guardrailResult,
            blocked,
            blockedReasons,
          }
        : {
            id: a.id,
            kind: a.kind,
            label: a.label,
            dependsOn: deps,
            irreversibility: a.irreversibility,
            orderIndex: idx,
            blocked,
            blockedReasons,
          };

    scheduledById.set(a.id, node);
    orderedActions.push(node);
  }

  return {
    orderedActions,
    hasBlockedActions: blockedActionIds.length > 0,
    blockedActionIds,
  };
}
