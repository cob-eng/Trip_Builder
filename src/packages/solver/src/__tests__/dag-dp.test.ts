import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBookingDag,
  buildLisbonAthensJuneGraph,
  CHINA_CALIBRATION_CITIES,
  DAY_TRIP_MAX_DISTANCE_KM,
  EUROPE_12_CITIES,
  evaluateEligibility,
  evaluateTransferGuardrail,
  findDayTripArcs,
  LISBON_ATHENS_JUNE_CITIES,
  prefilterCorridorCandidates,
  routePayments,
  solveDagDp,
  solveTripDP,
  TUNED_UTILITY_CONFIG,
  verifyItineraryInvariants,
  type PaymentCredit,
  type StayPlanInput,
  type TripSpec,
} from '../index.js';

describe('@tripbuilder/solver — time-expanded DAG DP', () => {
  it('passes all strict invariants across the full 30-day June Lisbon+Athens grid', () => {
    const graph = buildLisbonAthensJuneGraph();
    let totalVerified = 0;

    for (let day = 1; day <= 30; day += 1) {
      const startDate = `2027-06-${String(day).padStart(2, '0')}`;
      const spec: TripSpec = {
        totalNights: 14,
        startDate,
        anchorIds: ['lisbon', 'athens'],
        maxExtensions: 1,
        anchorMinNights: { lisbon: 4, athens: 3 },
        extensionMinNights: 2,
      };

      const solutions = solveDagDp(spec, graph, {
        config: TUNED_UTILITY_CONFIG,
        beamWidth: 200,
        maxResults: 10,
      });

      assert.ok(solutions.length > 0, `Expected feasible solutions on ${startDate}`);
      for (const sol of solutions) {
        const check = verifyItineraryInvariants(sol, spec, LISBON_ATHENS_JUNE_CITIES);
        assert.equal(
          check.valid,
          true,
          `Invariant violation on ${startDate}: ${check.violations.join('; ')}`
        );
        totalVerified += 1;
      }

      const top = solutions[0];
      assert.ok(top !== undefined && top.labels.includes('best_value'));
    }

    assert.ok(totalVerified >= 30);
  });

  it('catches intentional invariant violations via verifyItineraryInvariants', () => {
    const graph = buildLisbonAthensJuneGraph();
    const spec: TripSpec = {
      totalNights: 14,
      startDate: '2027-06-08',
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      extensionMinNights: 2,
    };
    const [top] = solveDagDp(spec, graph, { maxResults: 1 });
    if (top === undefined) {
      assert.fail('Expected top solution');
    }

    // Tamper with total nights
    const broken = {
      ...top,
      stops: top.stops.map((s, idx) => (idx === 0 ? { ...s, nights: 2 } : s)),
    };
    const check = verifyItineraryInvariants(broken, spec, LISBON_ATHENS_JUNE_CITIES);
    assert.equal(check.valid, false);
    assert.ok(check.violations.length >= 2);
  });

  it('solveTripDP returns top 3-4 ranked itineraries with classic_match vs reveal divergence annotations', () => {
    const graph = buildLisbonAthensJuneGraph();
    const spec: TripSpec = {
      totalNights: 14,
      startDate: '2027-06-08',
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      extensionMinNights: 2,
      // Classic baseline route includes Lisbon + Athens + Madrid
      establishedRoutes: [['lisbon', 'athens', 'madrid']],
    };

    const result = solveTripDP(spec, graph, {
      config: TUNED_UTILITY_CONFIG,
      topK: 4,
    });

    assert.ok(
      result.topItineraries.length >= 3 && result.topItineraries.length <= 4,
      `Expected 3-4 top itineraries, got ${String(result.topItineraries.length)}`
    );

    result.topItineraries.forEach((it, idx) => {
      assert.equal(it.rank, idx + 1);
      assert.ok(
        it.divergence.kind === 'classic_match' || it.divergence.kind === 'reveal',
        `Unexpected divergence kind: ${it.divergence.kind}`
      );
    });

    // At least one classic_match (Lisbon+Athens+Madrid) and at least one reveal (e.g. Porto or Santorini or 2-city)
    assert.ok(result.topItineraries.some((it) => it.divergence.kind === 'classic_match'));
    assert.ok(result.topItineraries.some((it) => it.divergence.kind === 'reveal'));
  });
});

