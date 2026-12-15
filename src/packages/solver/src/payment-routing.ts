/**
 * Deterministic credit & split-stay payment routing engine with declarative
 * EligibilityPredicate DSL.
 *
 * Enforces credit caps, non-negative balances, 2+2 split-stay evaluation,
 * and strict separation of contingent credits. Stores ZERO personal account data.
 * Pure TypeScript (zero Node/DOM deps).
 */

export type EligibilityPredicate =
  | { readonly type: 'all'; readonly predicates: readonly EligibilityPredicate[] }
  | { readonly type: 'any'; readonly predicates: readonly EligibilityPredicate[] }
  | { readonly type: 'not'; readonly predicate: EligibilityPredicate }
  | { readonly type: 'channel_is'; readonly channel: string }
  | { readonly type: 'collection_in'; readonly collections: readonly string[] }
  | { readonly type: 'nights_at_least'; readonly nights: number }
  | {
      readonly type: 'stay_within';
      /** Inclusive check-in lower bound YYYY-MM-DD */
      readonly startDate: string;
      /** Inclusive check-out upper bound YYYY-MM-DD */
      readonly endDate: string;
    };

export interface BookingCandidateContext {
  readonly bookingId: string;
  readonly cityId: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nights: number;
  readonly channel: string;
  readonly collection?: string;
  readonly baseCostCents: number;
}

export interface EligibilityEvaluation {
  readonly eligible: boolean;
  readonly failedReasons: readonly string[];
}

export interface PaymentCredit {
  readonly id: string;
  readonly label: string;
  /** Maximum credit face value in integer minor units (cents), must be >= 0 */
  readonly amountCents: number;
  /** Shadow opportunity cost in cents if deployed here instead of alternative use (default 0) */
  readonly opportunityCostCents?: number;
  readonly eligibility: EligibilityPredicate;
  /** 'none' = cannot combine with any other credit on same booking; 'any' = freely combinable; string[] = allowlist */
  readonly combinableWith?: 'none' | 'any' | readonly string[];
  /** True when credit depends on unverified portal/card/status condition */
  readonly contingent?: boolean;
  readonly contingentReason?: string;
}

export interface StayPlanInput {
  readonly stayId: string;
  readonly cityId: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nights: number;
  readonly channel: string;
  readonly collection?: string;
  /** Total stay price in integer cents */
  readonly baseCostCents: number;
  /** Optional explicit 2+2 (or custom) sub-stay split candidates */
  readonly splitMovePenaltyCents?: number;
  readonly allowTwoPlusTwoSplit?: boolean;
}

export interface PaymentRoutingOptions {
  /** Default move penalty in cents when evaluating 2+2 split stays (default 7500 = $75) */
  readonly defaultSplitMovePenaltyCents?: number;
  /** Whether to evaluate contingent credits in an advisory separate total (default true) */
  readonly evaluateContingentCredits?: boolean;
}

export interface AppliedCreditDetail {
  readonly creditId: string;
  readonly creditLabel: string;
  readonly bookingId: string;
  readonly appliedCents: number;
  readonly opportunityCostCents: number;
  readonly contingent: boolean;
  readonly contingentReason?: string;
}

export interface RoutedBookingSegment {
  readonly stayId: string;
  readonly bookingId: string;
  readonly cityId: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nights: number;
  readonly baseCostCents: number;
  readonly appliedCredits: readonly AppliedCreditDetail[];
  /** Committed net cash out-of-pocket (excluding contingent credits), always >= 0 */
  readonly committedNetCashCents: number;
  /** Net cash if contingent credits also clear, always >= 0 */
  readonly projectedNetCashWithContingentCents: number;
}

