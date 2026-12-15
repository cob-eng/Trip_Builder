import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  anchorDepthTerm,
  applyPacePreset,
  calibratedZScore,
  CHINA_CALIBRATION_CITIES,
  CHINA_RANKINGS_BENCHMARK,
  citySatiationUtils,
  computeCityTailDepth,
  computeCobbDouglasQualityA,
  computeLambdaBreakpoint,
  computeTauFromTailDepth,
  doorToDoorHours,
  evaluateTauVsLogPopulationFalsifier,
  haversineKm,
  scoreItinerary,
  shrinkRating,
  TUNED_UTILITY_CONFIG,
  TUNED_UTILITY_CONFIG_EXACT,
  varietyBonusUtils,
  type ScorableArc,
  type ScorableStop,
} from '../index.js';

describe('@tripbuilder/solver — geometry', () => {
  it('computes accurate Haversine distance and ground vs flight doorToDoorHours', () => {
    const lisbon = { lat: 38.7223, lon: -9.1393, country: 'Portugal' };
    const porto = { lat: 41.1579, lon: -8.6291, country: 'Portugal' };
    const athens = { lat: 37.9838, lon: 23.7275, country: 'Greece' };
    const santorini = { lat: 36.3932, lon: 25.4615, country: 'Greece', isIsland: true };

    const lisToOpoKm = haversineKm(lisbon, porto);
    assert.ok(lisToOpoKm > 265 && lisToOpoKm < 285, `Expected ~274km, got ${String(lisToOpoKm)}`);

    // Ground leg <= 483 km: dist / 72.4205 + 1.0
    const groundHrs = doorToDoorHours(lisbon, porto);
    assert.ok(Math.abs(groundHrs - (lisToOpoKm / 72.4205 + 1.0)) < 1e-9);

    // International flight > 483 km: dist / 804.672 + 2.0 + 0.5
    const lisToAthKm = haversineKm(lisbon, athens);
    assert.ok(lisToAthKm > 2800 && lisToAthKm < 2920);
    const intlFlightHrs = doorToDoorHours(lisbon, athens);
    assert.ok(Math.abs(intlFlightHrs - (lisToAthKm / 804.672 + 2.5)) < 1e-9);

    // Domestic island flight (same country, isIsland=true): dist / 804.672 + 1.5 + 0.5
    const athToJtrKm = haversineKm(athens, santorini);
    const domIslandHrs = doorToDoorHours(athens, santorini);
    assert.ok(Math.abs(domIslandHrs - (athToJtrKm / 804.672 + 2.0)) < 1e-9);

    // Explicit override takes precedence
    assert.equal(doorToDoorHours(lisbon, athens, 6.2), 6.2);
  });
});

