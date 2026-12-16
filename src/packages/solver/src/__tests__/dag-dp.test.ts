import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addDaysIso,
  buildBookingDag,
  buildLisbonAthensJuneGraph,
  CHINA_CALIBRATION_CITIES,
  createSolverGraphFromTables,
  DAY_TRIP_MAX_DISTANCE_KM,
  doorToDoorHours,
  EUROPE_12_CITIES,
  evaluateEligibility,
  evaluateTransferGuardrail,
  findDayTripArcs,
  LISBON_ATHENS_JUNE_CITIES,
  prefilterCorridorCandidates,
  routePayments,
  scoreItinerary,
  solveDagDp,
  solveTripDP,
  TUNED_UTILITY_CONFIG,
  verifyItineraryInvariants,
  type CityNode,
  type DatedArc,
  type HotelRate,
  type PaymentCredit,
  type ScorableArc,
  type ScorableStop,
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

  it('matches brute-force exact optimum on a 4-city, 10-night graph with asymmetric directional arcs and open-jaw gateway costs', () => {
    const cities: readonly CityNode[] = [
      {
        id: 'alpha',
        name: 'Alpha',
        country: 'PT',
        lat: 38.7223,
        lon: -9.1393,
        qualityA: 1.95,
        tau: 2.3,
        isAnchor: true,
        minNights: 3,
        maxNights: 7,
        defaultHotelUsdPerNight: 165,
      },
      {
        id: 'beta',
        name: 'Beta',
        country: 'GR',
        lat: 37.9838,
        lon: 23.7275,
        qualityA: 1.85,
        tau: 2.1,
        isAnchor: true,
        minNights: 2,
        maxNights: 7,
        defaultHotelUsdPerNight: 150,
      },
      {
        id: 'gamma',
        name: 'Gamma',
        country: 'ES',
        lat: 40.4168,
        lon: -3.7038,
        qualityA: 2.15,
        tau: 1.9,
        isAnchor: false,
        minNights: 2,
        maxNights: 5,
        defaultHotelUsdPerNight: 135,
      },
      {
        id: 'delta',
        name: 'Delta',
        country: 'IT',
        lat: 41.9028,
        lon: 12.4964,
        qualityA: 1.75,
        tau: 1.7,
        isAnchor: false,
        minNights: 2,
        maxNights: 5,
        defaultHotelUsdPerNight: 185,
      },
    ];

    const startDate = '2027-06-10';
    const totalNights = 10;

    // Day-varying hotel rates
    const hotelRates: HotelRate[] = [];
    for (let d = 0; d < totalNights; d += 1) {
      const date = addDaysIso(startDate, d);
      for (let ci = 0; ci < cities.length; ci += 1) {
        const c = cities[ci];
        if (c === undefined) continue;
        const base = c.defaultHotelUsdPerNight ?? 150;
        const weekendBump = (d % 7 === 2 || d % 7 === 3) ? 28 : 0;
        hotelRates.push({
          cityId: c.id,
          date,
          priceUsd: base + weekendBump + ((d * 7 + ci * 11) % 19),
        });
      }
    }

    // Strongly asymmetric directional arcs (u -> v != v -> u) across every day 1..totalNights-1
    const directionalBase: Record<string, { price: number; hours: number }> = {
      'alpha->beta': { price: 245, hours: 5.4 },
      'beta->alpha': { price: 390, hours: 6.8 },
      'alpha->gamma': { price: 78, hours: 2.6 },
      'gamma->alpha': { price: 145, hours: 3.1 },
      'alpha->delta': { price: 195, hours: 4.5 },
      'delta->alpha': { price: 260, hours: 5.2 },
      'beta->gamma': { price: 295, hours: 5.9 },
      'gamma->beta': { price: 120, hours: 4.1 },
      'beta->delta': { price: 155, hours: 3.8 },
      'delta->beta': { price: 225, hours: 4.6 },
      'gamma->delta': { price: 140, hours: 3.7 },
      'delta->gamma': { price: 185, hours: 4.2 },
    };

    const arcs: DatedArc[] = [];
    for (let d = 1; d < totalNights; d += 1) {
      const date = addDaysIso(startDate, d);
      for (const u of cities) {
        for (const v of cities) {
          if (u.id === v.id) continue;
          const specArc = directionalBase[`${u.id}->${v.id}`];
          if (specArc === undefined) continue;
          arcs.push({
            fromId: u.id,
            toId: v.id,
            date,
            priceUsd: specArc.price + ((d * 13) % 23),
            durationHours: specArc.hours,
          });
        }
      }
    }

    // Varying open-jaw gateway costs by (entry, exit)
    const gatewayMatrix: Record<string, number> = {
      'alpha|beta': 920,
      'beta|alpha': 1240,
      'alpha|gamma': 1060,
      'gamma|alpha': 1190,
      'alpha|delta': 1150,
      'delta|alpha': 1280,
      'beta|gamma': 1180,
      'gamma|beta': 980,
      'beta|delta': 1210,
      'delta|beta': 1140,
      'gamma|delta': 1120,
      'delta|gamma': 1260,
      'alpha|alpha': 1090,
      'beta|beta': 1160,
      'gamma|gamma': 1130,
      'delta|delta': 1220,
    };

    const graph = createSolverGraphFromTables({
      cities,
      hotelRates,
      arcs,
      getGatewayCost(entryCityId, exitCityId) {
        return gatewayMatrix[`${entryCityId}|${exitCityId}`];
      },
    });

    const spec: TripSpec = {
      totalNights,
      startDate,
      anchorIds: ['alpha', 'beta'],
      maxExtensions: 1,
      anchorMinNights: { alpha: 3, beta: 2 },
      extensionMinNights: 2,
      establishedRoutes: [['alpha', 'beta', 'delta']],
    };

    const minNightsOf = (city: CityNode): number =>
      city.isAnchor
        ? (spec.anchorMinNights?.[city.id] ?? city.minNights)
        : Math.max(city.minNights, spec.extensionMinNights ?? 2);

    // Build all permutations of 2 stops (both anchors) and 3 stops (both anchors + 1 extension)
    const stopPermutations: CityNode[][] = [];
    const anchors = cities.filter((c) => c.isAnchor);
    const extensions = cities.filter((c) => !c.isAnchor);

    const permute = (arr: readonly CityNode[]): CityNode[][] => {
      if (arr.length <= 1) return [[...arr]];
      const out: CityNode[][] = [];
      for (let i = 0; i < arr.length; i += 1) {
        const picked = arr[i];
        if (picked === undefined) continue;
        const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
        for (const sub of permute(rest)) {
          out.push([picked, ...sub]);
        }
      }
      return out;
    };

    stopPermutations.push(...permute(anchors));
    for (const ext of extensions) {
      stopPermutations.push(...permute([...anchors, ext]));
    }

    interface BruteCandidate {
      readonly stops: ReadonlyArray<{ cityId: string; nights: number }>;
      readonly valueUsd: number;
      readonly totalCostUsd: number;
      readonly doorHours: number;
    }

    const candidates: BruteCandidate[] = [];
    const endDate = addDaysIso(startDate, totalNights);

    const enumerateNightSplits = (
      seq: readonly CityNode[],
      idx: number,
      remaining: number,
      acc: number[]
    ): void => {
      const city = seq[idx];
      if (city === undefined) return;
      const minN = minNightsOf(city);
      const maxN = city.maxNights;
      if (idx === seq.length - 1) {
        if (remaining < minN || remaining > maxN) return;
        const nightsSplit = [...acc, remaining];

        let dayCursor = 0;
        let hotelCostUsd = 0;
        let hopCostUsd = 0;
        const scorableStops: ScorableStop[] = [];
        const scorableArcs: ScorableArc[] = [];

        for (let s = 0; s < seq.length; s += 1) {
          const stopCity = seq[s];
          const n = nightsSplit[s];
          if (stopCity === undefined || n === undefined) return;

          if (s > 0) {
            const prevCity = seq[s - 1];
            if (prevCity === undefined) return;
            const hopDate = addDaysIso(startDate, dayCursor);
            const arc = graph.getArc(prevCity.id, stopCity.id, hopDate);
            if (arc === undefined) return;
            hopCostUsd += arc.priceUsd;
            scorableArcs.push({
              durationHours: doorToDoorHours(prevCity, stopCity, arc.durationHours),
            });
          }

          for (let k = 0; k < n; k += 1) {
            const nightDate = addDaysIso(startDate, dayCursor + k);
            const rate = graph.getHotelPrice(stopCity.id, nightDate);
            if (rate === undefined) return;
            hotelCostUsd += rate;
          }

          scorableStops.push({
            cityId: stopCity.id,
            cityName: stopCity.name,
            nights: n,
            qualityA: stopCity.qualityA,
            tau: stopCity.tau,
            isAnchor: stopCity.isAnchor,
          });
          dayCursor += n;
        }

        const entryCity = seq[0];
        const exitCity = seq[seq.length - 1];
        if (entryCity === undefined || exitCity === undefined) return;
        const gatewayCostUsd = graph.getGatewayCost(
          entryCity.id,
          exitCity.id,
          startDate,
          endDate
        );
        if (gatewayCostUsd === undefined) return;

        const totalCostUsd = hotelCostUsd + hopCostUsd + gatewayCostUsd;
        const scored = scoreItinerary(
          scorableStops,
          scorableArcs,
          totalCostUsd,
          TUNED_UTILITY_CONFIG,
          spec.establishedRoutes
        );

        candidates.push({
          stops: seq.map((c, i) => ({
            cityId: c.id,
            nights: nightsSplit[i] ?? 0,
          })),
          valueUsd: scored.valueUsd,
          totalCostUsd,
          doorHours: scored.breakdown.doorHours,
        });
        return;
      }

      const maxAlloc = Math.min(maxN, remaining);
      for (let n = minN; n <= maxAlloc; n += 1) {
        acc.push(n);
        enumerateNightSplits(seq, idx + 1, remaining - n, acc);
        acc.pop();
      }
    };

    for (const seq of stopPermutations) {
      enumerateNightSplits(seq, 0, totalNights, []);
    }

    assert.equal(candidates.length, 130, 'Expected all 130 feasible 2-3 stop itineraries');

    candidates.sort((a, b) => {
      const valDiff = b.valueUsd - a.valueUsd;
      if (Math.abs(valDiff) > 1e-9) return valDiff;
      const costDiff = a.totalCostUsd - b.totalCostUsd;
      if (Math.abs(costDiff) > 1e-9) return costDiff;
      return a.doorHours - b.doorHours;
    });

    const bruteBest = candidates[0];
    if (bruteBest === undefined) {
      assert.fail('Expected at least one feasible brute-force itinerary');
    }

    const dpSolutions = solveDagDp(spec, graph, {
      config: TUNED_UTILITY_CONFIG,
      beamWidth: 200,
      maxResults: 25,
    });
    const dpTop = dpSolutions[0];
    if (dpTop === undefined) {
      assert.fail('Expected solveDagDp to return a solution');
    }

    const inv = verifyItineraryInvariants(dpTop, spec, cities);
    assert.equal(inv.valid, true, `Invariant check failed: ${inv.violations.join('; ')}`);

    assert.ok(
      Math.abs(dpTop.breakdown.valueUsd - bruteBest.valueUsd) <= 1e-6,
      `DP valueUsd (${dpTop.breakdown.valueUsd}) != brute-force optimum (${bruteBest.valueUsd})`
    );
    assert.ok(
      Math.abs(dpTop.breakdown.totalCostUsd - bruteBest.totalCostUsd) <= 1e-6,
      `DP totalCostUsd (${dpTop.breakdown.totalCostUsd}) != brute-force optimum (${bruteBest.totalCostUsd})`
    );
    assert.ok(
      Math.abs(dpTop.valueUsd - Math.round(bruteBest.valueUsd * 100) / 100) <= 1e-6
    );
    assert.ok(
      Math.abs(dpTop.totalCostUsd - Math.round(bruteBest.totalCostUsd * 100) / 100) <= 1e-6
    );
    assert.deepEqual(
      dpTop.stops.map((s) => ({ cityId: s.cityId, nights: s.nights })),
      bruteBest.stops
    );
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
