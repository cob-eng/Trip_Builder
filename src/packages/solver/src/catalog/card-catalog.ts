import type { EligibilityPredicate, PaymentCredit } from '../payment-routing.js';
import { RAW_CARD_CATALOG } from './cards-data.js';

export interface CardCreditSolverRule {
  readonly type: string;
  readonly one_per_booking: boolean;
  readonly split_allowed: boolean;
  readonly prepaid_required: boolean;
  readonly min_nights: number | null;
  readonly reversal_on_cancel: boolean;
}

export interface CardCreditEntry {
  readonly name: string;
  readonly amount_usd: number | null;
  readonly cadence: string;
  readonly constraints: string;
  readonly solver: CardCreditSolverRule;
}

export interface CardCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly issuer: string;
  readonly annual_fee_usd: number;
  readonly earn: string;
  readonly credits: readonly CardCreditEntry[];
  readonly lounge: string | null;
  readonly baggage: string | null;
  readonly transfer_partners: string | null;
  readonly portal_value: string | null;
  readonly foreign_transaction_fee: string;
  readonly protections: string | null;
  readonly source: string;
  readonly as_of: string;
  readonly verified_in_docs: boolean;
  readonly unverified: boolean;
  readonly user_inputs_required: readonly string[];
}

export interface UserHeldCardInput {
  readonly cardId: string;
  readonly held: boolean;
  readonly pointsBalance?: number | undefined;
  /** 1..12 (Jan..Dec) for anniversary-cadence credit expiry checks */
  readonly anniversaryMonth?: number | undefined;
  /** Credit names the user has explicitly confirmed enrolled/unused */
  readonly enrolledCreditNames?: readonly string[] | undefined;
}

export interface CardTripContext {
  readonly tripStartDate: string; // YYYY-MM-DD
  readonly tripEndDate: string; // YYYY-MM-DD
  readonly nights: number;
}

export interface HeldCardEvaluationSummary {
  readonly heldCount: number;
  readonly verifiedCardsCount: number;
  readonly unverifiedCardsCount: number;
  /** Credits that are verified AND automatic (not contingent/unverified) — still never netted into headline cash totals without checkout check */
  readonly verifiedAutomaticCreditsCapUsd: number;
  /** Credits that are contingent (stacking, enrollment, prepaid/portal tile, or unverified card) — strictly quarantined */
  readonly contingentOrUnverifiedCreditsCapUsd: number;
  readonly splitEligibleCredits: readonly {
    cardId: string;
    cardName: string;
    creditName: string;
    amountUsd: number;
    minNights: number;
  }[];
  readonly reversalWarnings: readonly string[];
  readonly unverifiedCardWarnings: readonly string[];
  readonly perks: {
    readonly earnNotes: readonly string[];
    readonly lounges: readonly string[];
    readonly baggagePerks: readonly string[];
    readonly transferPartners: readonly string[];
    readonly eraserOptions: readonly string[];
  };
  readonly paymentCredits: readonly PaymentCredit[];
}

export const CARD_CATALOG: readonly CardCatalogEntry[] =
  RAW_CARD_CATALOG.cards as unknown as readonly CardCatalogEntry[];

export const CARD_CATALOG_STATS = Object.freeze({
  total: CARD_CATALOG.length,
  verifiedCount: CARD_CATALOG.filter((c) => c.verified_in_docs && !c.unverified).length,
  unverifiedCount: CARD_CATALOG.filter((c) => c.unverified || !c.verified_in_docs).length,
  generatedAt: RAW_CARD_CATALOG.generated,
});

const CARD_BY_ID = new Map<string, CardCatalogEntry>(
  CARD_CATALOG.map((c) => [c.id, c]),
);

export function getCardById(cardId: string): CardCatalogEntry | undefined {
  return CARD_BY_ID.get(cardId);
}