export interface PaymentRoutingResult {
  readonly bookings: readonly RoutedBookingSegment[];
  readonly usedSplitStayIds: readonly string[];
  readonly totalBaseCostCents: number;
  readonly totalMovePenaltyCents: number;
  readonly totalCommittedCreditsCents: number;
  readonly totalContingentCreditsCents: number;
  readonly totalOpportunityCostCents: number;
  /** Authoritative cash out-of-pocket excluding contingent credits (always >= 0) */
  readonly committedNetCashCents: number;
  /** Advisory cash out-of-pocket if contingent credits also clear (always >= 0) */
  readonly projectedNetCashWithContingentCents: number;
  /** Effective objective cost = netCash + opportunityCost + movePenalty */
  readonly effectiveCostCents: number;
  readonly contingentStackingUsed: boolean;
  readonly contingentCreditIds: readonly string[];
  readonly remainingCreditBalancesCents: Readonly<Record<string, number>>;
  readonly ineligibleExplanations: readonly {
    readonly creditId: string;
    readonly bookingId: string;
    readonly reasons: readonly string[];
  }[];
}

const MS_PER_DAY = 86_400_000;

function addDaysIsoLocal(dateStr: string, days: number): string {
  const parts = dateStr.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY);
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Evaluates a declarative EligibilityPredicate against a booking candidate,
 * returning both boolean eligibility and human-readable failure reasons.
 */
export function evaluateEligibility(
  predicate: EligibilityPredicate,
  candidate: BookingCandidateContext
): EligibilityEvaluation {
  switch (predicate.type) {
    case 'channel_is': {
      const ok =
        candidate.channel.trim().toLowerCase() ===
        predicate.channel.trim().toLowerCase();
      return ok
        ? { eligible: true, failedReasons: [] }
        : {
            eligible: false,
            failedReasons: [
              `channel "${candidate.channel}" !== required "${predicate.channel}"`,
            ],
          };
    }

    case 'collection_in': {
      const target = candidate.collection?.trim().toLowerCase();
      const allowed = predicate.collections.map((c) => c.trim().toLowerCase());
      const ok = target !== undefined && allowed.includes(target);
      return ok
        ? { eligible: true, failedReasons: [] }
        : {
            eligible: false,
            failedReasons: [
              `collection "${candidate.collection ?? 'none'}" not in [${predicate.collections.join(', ')}]`,
            ],
          };
    }

    case 'nights_at_least': {
      const ok = candidate.nights >= predicate.nights;
      return ok
        ? { eligible: true, failedReasons: [] }
        : {
            eligible: false,
            failedReasons: [
              `nights ${String(candidate.nights)} < minimum ${String(predicate.nights)}`,
            ],
          };
    }

    case 'stay_within': {
      const ok =
        candidate.checkInDate >= predicate.startDate &&
        candidate.checkOutDate <= predicate.endDate;
      return ok
        ? { eligible: true, failedReasons: [] }
        : {
            eligible: false,
            failedReasons: [
              `stay ${candidate.checkInDate}..${candidate.checkOutDate} outside window ${predicate.startDate}..${predicate.endDate}`,
            ],
          };
    }

    case 'not': {
      const inner = evaluateEligibility(predicate.predicate, candidate);
      return inner.eligible
        ? {
            eligible: false,
            failedReasons: [`negated predicate matched (${predicate.predicate.type})`],
          }
        : { eligible: true, failedReasons: [] };
    }

    case 'all': {
      const reasons: string[] = [];
      for (const sub of predicate.predicates) {
        const res = evaluateEligibility(sub, candidate);
        if (!res.eligible) {
          reasons.push(...res.failedReasons);
        }
      }
      return { eligible: reasons.length === 0, failedReasons: reasons };
    }

    case 'any': {
      if (predicate.predicates.length === 0) {
        return { eligible: false, failedReasons: ['empty any() predicate'] };
      }
      const reasons: string[] = [];
      for (const sub of predicate.predicates) {
        const res = evaluateEligibility(sub, candidate);
        if (res.eligible) {
          return { eligible: true, failedReasons: [] };
        }
        reasons.push(...res.failedReasons);
      }
      return { eligible: false, failedReasons: reasons };
    }
  }
}

interface StayVariant {
  readonly stayId: string;
  readonly isSplit: boolean;
  readonly movePenaltyCents: number;
  readonly segments: readonly BookingCandidateContext[];
}