describe('@tripbuilder/solver — utility v2 & China rankings parity', () => {
  it('matches CHINA_UTILITY.md lines 25-28 priors exactly and achieves tight parity with china-rankings.csv', () => {
    const byId = new Map(CHINA_CALIBRATION_CITIES.map((c) => [c.id, c]));

    // Verify exact CHINA_UTILITY.md lines 25-28 table (11 cities: A / tau / hotel $/night)
    const expectedPriors: ReadonlyArray<readonly [string, number, number, number]> = [
      ['beijing', 9.2, 5.5, 140],
      ['xian', 8.4, 3.5, 90],
      ['chengdu', 8.8, 4.5, 90],
      ['chongqing', 8.9, 4.0, 85],
      ['changsha', 7.6, 2.8, 75],
      ['zhangjiajie', 8.7, 3.2, 80],
      ['shanghai', 9.0, 4.5, 150],
      ['hong_kong', 9.3, 5.0, 200],
      ['guilin', 8.8, 3.5, 85],
      ['guangzhou', 8.3, 3.8, 110],
      ['suzhou', 8.0, 2.5, 90],
    ];
    for (const [id, a, tau, hotel] of expectedPriors) {
      const city = byId.get(id);
      if (city === undefined) {
        assert.fail(`Missing China calibration city "${id}"`);
      }
      assert.equal(city.qualityA, a);
      assert.equal(city.tau, tau);
      assert.equal(city.defaultHotelUsdPerNight, hotel);
      assert.equal(city.truthStatus, 'estimate');
      assert.equal(city.source, 'hand_prior_quarantined');
    }

    for (const row of CHINA_RANKINGS_BENCHMARK) {
      const stops: ScorableStop[] = row.stops.map((s) => {
        const city = byId.get(s.cityId);
        if (city === undefined) {
          assert.fail(`Missing China prior for ${s.cityId}`);
        }
        return {
          cityId: city.id,
          cityName: city.name,
          nights: s.nights,
          qualityA: city.qualityA,
          tau: city.tau,
          isAnchor: city.isAnchor,
        };
      });

      const hops = Math.max(0, stops.length - 1);
      const perHopHrs = hops > 0 ? row.doorHours / hops : 0;
      const arcs: ScorableArc[] = Array.from({ length: hops }, () => ({
        durationHours: perHopHrs,
      }));

      const scored = scoreItinerary(
        stops,
        arcs,
        row.modeledCostUsd,
        TUNED_UTILITY_CONFIG
      );

      assert.ok(
        Math.abs(scored.utils - row.expectedUtils) <= 0.15,
        `Rank ${String(row.rank)} utils drift: got ${String(scored.utils)} vs expected ${String(row.expectedUtils)}`
      );
      assert.ok(
        Math.abs(scored.valueUsd - row.expectedValueUsd) <= 5,
        `Rank ${String(row.rank)} value drift: got ${String(scored.valueUsd)} vs expected ${String(row.expectedValueUsd)}`
      );

      // Verify TUNED_UTILITY_CONFIG_EXACT also stays tightly aligned
      const scoredExact = scoreItinerary(
        stops,
        arcs,
        row.modeledCostUsd,
        TUNED_UTILITY_CONFIG_EXACT
      );
      assert.ok(Math.abs(scoredExact.utils - row.expectedUtils) <= 0.15);
    }
  });

  it('supports both normalized_exp (first night = A) and asymptotic_exp satiation forms', () => {
    const firstNorm = citySatiationUtils(9.0, 4.0, 1, 1.29, 'normalized_exp');
    assert.ok(Math.abs(firstNorm - 9.0) < 1e-12);

    const asym1 = citySatiationUtils(9.0, 4.0, 1, 1.29, 'asymptotic_exp');
    const asym4 = citySatiationUtils(9.0, 4.0, 4, 1.29, 'asymptotic_exp');
    assert.ok(asym4 > asym1 && asym4 < 9.0 * 4.0 * 1.29);
  });

  it('computes geometric variety bonus and anchorDepthTerm accurately', () => {
    // B_2 = 1.14, B_3 = 1.14*0.48 = 0.5472, B_4 = 1.14*0.48^2 = 0.262656
    const b2 = varietyBonusUtils(2, 1.14, 0.48);
    const b3 = varietyBonusUtils(3, 1.14, 0.48);
    assert.ok(Math.abs(b2 - 1.14) < 1e-12);
    assert.ok(Math.abs(b3 - (1.14 + 1.14 * 0.48)) < 1e-12);

    const depth = anchorDepthTerm([
      { isAnchor: true, nights: 6 },  // log2(2) = 1.0
      { isAnchor: true, nights: 3 },  // 0
      { isAnchor: false, nights: 6 }, // 0 (not anchor)
    ]);
    assert.ok(Math.abs(depth - 1.0) < 1e-12);
  });

  it('applyPacePreset scales variety/mu/anchorDepth and NEVER mutates tauScale or input config', () => {
    const snapshot = { ...TUNED_UTILITY_CONFIG };
    const slow = applyPacePreset(TUNED_UTILITY_CONFIG, 'slow');
    const fast = applyPacePreset(TUNED_UTILITY_CONFIG, 'fast');

    // Input untouched
    assert.deepEqual(TUNED_UTILITY_CONFIG, snapshot);

    // tauScale strictly invariant
    assert.equal(slow.tauScale, TUNED_UTILITY_CONFIG.tauScale);
    assert.equal(fast.tauScale, TUNED_UTILITY_CONFIG.tauScale);

    // Direction checks
    assert.ok(slow.varietyB2 < TUNED_UTILITY_CONFIG.varietyB2);
    assert.ok(slow.hopPenaltyUsd > TUNED_UTILITY_CONFIG.hopPenaltyUsd);
    assert.ok(slow.anchorDepthWeight > TUNED_UTILITY_CONFIG.anchorDepthWeight);

    assert.ok(fast.varietyB2 > TUNED_UTILITY_CONFIG.varietyB2);
    assert.ok(fast.hopPenaltyUsd < TUNED_UTILITY_CONFIG.hopPenaltyUsd);
    assert.ok(fast.anchorDepthWeight < TUNED_UTILITY_CONFIG.anchorDepthWeight);
  });

  it('computes exact lambda breakpoint between competing itineraries', () => {
    const cheap = { utils: 100, effectiveCostUsd: 4000 };
    const richer = { utils: 110, effectiveCostUsd: 4550 };
    const bp = computeLambdaBreakpoint(cheap, richer);
    assert.equal(bp.relation, 'crossing');
    assert.equal(bp.winnerAboveBreakpoint, 'b');
    assert.ok(bp.lambdaBreakpoint !== null && Math.abs(bp.lambdaBreakpoint - 55) < 1e-9);

    const dominated = computeLambdaBreakpoint(
      { utils: 110, effectiveCostUsd: 3900 },
      { utils: 100, effectiveCostUsd: 4200 }
    );
    assert.equal(dominated.relation, 'a_dominates');
    assert.equal(dominated.lambdaBreakpoint, null);
  });
});

