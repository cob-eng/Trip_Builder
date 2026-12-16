import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_CATALOG,
  CARD_CATALOG_STATS,
  searchCardCatalog,
  buildPaymentCreditsFromHeldCards,
  evaluateHeldCardsSummary,
  routePayments,
} from '../index.js';

test('CARD_CATALOG loads all 53 distinct generic cards (17 verified, 36 unverified) with zero personal data', () => {
  assert.equal(CARD_CATALOG.length, 53);
  assert.equal(CARD_CATALOG_STATS.total, 53);
  assert.equal(CARD_CATALOG_STATS.verifiedCount, 17);
  assert.equal(CARD_CATALOG_STATS.unverifiedCount, 36);
  const ids = new Set(CARD_CATALOG.map((c) => c.id));
  assert.equal(ids.size, 53);
});

test('searchCardCatalog matches by name, issuer, and transfer partner', () => {
  const csr = searchCardCatalog('sapphire reserve');
  assert.ok(csr.some((c) => c.id === 'chase-sapphire-reserve'));
  const hyatt = searchCardCatalog('hyatt');
  assert.ok(hyatt.length >= 2);
  const amex = searchCardCatalog('amex');
  assert.ok(amex.length >= 3);
});

test('unverified and stacking-contingent credits are ALWAYS marked contingent and never netted into guaranteed total', () => {
  const unverifiedCard = CARD_CATALOG.find((c) => c.unverified && c.credits.some((cr) => (cr.amount_usd ?? 0) > 0));
  assert.ok(unverifiedCard, 'Expected at least one unverified card with a priced credit');

  const tripCtx = { tripStartDate: '2027-06-03', tripEndDate: '2027-06-07', nights: 4 };
  const summary = evaluateHeldCardsSummary(
    [
      { cardId: 'chase-sapphire-reserve', held: true, pointsBalance: 90000, anniversaryMonth: 6 },
      { cardId: unverifiedCard.id, held: true, anniversaryMonth: 6 },
    ],
    tripCtx,
  );

  assert.equal(summary.heldCount, 2);
  assert.equal(summary.verifiedCardsCount, 1);
  assert.equal(summary.unverifiedCardsCount, 1);
  assert.ok(summary.unverifiedCardWarnings.length >= 1);
  assert.ok(summary.splitEligibleCredits.some((s) => s.cardId === 'chase-sapphire-reserve' && s.minNights === 2));
  assert.ok(summary.reversalWarnings.length >= 1);
  assert.ok(summary.perks.lounges.length >= 1);
  assert.ok(summary.perks.transferPartners.length >= 1);

  // Every credit belonging to the unverified card MUST be contingent
  const unvCredits = summary.paymentCredits.filter((pc) => pc.id.startsWith(`${unverifiedCard.id}::`));
  assert.ok(unvCredits.length >= 1);
  for (const uc of unvCredits) {
    assert.equal(uc.contingent, true);
  }

  // Feed ONLY unverified card's credits into routePayments -> committed credits MUST be 0!
  const unvOnly = buildPaymentCreditsFromHeldCards(
    [{ cardId: unverifiedCard.id, held: true, anniversaryMonth: 6 }],
    tripCtx,
  );
  const routed = routePayments(
    [
      {
        stayId: 'lisbon-4n',
        cityId: 'lisbon',
        checkInDate: '2027-06-03',
        checkOutDate: '2027-06-07',
        nights: 4,
        channel: 'portal_prepaid',
        baseCostCents: 120000,
        allowTwoPlusTwoSplit: true,
      },
    ],
    unvOnly,
  );
  assert.equal(routed.totalCommittedCreditsCents, 0);
});