function buildStayVariants(
  stay: StayPlanInput,
  defaultSplitMovePenaltyCents: number
): StayVariant[] {
  if (!Number.isSafeInteger(stay.baseCostCents) || stay.baseCostCents < 0) {
    throw new RangeError(
      `Stay ${stay.stayId}: baseCostCents must be a non-negative safe integer`
    );
  }

  const intactSeg: BookingCandidateContext =
    stay.collection !== undefined
      ? {
          bookingId: stay.stayId,
          cityId: stay.cityId,
          checkInDate: stay.checkInDate,
          checkOutDate: stay.checkOutDate,
          nights: stay.nights,
          channel: stay.channel,
          collection: stay.collection,
          baseCostCents: stay.baseCostCents,
        }
      : {
          bookingId: stay.stayId,
          cityId: stay.cityId,
          checkInDate: stay.checkInDate,
          checkOutDate: stay.checkOutDate,
          nights: stay.nights,
          channel: stay.channel,
          baseCostCents: stay.baseCostCents,
        };

  const variants: StayVariant[] = [
    {
      stayId: stay.stayId,
      isSplit: false,
      movePenaltyCents: 0,
      segments: [intactSeg],
    },
  ];

  // Evaluate 2 + (nights - 2) split-stay when nights >= 4 (covers 2+2 and longer stays)
  if (stay.allowTwoPlusTwoSplit === true && stay.nights >= 4) {
    const firstNights = 2;
    const secondNights = stay.nights - firstNights;
    const midDate = addDaysIsoLocal(stay.checkInDate, firstNights);
    const firstCost = Math.floor((stay.baseCostCents * firstNights) / stay.nights);
    const secondCost = stay.baseCostCents - firstCost;

    const segA: BookingCandidateContext =
      stay.collection !== undefined
        ? {
            bookingId: `${stay.stayId}#part1`,
            cityId: stay.cityId,
            checkInDate: stay.checkInDate,
            checkOutDate: midDate,
            nights: firstNights,
            channel: stay.channel,
            collection: stay.collection,
            baseCostCents: firstCost,
          }
        : {
            bookingId: `${stay.stayId}#part1`,
            cityId: stay.cityId,
            checkInDate: stay.checkInDate,
            checkOutDate: midDate,
            nights: firstNights,
            channel: stay.channel,
            baseCostCents: firstCost,
          };

    const segB: BookingCandidateContext =
      stay.collection !== undefined
        ? {
            bookingId: `${stay.stayId}#part2`,
            cityId: stay.cityId,
            checkInDate: midDate,
            checkOutDate: stay.checkOutDate,
            nights: secondNights,
            channel: stay.channel,
            collection: stay.collection,
            baseCostCents: secondCost,
          }
        : {
            bookingId: `${stay.stayId}#part2`,
            cityId: stay.cityId,
            checkInDate: midDate,
            checkOutDate: stay.checkOutDate,
            nights: secondNights,
            channel: stay.channel,
            baseCostCents: secondCost,
          };

    variants.push({
      stayId: stay.stayId,
      isSplit: true,
      movePenaltyCents: stay.splitMovePenaltyCents ?? defaultSplitMovePenaltyCents,
      segments: [segA, segB],
    });
  }

  return variants;
}

function creditsCombinable(a: PaymentCredit, b: PaymentCredit): boolean {
  const modeA = a.combinableWith ?? 'none';
  const modeB = b.combinableWith ?? 'none';
  if (modeA === 'none' || modeB === 'none') {
    return false;
  }
  const aAllowsB = modeA === 'any' || modeA.includes(b.id);
  const bAllowsA = modeB === 'any' || modeB.includes(a.id);
  return aAllowsB && bAllowsA;
}

interface AssignmentEval {
  readonly effectiveCostCents: number;
  readonly committedNetCashCents: number;
  readonly projectedNetCashWithContingentCents: number;
  readonly appliedByBooking: readonly (readonly AppliedCreditDetail[])[];
  readonly remainingBalances: Record<string, number>;
}

/**
 * Exact deterministic branch-and-bound credit assignment over a fixed set of booking segments.
 * Enforces credit caps, combinability rules, and non-negative balances on both bookings and credits.
 */
