import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addBookableMoney,
  addModeledMoney,
  assertClaimAllowed,
  bookableFromMajorUnits,
  checkSameDateAlignment,
  createBookableMoney,
  createModeledMoney,
  evaluateStaleness,
  formatMoney,
  modeledFromMajorUnits,
  multiplyBookableMoney,
  reconcileLedger,
  STALENESS_TTL_HOURS,
  subtractBookableMoney,
  sumBookableMoney,
  toMajorUnits,
  type BookableMoney,
  type PricedItem,
} from '../index.js';

describe('@tripbuilder/truth — money', () => {
  it('enforces integer minor units and safe arithmetic for BookableMoney', () => {
    const a = createBookableMoney(12345, 'USD');
    const b = bookableFromMajorUnits(54.55, 'USD');
    const sum = addBookableMoney(a, b);
    assert.equal(sum.amountMinor, 17800);
    assert.equal(toMajorUnits(sum), 178);
    assert.equal(formatMoney(sum), '$178.00');

    const diff = subtractBookableMoney(sum, a);
    assert.equal(diff.amountMinor, 5455);

    const doubled = multiplyBookableMoney(diff, 2);
    assert.equal(doubled.amountMinor, 10910);
    assert.equal(sumBookableMoney([a, b], 'USD').amountMinor, 17800);
  });

  it('rejects non-integer minor units, currency mismatches, and runtime brand mixing', () => {
    assert.throws(() => createBookableMoney(12.34, 'USD'), RangeError);
    assert.throws(() => createModeledMoney(Number.NaN, 'USD'), RangeError);

    const usd = createBookableMoney(1000, 'USD');
    const eur = createBookableMoney(1000, 'EUR');
    assert.throws(() => addBookableMoney(usd, eur), RangeError);

    const modeled = modeledFromMajorUnits(100, 'USD');
    assert.equal(formatMoney(modeled), '~$100.00 (est.)');
    assert.equal(addModeledMoney(modeled, createModeledMoney(500, 'USD')).amountMinor, 10500);

    // Runtime quarantine even if type-cast by untyped caller
    assert.throws(
      () => addBookableMoney(usd, modeled as unknown as BookableMoney),
      TypeError
    );
  });

  it('formats zero-decimal currencies properly', () => {
    const jpy = bookableFromMajorUnits(15000, 'JPY');
    assert.equal(jpy.amountMinor, 15000);
    assert.equal(formatMoney(jpy), '¥15,000');
  });
});

describe('@tripbuilder/truth — staleness', () => {
  it('enforces domain TTLs (flights 1h, hotels 24h, excursions 168h)', () => {
    assert.equal(STALENESS_TTL_HOURS.flight, 1);
    assert.equal(STALENESS_TTL_HOURS.hotel, 24);
    assert.equal(STALENESS_TTL_HOURS.excursion, 168);

    const base = '2026-12-15T12:00:00Z';

    // Flight: fresh at 59m, stale at 61m
    assert.equal(evaluateStaleness('flight', base, '2026-12-15T12:59:00Z').isStale, false);
    assert.equal(evaluateStaleness('flight', base, '2026-12-15T13:01:00Z').effectiveStatus, 'stale');

    // Hotel: fresh at 24h, stale at 24h + 1m
    assert.equal(evaluateStaleness('hotel', base, '2026-12-16T12:00:00Z').isStale, false);
    assert.equal(evaluateStaleness('hotel', base, '2026-12-16T12:01:00Z').isStale, true);

    // Excursion: fresh at 168h (7 days), stale after
    assert.equal(evaluateStaleness('excursion', base, '2026-12-22T12:00:00Z').isStale, false);
    assert.equal(evaluateStaleness('excursion', base, '2026-12-22T12:01:00Z').isStale, true);

    // Provider expiry overrides TTL
    const expired = evaluateStaleness('hotel', base, '2026-12-15T12:30:00Z', {
      expiresAtIso: '2026-12-15T12:20:00Z',
    });
    assert.equal(expired.isStale, true);
    assert.equal(expired.expiredByProvider, true);
  });
});

