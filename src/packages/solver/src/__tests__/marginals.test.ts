import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildLisbonAthensJuneGraph,
  computeExtensionMarginals,
  solveTripDP,
  TUNED_UTILITY_CONFIG,
  type SolverGraph,
  type TripSpec,
} from '../index.js';

describe('@tripbuilder/solver — re-optimized extension marginals', () => {
  it('catches asymmetric Santorini return-hop spike and computes exact night give-ups', () => {
    const graph = buildLisbonAthensJuneGraph();
    const spec: TripSpec = {
      totalNights: 14,
      startDate: '2027-06-08',
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      extensionMinNights: 2,
    };

    const report = computeExtensionMarginals(spec, graph, TUNED_UTILITY_CONFIG);

    // Baseline must contain anchors only (Lisbon + Athens)
    assert.equal(report.baseline.stops.length, 2);
    assert.equal(report.marginals.length, 3); // madrid, porto, santorini

    const santorini = report.marginals.find((m) => m.extensionCityId === 'santorini');
    if (santorini === undefined) {
      assert.fail('Expected Santorini marginal entry');
    }

    // Verify exact definition: marginal = bestWith - bestWithout
    assert.ok(
      Math.abs(
        santorini.marginalCostUsd -
          (santorini.bestWith.totalCostUsd - santorini.bestWithout.totalCostUsd)
      ) < 0.02
    );
    assert.ok(
      Math.abs(
        santorini.marginalValueUsd -
          (santorini.bestWith.valueUsd - santorini.bestWithout.valueUsd)
      ) < 0.02
    );

    // Naive outbound Athens->Santorini hop is only $130; true re-optimized marginal catches
    // expensive return hop ($540+) and Santorini hotel premium (+$125/nt)
    const naiveOutboundArc = graph.getArc('athens', 'santorini', '2027-06-14');
    if (naiveOutboundArc === undefined) {
      assert.fail('Expected athens->santorini arc');
    }
    assert.ok(
      santorini.marginalCostUsd > naiveOutboundArc.priceUsd + 250,
      `Expected Santorini marginal (${String(santorini.marginalCostUsd)}) > naive outbound + $250`
    );

    // Give-ups must explicitly account for nights shifted away from anchors
    assert.ok(santorini.giveUps.length > 0);
    const totalNightsTaken = santorini.giveUps.reduce(
      (sum, g) => sum + (g.deltaNights < 0 ? Math.abs(g.deltaNights) : 0),
      0
    );
    const santoriniStop = santorini.bestWith.stops.find((s) => s.cityId === 'santorini');
    if (santoriniStop === undefined) {
      assert.fail('Expected Santorini stop in bestWith');
    }
    assert.equal(totalNightsTaken, santoriniStop.nights);
    assert.ok(
      santorini.giveUps.some((g) => /^takes \d+n from .+ \(\d+->\d+\)$/.test(g.description))
    );
  });

  it('jointly re-optimizes across multiple candidate start dates when supplied', () => {
    const graph = buildLisbonAthensJuneGraph();
    const spec: TripSpec = {
      totalNights: 14,
      startDate: '2027-06-01',
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      extensionMinNights: 2,
    };

    const report = computeExtensionMarginals(spec, graph, TUNED_UTILITY_CONFIG, {
      candidateStartDates: ['2027-06-05', '2027-06-08', '2027-06-12'],
      extensionCityIds: ['porto', 'madrid'],
    });

    assert.equal(report.marginals.length, 2);
    for (const m of report.marginals) {
      assert.ok(
        Math.abs(m.marginalCostUsd - (m.bestWith.totalCostUsd - m.bestWithout.totalCostUsd)) < 0.02
      );
    }
  });

  it('solves 21-night itineraries cleanly for 2 anchors (expanded maxNights) and 3 country anchors (Spain/Italy/Greece)', () => {
    const base = buildLisbonAthensJuneGraph();
    const expandedGraph: SolverGraph = {
      cities: base.cities.map((c) =>
        c.id === 'lisbon' || c.id === 'athens'
          ? { ...c, maxNights: 13 }
          : c.id === 'madrid'
            ? { ...c, isAnchor: true, minNights: 3, maxNights: 10 }
            : c,
      ),
      getHotelPrice: (cityId, date) => base.getHotelPrice(cityId, date),
      getArc: (fromId, toId, date) => base.getArc(fromId, toId, date),
      getGatewayCost: (entryId, exitId, start, end) =>
        base.getGatewayCost(entryId, exitId, start, end),
    };

    const twoAnchorSpec: TripSpec = {
      totalNights: 21,
      startDate: '2027-06-03',
      anchorIds: ['lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { lisbon: 4, athens: 3 },
      extensionMinNights: 2,
    };
    const twoReport = computeExtensionMarginals(twoAnchorSpec, expandedGraph, TUNED_UTILITY_CONFIG, {
      extensionCityIds: ['porto', 'santorini'],
    });
    assert.equal(twoReport.baseline.stops.length, 2);
    assert.equal(
      twoReport.baseline.stops.reduce((s, x) => s + x.nights, 0),
      21,
    );

    const threeAnchorSpec: TripSpec = {
      totalNights: 21,
      startDate: '2027-06-03',
      anchorIds: ['madrid', 'lisbon', 'athens'],
      maxExtensions: 1,
      anchorMinNights: { madrid: 3, lisbon: 3, athens: 3 },
      extensionMinNights: 2,
    };
    const dpRes = solveTripDP(threeAnchorSpec, expandedGraph, {
      config: TUNED_UTILITY_CONFIG,
      beamWidth: 120,
      topK: 4,
    });
    assert.ok(dpRes.topItineraries.length > 0);
    assert.equal(
      dpRes.topItineraries[0]!.stops.reduce((s, x) => s + x.nights, 0),
      21,
    );
    const threeReport = computeExtensionMarginals(
      threeAnchorSpec,
      expandedGraph,
      TUNED_UTILITY_CONFIG,
      { extensionCityIds: ['porto'] },
    );
    assert.equal(threeReport.baseline.stops.length, 3);
    assert.equal(
      threeReport.baseline.stops.reduce((s, x) => s + x.nights, 0),
      21,
    );
  });
});