describe('@tripbuilder/solver — corridor prefiltering', () => {
  it('filters candidates by corridor distance, flight/door hours, and maxCandidates cap', () => {
    const lisbon = EUROPE_12_CITIES.find((c) => c.id === 'lisbon');
    const barcelona = EUROPE_12_CITIES.find((c) => c.id === 'barcelona');
    if (lisbon === undefined || barcelona === undefined) {
      assert.fail('Expected Lisbon and Barcelona in EUROPE_12_CITIES');
    }

    const res = prefilterCorridorCandidates([lisbon, barcelona], EUROPE_12_CITIES, {
      maxCorridorDistanceKm: 1200,
      maxFlightHours: 2.5,
      maxDoorHours: 5.0,
      maxCandidates: 5,
    });

    assert.ok(res.accepted.length <= 5);
    assert.ok(res.accepted.some((c) => c.city.id === 'madrid'));
    // Istanbul is far beyond the Lisbon-Barcelona corridor
    assert.ok(res.rejected.some((r) => r.city.id === 'istanbul'));
    // Anchors themselves are excluded from extension candidates
    assert.ok(res.rejected.some((r) => r.city.id === 'lisbon' && r.reason === 'is_anchor'));
  });

  it('identifies 0-night day-trip arcs within <= 121 km (~75 mi) of an anchor (e.g. Shanghai -> Suzhou)', () => {
    assert.equal(DAY_TRIP_MAX_DISTANCE_KM, 121);
    const shanghai = CHINA_CALIBRATION_CITIES.find((c) => c.id === 'shanghai');
    if (shanghai === undefined) {
      assert.fail('Expected shanghai in CHINA_CALIBRATION_CITIES');
    }

    const dayTrips = findDayTripArcs([shanghai], CHINA_CALIBRATION_CITIES);
    assert.ok(dayTrips.some((dt) => dt.destinationCityId === 'suzhou' && dt.nights === 0));
    assert.ok(dayTrips.every((dt) => dt.distanceKm <= DAY_TRIP_MAX_DISTANCE_KM && dt.nights === 0));
    assert.equal(
      dayTrips.some((dt) => dt.destinationCityId === 'beijing'),
      false
    );

    const corridor = prefilterCorridorCandidates([shanghai], CHINA_CALIBRATION_CITIES);
    const suzhouCand = corridor.accepted.find((c) => c.city.id === 'suzhou');
    assert.ok(
      suzhouCand !== undefined &&
        suzhouCand.isDayTripCandidate === true &&
        suzhouCand.recommendedAttachment === 'day_trip'
    );
  });
});

describe('@tripbuilder/solver — payment routing & split-stay credit engine', () => {
  it('evaluates declarative EligibilityPredicate DSL with explicit failure reasons', () => {
    const predicate = {
      type: 'all' as const,
      predicates: [
        { type: 'channel_is' as const, channel: 'portal' },
        { type: 'collection_in' as const, collections: ['edit_collection'] },
        { type: 'nights_at_least' as const, nights: 2 },
        { type: 'stay_within' as const, startDate: '2027-01-01', endDate: '2027-12-31' },
      ],
    };

    const ok = evaluateEligibility(predicate, {
      bookingId: 'b1',
      cityId: 'lisbon',
      checkInDate: '2027-06-08',
      checkOutDate: '2027-06-10',
      nights: 2,
      channel: 'portal',
      collection: 'edit_collection',
      baseCostCents: 60000,
    });
    assert.equal(ok.eligible, true);

    const bad = evaluateEligibility(predicate, {
      bookingId: 'b2',
      cityId: 'lisbon',
      checkInDate: '2027-06-08',
      checkOutDate: '2027-06-09',
      nights: 1,
      channel: 'direct',
      collection: 'other',
      baseCostCents: 30000,
    });
    assert.equal(bad.eligible, false);
    assert.equal(bad.failedReasons.length, 3);
  });

  it('discovers 2+2 split-stay when two non-combinable credits beat move penalty and separates contingent credits', () => {
    const stay: StayPlanInput = {
      stayId: 'lisbon-4n',
      cityId: 'lisbon',
      checkInDate: '2027-06-08',
      checkOutDate: '2027-06-12',
      nights: 4,
      channel: 'portal',
      collection: 'edit_collection',
      baseCostCents: 100000, // $1,000
      allowTwoPlusTwoSplit: true,
      splitMovePenaltyCents: 7500, // $75 move friction
    };

    const editPred = {
      type: 'all' as const,
      predicates: [
        { type: 'channel_is' as const, channel: 'portal' },
        { type: 'collection_in' as const, collections: ['edit_collection'] },
        { type: 'nights_at_least' as const, nights: 2 },
      ],
    };

    const credits: PaymentCredit[] = [
      {
        id: 'edit-1',
        label: 'Portal Hotel Credit #1',
        amountCents: 25000,
        combinableWith: 'none',
        eligibility: editPred,
      },
      {
        id: 'edit-2',
        label: 'Portal Hotel Credit #2',
        amountCents: 25000,
        combinableWith: 'none',
        eligibility: editPred,
        contingent: true,
        contingentReason: 'Requires second cardholder enrollment confirmation',
      },
    ];

    const routed = routePayments([stay], credits);

    // 2+2 split deploys both $250 credits ($500 total - $75 move penalty > $250 intact)
    assert.deepEqual(routed.usedSplitStayIds, ['lisbon-4n']);
    assert.equal(routed.bookings.length, 2);
    assert.equal(routed.totalCommittedCreditsCents, 25000);
    assert.equal(routed.totalContingentCreditsCents, 25000);
    assert.equal(routed.committedNetCashCents, 75000);
    assert.equal(routed.projectedNetCashWithContingentCents, 50000);
    assert.equal(routed.contingentStackingUsed, true);
    assert.deepEqual(routed.contingentCreditIds, ['edit-2']);
    assert.equal(routed.remainingCreditBalancesCents['edit-1'], 0);
    assert.equal(routed.remainingCreditBalancesCents['edit-2'], 0);
  });
});