describe('@tripbuilder/solver — two-level city quality & Cobb-Douglas', () => {
  it('applies Bayesian shrinkage, calibrated z-scores, tail depth N_eff, and tau mapping', () => {
    // Tokyo Tabelog 3.6 (mu=3.1, sigma=0.25) vs Omaha Google 4.6 (mu=4.3, sigma=0.35)
    const tokyoShrunk = shrinkRating(3.6, 500, 3.1, 100);
    const tokyoZ = calibratedZScore(tokyoShrunk, 3.1, 0.25);

    const omahaShrunk = shrinkRating(4.6, 500, 4.3, 100);
    const omahaZ = calibratedZScore(omahaShrunk, 4.3, 0.35);

    assert.ok(tokyoZ > omahaZ, `Expected Tokyo calibrated z (${String(tokyoZ)}) > Omaha (${String(omahaZ)})`);

    const tail = computeCityTailDepth([
      {
        id: 't1',
        category: 'food',
        rating: 3.7,
        reviewCount: 400,
        cellPriorMeanC: 3.1,
        shrinkageM: 100,
        refMeanMu: 3.1,
        refStdSigma: 0.25,
      },
      {
        id: 't2',
        category: 'sights',
        rating: 4.8,
        reviewCount: 1000,
        cellPriorMeanC: 4.2,
        shrinkageM: 100,
        refMeanMu: 4.2,
        refStdSigma: 0.3,
      },
    ]);

    assert.ok(tail.nEff > 1.8 && tail.nEff <= 2.0);
    const tau = computeTauFromTailDepth(tail.nEff);
    assert.ok(tau > 1.5);
  });

  it('computes Cobb-Douglas quality A_i with inland renormalization when beach is absent', () => {
    const coastal = computeCobbDouglasQualityA({ food: 0.9, beach: 0.8, sights: 0.85 });
    assert.equal(coastal.inlandRenormalized, false);
    const expectedCoastal = 10 * Math.pow(0.9, 0.35) * Math.pow(0.8, 0.25) * Math.pow(0.85, 0.4);
    assert.ok(Math.abs(coastal.qualityA - expectedCoastal) < 1e-12);

    const inland = computeCobbDouglasQualityA({ food: 0.9, sights: 0.85 });
    assert.equal(inland.inlandRenormalized, true);
    assert.equal(inland.effectiveWeights.beach, 0);
    assert.ok(
      Math.abs(inland.effectiveWeights.food + inland.effectiveWeights.sights - 1.0) < 1e-12
    );
    const expectedInland =
      10 * Math.pow(0.9, 0.35 / 0.75) * Math.pow(0.85, 0.4 / 0.75);
    assert.ok(Math.abs(inland.qualityA - expectedInland) < 1e-12);
  });

  it('evaluateTauVsLogPopulationFalsifier keeps tau when it beats ln(population) and drops it otherwise', () => {
    // Tourist-rich compact cities (Kyoto, Florence, Venice) vs large lower-stay metros:
    // excursionTailTau predicts published nights far better than ln(population).
    const tauWins = evaluateTauVsLogPopulationFalsifier([
      { cityId: 'paris', publishedNights: 5.0, excursionTailTau: 5.2, population: 2_100_000 },
      { cityId: 'kyoto', publishedNights: 4.5, excursionTailTau: 4.6, population: 1_450_000 },
      { cityId: 'florence', publishedNights: 3.5, excursionTailTau: 3.6, population: 380_000 },
      { cityId: 'houston', publishedNights: 2.0, excursionTailTau: 2.1, population: 2_300_000 },
      { cityId: 'phoenix', publishedNights: 2.2, excursionTailTau: 2.2, population: 1_650_000 },
    ]);
    assert.equal(tauWins.keepExcursionTailTau, true);
    assert.equal(tauWins.verdict, 'keep_excursion_tail_tau');
    assert.ok(tauWins.tauPearsonR > tauWins.logPopPearsonR);
    assert.ok(tauWins.tauRmse < tauWins.logPopRmse);

    // Counter-case: population predicts published nights cleanly while excursionTailTau is noisy -> DROP
    const popWins = evaluateTauVsLogPopulationFalsifier([
      { cityId: 'c1', publishedNights: 2.0, excursionTailTau: 4.5, population: 200_000 },
      { cityId: 'c2', publishedNights: 3.0, excursionTailTau: 2.0, population: 1_000_000 },
      { cityId: 'c3', publishedNights: 4.0, excursionTailTau: 5.0, population: 5_000_000 },
      { cityId: 'c4', publishedNights: 5.0, excursionTailTau: 2.5, population: 20_000_000 },
    ]);
    assert.equal(popWins.keepExcursionTailTau, false);
    assert.equal(popWins.verdict, 'drop_excursion_tail_tau');
  });
});