function solveCreditAssignmentForSegments(
  segments: readonly BookingCandidateContext[],
  credits: readonly PaymentCredit[],
  movePenaltyCents: number
): {
  readonly best: AssignmentEval;
  readonly ineligible: Array<{ creditId: string; bookingId: string; reasons: readonly string[] }>;
} {
  const ineligible: Array<{ creditId: string; bookingId: string; reasons: readonly string[] }> = [];
  const eligibleMatrix: boolean[][] = [];

  for (let c = 0; c < credits.length; c += 1) {
    const credit = credits[c];
    const row: boolean[] = [];
    if (credit !== undefined) {
      if (!Number.isSafeInteger(credit.amountCents) || credit.amountCents < 0) {
        throw new RangeError(
          `Credit ${credit.id}: amountCents must be a non-negative safe integer`
        );
      }
      for (let b = 0; b < segments.length; b += 1) {
        const seg = segments[b];
        if (seg === undefined) {
          row.push(false);
          continue;
        }
        const res = evaluateEligibility(credit.eligibility, seg);
        row.push(res.eligible);
        if (!res.eligible) {
          ineligible.push({
            creditId: credit.id,
            bookingId: seg.bookingId,
            reasons: res.failedReasons,
          });
        }
      }
    }
    eligibleMatrix.push(row);
  }

  let totalBase = 0;
  for (const s of segments) {
    totalBase += s.baseCostCents;
  }

  const assignedBookingIdx: number[] = new Array<number>(credits.length).fill(-1);
  const bookingCredits: number[][] = segments.map(() => []);
  const bookingRemainingCost: number[] = segments.map((s) => s.baseCostCents);

  let bestObjective = Number.POSITIVE_INFINITY;
  let bestAssignment: number[] = new Array<number>(credits.length).fill(-1);

  const evaluateCurrent = (): void => {
    let totalSaved = 0;
    let totalOppCost = 0;
    for (let c = 0; c < credits.length; c += 1) {
      const bIdx = assignedBookingIdx[c];
      const credit = credits[c];
      if (bIdx === undefined || bIdx < 0 || credit === undefined) {
        continue;
      }
      // Recompute exact applied cents per booking sequentially
      const seg = segments[bIdx];
      if (seg === undefined) {
        continue;
      }
      const opp = credit.opportunityCostCents ?? 0;
      totalOppCost += opp;
    }

    // Recompute exact capped savings per booking
    const remCost = segments.map((s) => s.baseCostCents);
    for (let c = 0; c < credits.length; c += 1) {
      const bIdx = assignedBookingIdx[c];
      const credit = credits[c];
      if (bIdx === undefined || bIdx < 0 || credit === undefined) {
        continue;
      }
      const curRem = remCost[bIdx] ?? 0;
      const applied = Math.min(credit.amountCents, curRem);
      remCost[bIdx] = curRem - applied;
      totalSaved += applied;
    }

    const objective = totalBase - totalSaved + totalOppCost + movePenaltyCents;
    if (objective < bestObjective) {
      bestObjective = objective;
      bestAssignment = [...assignedBookingIdx];
    }
  };

  const dfs = (creditIdx: number): void => {
    if (creditIdx === credits.length) {
      evaluateCurrent();
      return;
    }

    const credit = credits[creditIdx];
    const eligRow = eligibleMatrix[creditIdx];
    if (credit === undefined || eligRow === undefined) {
      dfs(creditIdx + 1);
      return;
    }

    // Option 0: leave credit unused
    assignedBookingIdx[creditIdx] = -1;
    dfs(creditIdx + 1);

    // Option 1..B: apply credit to an eligible booking with remaining positive cost and combinability ok
    for (let b = 0; b < segments.length; b += 1) {
      if (eligRow[b] !== true) {
        continue;
      }
      const rem = bookingRemainingCost[b] ?? 0;
      if (rem <= 0) {
        continue;
      }
      const existingList = bookingCredits[b];
      if (existingList === undefined) {
        continue;
      }
      let canCombine = true;
      for (const otherIdx of existingList) {
        const otherCredit = credits[otherIdx];
        if (otherCredit !== undefined && !creditsCombinable(credit, otherCredit)) {
          canCombine = false;
          break;
        }
      }
      if (!canCombine) {
        continue;
      }

      const applied = Math.min(credit.amountCents, rem);
      if (applied <= 0) {
        continue;
      }

      assignedBookingIdx[creditIdx] = b;
      existingList.push(creditIdx);
      bookingRemainingCost[b] = rem - applied;

      dfs(creditIdx + 1);

      bookingRemainingCost[b] = rem;
      existingList.pop();
      assignedBookingIdx[creditIdx] = -1;
    }
  };

  dfs(0);

  // Materialize exact best assignment with strict balance tracking
  const appliedByBooking: AppliedCreditDetail[][] = segments.map(() => []);
  const remCost = segments.map((s) => s.baseCostCents);
  const remainingBalances: Record<string, number> = {};
  for (const c of credits) {
    remainingBalances[c.id] = c.amountCents;
  }

  let committedSaved = 0;
  let contingentSaved = 0;
  let totalOppCost = 0;

  for (let c = 0; c < credits.length; c += 1) {
    const bIdx = bestAssignment[c];
    const credit = credits[c];
    if (bIdx === undefined || bIdx < 0 || credit === undefined) {
      continue;
    }
    const seg = segments[bIdx];
    const curRem = remCost[bIdx];
    const targetList = appliedByBooking[bIdx];
    if (seg === undefined || curRem === undefined || targetList === undefined) {
      continue;
    }

    const applied = Math.min(credit.amountCents, curRem);
    if (applied <= 0) {
      continue;
    }
    remCost[bIdx] = curRem - applied;
    remainingBalances[credit.id] = credit.amountCents - applied;

    const opp = credit.opportunityCostCents ?? 0;
    totalOppCost += opp;

    const isContingent = credit.contingent === true;
    if (isContingent) {
      contingentSaved += applied;
    } else {
      committedSaved += applied;
    }

    const detail: AppliedCreditDetail =
      credit.contingentReason !== undefined
        ? {
            creditId: credit.id,
            creditLabel: credit.label,
            bookingId: seg.bookingId,
            appliedCents: applied,
            opportunityCostCents: opp,
            contingent: isContingent,
            contingentReason: credit.contingentReason,
          }
        : {
            creditId: credit.id,
            creditLabel: credit.label,
            bookingId: seg.bookingId,
            appliedCents: applied,
            opportunityCostCents: opp,
            contingent: isContingent,
          };

    targetList.push(detail);
  }

  const committedNetCashCents = Math.max(0, totalBase - committedSaved);
  const projectedNetCashWithContingentCents = Math.max(
    0,
    totalBase - committedSaved - contingentSaved
  );
  const effectiveCostCents =
    projectedNetCashWithContingentCents + totalOppCost + movePenaltyCents;

  return {
    best: {
      effectiveCostCents,
      committedNetCashCents,
      projectedNetCashWithContingentCents,
      appliedByBooking,
      remainingBalances,
    },
    ineligible,
  };
}