describe('@tripbuilder/solver — booking DAG & 5-point transfer guardrail', () => {
  it('blocks transfer_points and downstream book_award unless all 5 guardrail points pass', () => {
    const failingGuardrail = evaluateTransferGuardrail({
      awardSpaceConfirmed: true,
      inventoryConfidence: 'seen',
      seatsAvailable: 2,
      travelersRequired: 2,
      feesChecked: true,
      cancellationTermsChecked: true,
      humanConfirmedIrreversibleTransfer: false, // Point 5 missing!
    });
    assert.equal(failingGuardrail.passed, false);
    assert.equal(failingGuardrail.checks.humanConfirmation, false);

    const blockedPlan = buildBookingDag([
      {
        id: 'book-award',
        kind: 'book_award',
        label: 'Book Award Flight',
        dependsOn: ['xfer-pts'],
        irreversibility: 'costly',
      },
      {
        id: 'xfer-pts',
        kind: 'transfer_points',
        label: 'Transfer Points to Airline',
        dependsOn: ['confirm-award'],
        irreversibility: 'irreversible',
        transferGuardrail: {
          awardSpaceConfirmed: true,
          inventoryConfidence: 'seen',
          seatsAvailable: 2,
          travelersRequired: 2,
          feesChecked: true,
          cancellationTermsChecked: true,
          humanConfirmedIrreversibleTransfer: false,
        },
      },
      {
        id: 'confirm-award',
        kind: 'confirm_availability',
        label: 'Confirm Live Award Space',
        dependsOn: ['hold-hotel'],
        irreversibility: 'reversible',
      },
      {
        id: 'hold-hotel',
        kind: 'hold',
        label: 'Place Refundable Hotel Hold',
        irreversibility: 'reversible',
      },
    ]);

    assert.deepEqual(
      blockedPlan.orderedActions.map((a) => a.id),
      ['hold-hotel', 'confirm-award', 'xfer-pts', 'book-award']
    );
    assert.equal(blockedPlan.hasBlockedActions, true);
    assert.deepEqual(blockedPlan.blockedActionIds, ['xfer-pts', 'book-award']);

    // Now confirm all 5 points -> unblocked
    const clearPlan = buildBookingDag([
      {
        id: 'xfer-pts',
        kind: 'transfer_points',
        label: 'Transfer Points to Airline',
        irreversibility: 'irreversible',
        transferGuardrail: {
          awardSpaceConfirmed: true,
          inventoryConfidence: 'seen',
          checkedAtIso: '2026-12-15T12:00:00Z',
          nowIso: '2026-12-15T12:05:00Z',
          seatsAvailable: 2,
          travelersRequired: 2,
          feesChecked: true,
          cancellationTermsChecked: true,
          humanConfirmedIrreversibleTransfer: true,
        },
      },
      {
        id: 'book-award',
        kind: 'book_award',
        label: 'Book Award Flight',
        dependsOn: ['xfer-pts'],
        irreversibility: 'costly',
      },
    ]);
    assert.equal(clearPlan.hasBlockedActions, false);
  });
});