describe('@tripbuilder/truth — ledger reconciliation', () => {
  it('never adds estimate or gap dollars into bookable totals, separates contingent credits, and relabels partial totals', () => {
    const items: PricedItem[] = [
      {
        id: 'flt-1',
        label: 'Outbound + Return Flights',
        domain: 'flight',
        required: true,
        truthStatus: 'live',
        bookableAmount: bookableFromMajorUnits(1511.58, 'USD'),
        provenance: { provider: 'Duffel', fetchedAt: '2026-12-15T12:00:00Z' },
      },
      {
        id: 'htl-1',
        label: 'Lisbon Hotel (7n)',
        domain: 'hotel',
        required: true,
        truthStatus: 'cached',
        bookableAmount: bookableFromMajorUnits(1314.07, 'USD'),
        provenance: { provider: 'Amadeus', fetchedAt: '2026-12-15T06:00:00Z' },
      },
      {
        id: 'exc-est',
        label: 'Sintra Excursion',
        domain: 'excursion',
        required: true,
        truthStatus: 'estimate',
        modeledAmount: modeledFromMajorUnits(80, 'USD'),
      },
      {
        id: 'exc-gap',
        label: 'Machu Picchu Timed Entry',
        domain: 'excursion',
        required: true,
        truthStatus: 'gap',
        gapReason: 'beyond_booking_window',
        gapDetail: 'May 2027 tickets not yet on sale',
      },
      {
        id: 'cred-1',
        label: 'Portal Hotel Credit',
        domain: 'hotel',
        required: false,
        contingent: true,
        contingentReason: 'Requires portal booking and eligible collection',
        truthStatus: 'cached',
        bookableAmount: bookableFromMajorUnits(-250, 'USD'),
      },
    ];

    const result = reconcileLedger(items, {
      currency: 'USD',
      nowIso: '2026-12-15T12:30:00Z',
    });

    // Bookable total = 1511.58 + 1314.07 = 2825.65 ONLY (no $80 estimate, no -$250 contingent credit!)
    assert.equal(result.bookableTotal.amountMinor, 282565);
    assert.equal(result.quarantinedEstimateTotal.amountMinor, 8000);
    assert.equal(result.quarantinedEstimates.length, 1);
    assert.equal(result.contingentTotal.amountMinor, -25000);
    assert.equal(result.contingentItems.length, 1);
    assert.equal(result.gaps.length, 1);
    assert.equal(result.gaps[0]?.reason, 'beyond_booking_window');
    assert.equal(result.isPartial, true);
    assert.equal(
      result.totalLabel,
      'Partial total — Sintra Excursion, Machu Picchu Timed Entry excluded'
    );
    assert.equal(result.bookableCoverageRatio, 0.5);
  });

  it('labels complete bookable trips cleanly when no required gaps or estimates exist', () => {
    const items: PricedItem[] = [
      {
        id: 'flt-1',
        label: 'Flights',
        domain: 'flight',
        required: true,
        truthStatus: 'live',
        bookableAmount: bookableFromMajorUnits(1200, 'USD'),
      },
      {
        id: 'htl-1',
        label: 'Hotel',
        domain: 'hotel',
        required: true,
        truthStatus: 'live',
        bookableAmount: bookableFromMajorUnits(1400, 'USD'),
      },
    ];

    const result = reconcileLedger(items, { currency: 'USD' });
    assert.equal(result.bookableTotal.amountMinor, 260000);
    assert.equal(result.isPartial, false);
    assert.equal(result.totalLabel, 'Bookable total');
    assert.equal(result.bookableCoverageRatio, 1);
  });
});

describe('@tripbuilder/truth — same-date alignment', () => {
  it('passes when flight arrival/return exactly match hotel check-in/check-out', () => {
    const res = checkSameDateAlignment(
      { arrivalLocalDate: '2027-05-11', returnLocalDate: '2027-05-18' },
      { checkInDate: '2027-05-11', checkOutDate: '2027-05-18' }
    );
    assert.equal(res.aligned, true);
    if (res.aligned) {
      assert.equal(res.nights, 7);
    }
  });

  it('returns unaligned_dates when overnight flight arrives a day after hotel check-in (17/110 rule)', () => {
    const res = checkSameDateAlignment(
      { arrivalLocalDate: '2027-05-11', returnLocalDate: '2027-05-17' },
      { checkInDate: '2027-05-10', checkOutDate: '2027-05-17' }
    );
    assert.equal(res.aligned, false);
    if (!res.aligned) {
      assert.equal(res.gapReason, 'unaligned_dates');
      assert.ok(res.mismatchDetails.some((d) => d.includes('Arrival/check-in mismatch')));
    }
  });
});

describe('@tripbuilder/truth — claim ceiling', () => {
  it('allows bookable and least_money claims only when all 4 thresholds pass', () => {
    const passing = assertClaimAllowed('bookable', {
      trackABookable: 14,
      trackBBookable: 14,
      withinTwoPctRatio: 0.9,
      p0Count: 0,
    });
    assert.equal(passing.allowed, true);
    assert.equal(passing.failedChecks.length, 0);

    const passingLeast = assertClaimAllowed('least_money', {
      trackABookable: 15,
      trackBBookable: 15,
      withinTwoPctRatio: 0.95,
      p0Count: 0,
    });
    assert.equal(passingLeast.allowed, true);
  });

  it('blocks bookable/least_money claims and returns safe fallback copy on any threshold failure', () => {
    const failTrackA = assertClaimAllowed('bookable', {
      trackABookable: 13,
      trackBBookable: 15,
      withinTwoPctRatio: 0.95,
      p0Count: 0,
    });
    assert.equal(failTrackA.allowed, false);
    assert.equal(failTrackA.copy, failTrackA.fallbackCopy);
    assert.equal(failTrackA.failedChecks.length, 1);

    const failP0 = assertClaimAllowed('least_money', {
      trackABookable: 15,
      trackBBookable: 15,
      withinTwoPctRatio: 0.95,
      p0Count: 1,
    });
    assert.equal(failP0.allowed, false);
    assert.ok(failP0.failedChecks[0]?.includes('P0'));

    const failRatio = assertClaimAllowed('bookable', {
      trackABookable: 14,
      trackBBookable: 14,
      withinTwoPctRatio: 0.89,
      p0Count: 0,
    });
    assert.equal(failRatio.allowed, false);

    // Planning estimates remain allowed even when audit is 0/15
    const estimateOk = assertClaimAllowed('planning_estimate', {
      trackABookable: 0,
      trackBBookable: 0,
      withinTwoPctRatio: 0,
      p0Count: 7,
    });
    assert.equal(estimateOk.allowed, true);
  });
});