/**
 * Deterministically assigns credits across stays (including optional 2+2 split stays),
 * enforcing credit caps, non-negative balances, eligibility predicates, and contingent flags.
 */
export function routePayments(
  stays: readonly StayPlanInput[],
  credits: readonly PaymentCredit[],
  options: PaymentRoutingOptions = {}
): PaymentRoutingResult {
  const defaultSplitMovePenaltyCents = options.defaultSplitMovePenaltyCents ?? 7500;
  const evaluateContingent = options.evaluateContingentCredits ?? true;

  const activeCredits = evaluateContingent
    ? credits
    : credits.filter((c) => c.contingent !== true);

  const variantLists: StayVariant[][] = stays.map((s) =>
    buildStayVariants(s, defaultSplitMovePenaltyCents)
  );

  let bestResult: PaymentRoutingResult | undefined;

  const chosenVariants: StayVariant[] = [];

  const exploreVariants = (stayIdx: number): void => {
    if (stayIdx === variantLists.length) {
      const segments: BookingCandidateContext[] = [];
      const segmentStayIds: string[] = [];
      const usedSplitStayIds: string[] = [];
      let totalMovePenaltyCents = 0;
      let totalBaseCostCents = 0;

      for (const v of chosenVariants) {
        if (v.isSplit) {
          usedSplitStayIds.push(v.stayId);
          totalMovePenaltyCents += v.movePenaltyCents;
        }
        for (const seg of v.segments) {
          segments.push(seg);
          segmentStayIds.push(v.stayId);
          totalBaseCostCents += seg.baseCostCents;
        }
      }

      const solved = solveCreditAssignmentForSegments(
        segments,
        activeCredits,
        totalMovePenaltyCents
      );

      let totalCommittedCreditsCents = 0;
      let totalContingentCreditsCents = 0;
      let totalOpportunityCostCents = 0;
      const contingentCreditIds: string[] = [];

      const bookings: RoutedBookingSegment[] = segments.map((seg, idx) => {
        const applied = solved.best.appliedByBooking[idx] ?? [];
        const stayId = segmentStayIds[idx] ?? seg.bookingId;
        let segCommitted = 0;
        let segContingent = 0;
        for (const a of applied) {
          totalOpportunityCostCents += a.opportunityCostCents;
          if (a.contingent) {
            segContingent += a.appliedCents;
            totalContingentCreditsCents += a.appliedCents;
            contingentCreditIds.push(a.creditId);
          } else {
            segCommitted += a.appliedCents;
            totalCommittedCreditsCents += a.appliedCents;
          }
        }
        return {
          stayId,
          bookingId: seg.bookingId,
          cityId: seg.cityId,
          checkInDate: seg.checkInDate,
          checkOutDate: seg.checkOutDate,
          nights: seg.nights,
          baseCostCents: seg.baseCostCents,
          appliedCredits: applied,
          committedNetCashCents: Math.max(0, seg.baseCostCents - segCommitted),
          projectedNetCashWithContingentCents: Math.max(
            0,
            seg.baseCostCents - segCommitted - segContingent
          ),
        };
      });

      const candidate: PaymentRoutingResult = {
        bookings,
        usedSplitStayIds,
        totalBaseCostCents,
        totalMovePenaltyCents,
        totalCommittedCreditsCents,
        totalContingentCreditsCents,
        totalOpportunityCostCents,
        committedNetCashCents: solved.best.committedNetCashCents,
        projectedNetCashWithContingentCents:
          solved.best.projectedNetCashWithContingentCents,
        effectiveCostCents: solved.best.effectiveCostCents,
        contingentStackingUsed: contingentCreditIds.length > 0,
        contingentCreditIds,
        remainingCreditBalancesCents: solved.best.remainingBalances,
        ineligibleExplanations: solved.ineligible,
      };

      if (
        bestResult === undefined ||
        candidate.effectiveCostCents < bestResult.effectiveCostCents ||
        (candidate.effectiveCostCents === bestResult.effectiveCostCents &&
          candidate.usedSplitStayIds.length < bestResult.usedSplitStayIds.length)
      ) {
        bestResult = candidate;
      }
      return;
    }

    const variants = variantLists[stayIdx];
    if (variants === undefined) {
      exploreVariants(stayIdx + 1);
      return;
    }
    for (const v of variants) {
      chosenVariants.push(v);
      exploreVariants(stayIdx + 1);
      chosenVariants.pop();
    }
  };

  exploreVariants(0);

  if (bestResult === undefined) {
    return {
      bookings: [],
      usedSplitStayIds: [],
      totalBaseCostCents: 0,
      totalMovePenaltyCents: 0,
      totalCommittedCreditsCents: 0,
      totalContingentCreditsCents: 0,
      totalOpportunityCostCents: 0,
      committedNetCashCents: 0,
      projectedNetCashWithContingentCents: 0,
      effectiveCostCents: 0,
      contingentStackingUsed: false,
      contingentCreditIds: [],
      remainingCreditBalancesCents: {},
      ineligibleExplanations: [],
    };
  }

  return bestResult;
}