export function searchCardCatalog(query: string, limit = 53): readonly CardCatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return CARD_CATALOG.slice(0, limit);
  const terms = q.split(/\s+/).filter(Boolean);
  return CARD_CATALOG.filter((card) => {
    const hay = [
      card.name,
      card.issuer,
      card.id,
      card.transfer_partners ?? '',
      card.lounge ?? '',
      card.baggage ?? '',
      card.portal_value ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).slice(0, limit);
}

function isCadenceAnniversary(cadence: string): boolean {
  return /anniversary/i.test(cadence);
}

function isCreditContingent(
  card: CardCatalogEntry,
  credit: CardCreditEntry,
  userEnrolled: ReadonlySet<string>,
): { contingent: boolean; reason?: string } {
  const reasons: string[] = [];
  if (card.unverified || !card.verified_in_docs) {
    reasons.push('Card terms unverified — recheck issuer terms before display or booking');
  }
  const lowerC = credit.constraints.toLowerCase();
  if (/stacking|unverified|verify/i.test(lowerC)) {
    reasons.push('Stacking/offer-tile terms require live checkout verification');
  }
  if (/enrollment|enroll|activate/i.test(lowerC) && !userEnrolled.has(credit.name)) {
    reasons.push('Requires user enrollment confirmation');
  }
  if (credit.solver.prepaid_required) {
    reasons.push('Prepaid/portal booking required — verify rate parity vs direct');
  }
  if (credit.solver.reversal_on_cancel) {
    reasons.push('Credit reverses on cancellation');
  }
  if (reasons.length > 0) {
    return { contingent: true, reason: reasons.join('; ') };
  }
  return { contingent: false };
}

/**
 * Converts user-entered held cards into deterministic PaymentCredit[] for routeStayPayments().
 * Enforces:
 * - Unverified cards and stacking/enrollment/prepaid credits are ALWAYS marked contingent: true
 *   so routeStayPayments() NEVER nets them into guaranteedTotalCreditsCents.
 * - one_per_booking -> combinableWith: 'none'
 * - min_nights -> EligibilityPredicate { type: 'nights_at_least' }
 * - calendar vs anniversary cadence -> stay_within window predicate when anniversaryMonth is provided
 */
export function buildPaymentCreditsFromHeldCards(
  heldCards: readonly UserHeldCardInput[],
  tripContext: CardTripContext,
): readonly PaymentCredit[] {
  const credits: PaymentCredit[] = [];
  const tripYear = Number(tripContext.tripStartDate.slice(0, 4)) || 2027;

  for (const held of heldCards) {
    if (!held.held) continue;
    const card = CARD_BY_ID.get(held.cardId);
    if (!card) continue;
    const enrolled = new Set(held.enrolledCreditNames ?? []);

    for (const cr of card.credits) {
      if (typeof cr.amount_usd !== 'number' || cr.amount_usd <= 0) continue;

      const predicates: EligibilityPredicate[] = [];
      if (typeof cr.solver.min_nights === 'number' && cr.solver.min_nights > 0) {
        predicates.push({ type: 'nights_at_least', nights: cr.solver.min_nights });
      }
      if (cr.solver.prepaid_required) {
        predicates.push({ type: 'channel_is', channel: 'portal_prepaid' });
      }
      if (isCadenceAnniversary(cr.cadence) && typeof held.anniversaryMonth === 'number') {
        const mm = String(Math.min(12, Math.max(1, held.anniversaryMonth))).padStart(2, '0');
        predicates.push({
          type: 'stay_within',
          startDate: `${tripYear - 1}-${mm}-01`,
          endDate: `${tripYear + 1}-${mm}-28`,
        });
      } else {
        predicates.push({
          type: 'stay_within',
          startDate: `${tripYear}-01-01`,
          endDate: `${tripYear}-12-31`,
        });
      }

      const eligibility: EligibilityPredicate =
        predicates.length === 1
          ? predicates[0]!
          : { type: 'all', predicates };

      const cont = isCreditContingent(card, cr, enrolled);

      credits.push({
        id: `${card.id}::${cr.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        label: `${card.name} — ${cr.name} (${cr.cadence})`,
        amountCents: Math.round(cr.amount_usd * 100),
        eligibility,
        combinableWith: cr.solver.one_per_booking ? 'none' : 'any',
        contingent: cont.contingent,
        ...(cont.reason ? { contingentReason: cont.reason } : {}),
      });
    }
  }

  return credits;
}

/**
 * Evaluates user-entered held cards for a trip: separates verified automatic credits from
 * contingent/unverified credits (never netting unverified/contingent into headline totals)
 * and extracts earn, lounge, baggage, transfer-partner, and eraser perks.
 */
export function evaluateHeldCardsSummary(
  heldCards: readonly UserHeldCardInput[],
  tripContext: CardTripContext,
): HeldCardEvaluationSummary {
  const active = heldCards.filter((h) => h.held && CARD_BY_ID.has(h.cardId));
  const paymentCredits = buildPaymentCreditsFromHeldCards(active, tripContext);

  let verifiedCardsCount = 0;
  let unverifiedCardsCount = 0;
  let verifiedAutomaticCreditsCapUsd = 0;
  let contingentOrUnverifiedCreditsCapUsd = 0;

  const splitEligibleCredits: Array<{
    cardId: string;
    cardName: string;
    creditName: string;
    amountUsd: number;
    minNights: number;
  }> = [];
  const reversalWarnings: string[] = [];
  const unverifiedCardWarnings: string[] = [];
  const earnNotes: string[] = [];
  const lounges: string[] = [];
  const baggagePerks: string[] = [];
  const transferPartners: string[] = [];
  const eraserOptions: string[] = [];

  for (const h of active) {
    const card = CARD_BY_ID.get(h.cardId)!;
    if (card.verified_in_docs && !card.unverified) {
      verifiedCardsCount++;
    } else {
      unverifiedCardsCount++;
      unverifiedCardWarnings.push(
        `${card.name} (${card.issuer}): unverified terms — recheck issuer website before relying on credits or perks.`,
      );
    }

    earnNotes.push(`${card.name}: ${card.earn}`);
    if (card.lounge && card.lounge !== '—') lounges.push(`${card.name}: ${card.lounge}`);
    if (card.baggage && card.baggage !== '—') baggagePerks.push(`${card.name}: ${card.baggage}`);
    if (card.transfer_partners && card.transfer_partners !== '—') {
      transferPartners.push(
        `${card.name}${h.pointsBalance ? ` (${h.pointsBalance.toLocaleString('en-US')} pts)` : ''}: ${card.transfer_partners}`,
      );
    }
    if (card.portal_value && /eraser|1c|1\.25c|points boost/i.test(card.portal_value)) {
      eraserOptions.push(`${card.name}: ${card.portal_value}`);
    }

    for (const cr of card.credits) {
      if (cr.solver.split_allowed && typeof cr.amount_usd === 'number' && cr.amount_usd > 0) {
        splitEligibleCredits.push({
          cardId: card.id,
          cardName: card.name,
          creditName: cr.name,
          amountUsd: cr.amount_usd,
          minNights: cr.solver.min_nights ?? 2,
        });
      }
      if (cr.solver.reversal_on_cancel) {
        reversalWarnings.push(`${card.name} — ${cr.name}: credit reverses if booking is canceled.`);
      }
    }
  }

  for (const pc of paymentCredits) {
    const usd = Math.round(pc.amountCents / 100);
    if (pc.contingent) contingentOrUnverifiedCreditsCapUsd += usd;
    else verifiedAutomaticCreditsCapUsd += usd;
  }

  return {
    heldCount: active.length,
    verifiedCardsCount,
    unverifiedCardsCount,
    verifiedAutomaticCreditsCapUsd,
    contingentOrUnverifiedCreditsCapUsd,
    splitEligibleCredits,
    reversalWarnings,
    unverifiedCardWarnings,
    perks: {
      earnNotes,
      lounges,
      baggagePerks,
      transferPartners,
      eraserOptions,
    },
    paymentCredits,
  };
}
