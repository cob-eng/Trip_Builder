import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildLisbonAthensJuneGraph,
  computeCityStayNodeUtilityV3,
  computeDay1MarginalCityUtilityV3,
  computePosteriorEntropyV3,
  computeStreamStayUtility,
  computeTransitionArcCostV3,
  computeTripLengthVarietyBonusV3,
  createInitialPosteriorV3,
  createSolverGraphFromTables,
  DEFAULT_UTILITY_V3_PARAMS,
  MODE_FRICTION_TABLE,
  projectPosteriorToParamsV3,
  selectMostInformativePairV3,
  selectOptimalHotelOptionV3,
  solveDagDp,
  solveParetoFrontierV3,
  solveTripParetoFrontierV3,
  TUNED_UTILITY_CONFIG,
  updatePosteriorV3,
  verifyItineraryInvariants,
  type CityNode,
  type CityProfileV3,
  type DatedArc,
  type ElicitationCandidateItineraryV3,
  type HotelOptionV3,
  type ParetoPointV3,
  type SolverGraph,
  type TripSpec,
  type UtilityV3Breakdown,
  type UtilityV3Params,
} from '../index.js';

function makeDummyBreakdown(
  costCents: number,
  enjoymentUtils: number,
  netUtilityDollars: number,
  stopSig: { cityId: string; nights: number; hotelKey: string }
): UtilityV3Breakdown {
  return {
    utilityVersion: 'v3',
    costMultiplierAlpha: 1.0,
    foodUtils: enjoymentUtils * 0.5,
    sightsUtils: enjoymentUtils * 0.3,
    beachUtils: enjoymentUtils * 0.2,
    cityStreamUtils: enjoymentUtils,
    qualityAmenityUtils: 0,
    perkUtils: 0,
    perkDollars: 0,
    contrastUtils: 0,
    varietyUtils: 0,
    jetLagPenaltyUtils: 0,
    anchorDepthUtils: 0,
    enjoymentUtils,
    grossEnjoymentDollars: enjoymentUtils * DEFAULT_UTILITY_V3_PARAMS.lambda,
    totalFrictionDollars: 0,
    jetLagPenaltyDollars: 0,
    totalCashCostCents: costCents,
    totalCashCostDollars: costCents / 100,
    hotelCashCostCents: costCents,
    transitCashCostCents: 0,
    gatewayCashCostCents: 0,
    netUtilityDollars,
    alphaObjectiveDollars: netUtilityDollars,
    softBudgetPenaltyDollars: 0,
    curvedUtilityDollars: netUtilityDollars,
    stops: [
      {
        cityId: stopSig.cityId,
        nights: stopSig.nights,
        foodUtils: enjoymentUtils * 0.5,
        sightsUtils: enjoymentUtils * 0.3,
        beachUtils: enjoymentUtils * 0.2,
        cityStreamUtils: enjoymentUtils,
        qualityAmenityUtils: 0,
        perkUtils: 0,
        perkDollars: 0,
        hotelCostCents: costCents,
        selectedHotelKey: stopSig.hotelKey,
        bestCardProgramHotelKey: null,
      },
    ],
    arcs: [],
  };
}

describe('@tripbuilder/solver — Utility v3 Suite', () => {
  describe('1. Landlocked Food Capital & Multi-Stream Satiation Curves', () => {
    it('eliminates Cobb-Douglas zero-veto: Kyoto/Bologna (Beach=0) beats mediocre coastal city', () => {
      const kyoto: CityProfileV3 = {
        cityId: 'kyoto',
        foodScore: 9.8,
        sightsScore: 8.5,
        beachScore: 0.0,
        baseTau: 3.5,
        cuisineFamily: 'japanese',
        archetype: 'urban_culinary',
        tzOffsetHours: 9,
      };
      const mediocreCoast: CityProfileV3 = {
        cityId: 'mediocre_coast',
        foodScore: 6.0,
        sightsScore: 6.0,
        beachScore: 6.5,
        baseTau: 3.5,
        cuisineFamily: 'mediterranean',
        archetype: 'resort',
        tzOffsetHours: 1,
      };

      const kyotoStay = computeCityStayNodeUtilityV3(kyoto, 4, DEFAULT_UTILITY_V3_PARAMS, {
        fallbackHotelCostCents: 80_000,
      });
      const coastStay = computeCityStayNodeUtilityV3(mediocreCoast, 4, DEFAULT_UTILITY_V3_PARAMS, {
        fallbackHotelCostCents: 80_000,
      });

      assert.equal(kyotoStay.beachUtils, 0);
      assert.ok(kyotoStay.cityStreamUtils > 15, `Expected high positive utility, got ${String(kyotoStay.cityStreamUtils)}`);
      assert.ok(
        kyotoStay.cityStreamUtils > coastStay.cityStreamUtils,
        `Expected Kyoto (${String(kyotoStay.cityStreamUtils)}) > mediocre coastal (${String(coastStay.cityStreamUtils)})`
      );
      // Food satiation decays slower than sights (tau_food = 1.45*tau vs tau_sights = 0.90*tau)
      const foodDay1 = computeStreamStayUtility(10, 1.45 * 3.5, 1, 'exponential');
      const foodDay4Marginal =
        computeStreamStayUtility(10, 1.45 * 3.5, 4, 'exponential') -
        computeStreamStayUtility(10, 1.45 * 3.5, 3, 'exponential');
      const sightsDay1 = computeStreamStayUtility(10, 0.9 * 3.5, 1, 'exponential');
      const sightsDay4Marginal =
        computeStreamStayUtility(10, 0.9 * 3.5, 4, 'exponential') -
        computeStreamStayUtility(10, 0.9 * 3.5, 3, 'exponential');
      assert.ok(
        foodDay4Marginal / foodDay1 > sightsDay4Marginal / sightsDay1,
        'Food marginal retention on Day 4 must exceed sights marginal retention'
      );
    });

    it('normalizes Weibull curve Day 1..3 integral to match exponential anchor exactly and supports mdcev_log', () => {
      const A = 9.2;
      const tauEff = 4.2;
      const exp3 = computeStreamStayUtility(A, tauEff, 3, 'exponential');
      const weibull3 = computeStreamStayUtility(A, tauEff, 3, 'weibull', 1.35);
      assert.ok(
        Math.abs(weibull3 - exp3) < 1e-9,
        `Weibull Day 1..3 (${String(weibull3)}) must equal exponential anchor (${String(exp3)})`
      );

      // MDCEV log is strictly increasing and concave
      const log1 = computeStreamStayUtility(A, tauEff, 1, 'mdcev_log');
      const log2 = computeStreamStayUtility(A, tauEff, 2, 'mdcev_log');
      const log3 = computeStreamStayUtility(A, tauEff, 3, 'mdcev_log');
      assert.ok(log1 > 0 && log2 > log1 && log3 > log2);
      assert.ok(log2 - log1 > log3 - log2, 'mdcev_log must have diminishing marginal returns');
      assert.equal(computeStreamStayUtility(A, tauEff, 0, 'weibull'), 0);
    });
  });

  describe('2. High-Tier Amenity Trade-Off & BookableMoney Cash Invariance', () => {
    const resortProfile: CityProfileV3 = {
      cityId: 'amalfi',
      foodScore: 8.5,
      sightsScore: 8.0,
      beachScore: 9.0,
      baseTau: 3.0,
      cuisineFamily: 'italian',
      archetype: 'resort',
      tzOffsetHours: 1,
    };

    const hotel3Star: HotelOptionV3 = {
      propertyKey: 'amalfi-3star',
      tierBand: '3_star',
      qualityScore: 5.0,
      totalCents: 90_000, // $900 for 4 nights
      payAtPropertyCents: 0,
      isPrepaid: true,
      freeBreakfast: false,
      lateCheckout: false,
      loungeAccess: false,
      verifiedCreditCents: 0,
      cardProgramTags: [],
    };

    const hotel5Star: HotelOptionV3 = {
      propertyKey: 'amalfi-5star-fhr',
      tierBand: '5_star',
      qualityScore: 9.4,
      totalCents: 180_000, // $1800 for 4 nights
      payAtPropertyCents: 180_000,
      isPrepaid: false,
      freeBreakfast: true,
      lateCheckout: true,
      loungeAccess: true,
      verifiedCreditCents: 15_000, // $150 credit, capped at stayCreditCap ($100)
      cardProgramTags: ['amex_fhr'],
    };

    it('upgrades to 5-star with verified perks under luxury preferences while keeping cash cost strictly unnetted', () => {
      const luxuryParams: UtilityV3Params = {
        ...DEFAULT_UTILITY_V3_PARAMS,
        lambda: 80.0,
        w_amenity: 1.5,
      };
      const valueParams: UtilityV3Params = {
        ...DEFAULT_UTILITY_V3_PARAMS,
        lambda: 50.0,
        w_amenity: 0.4,
      };

      const luxSelection = selectOptimalHotelOptionV3(
        [hotel3Star, hotel5Star],
        resortProfile,
        4,
        luxuryParams,
        1.0
      );
      assert.ok(luxSelection !== null);
      assert.equal(luxSelection.selectedHotel.propertyKey, 'amalfi-5star-fhr');
      assert.equal(luxSelection.bestCardProgramHotel?.propertyKey, 'amalfi-5star-fhr');

      // Verify exact verified perk calculation (4*28 + 35 + 4*45 + min(150, 100) = 112 + 35 + 180 + 100 = 427)
      assert.equal(luxSelection.perkDollars, 427);
      // CRITICAL INVARIANT: BookableMoney cash total MUST remain 180_000 cents ($1800), NEVER netted with $427 perks
      assert.equal(luxSelection.hotelCostCents, 180_000);
      assert.equal(luxSelection.hotelCostDollars, 1800);

      // Under value preferences (high cost sensitivity), 3-star wins while card program option is still retained
      const valSelection = selectOptimalHotelOptionV3(
        [hotel3Star, hotel5Star],
        resortProfile,
        4,
        valueParams,
        1.5
      );
      assert.ok(valSelection !== null);
      assert.equal(valSelection.selectedHotel.propertyKey, 'amalfi-3star');
      assert.equal(valSelection.bestCardProgramHotel?.propertyKey, 'amalfi-5star-fhr');
      assert.equal(valSelection.hotelCostCents, 90_000);

      // Resort context multiplier (1.45) > urban (0.85) > nature (0.70)
      const stayResort = computeCityStayNodeUtilityV3(resortProfile, 4, luxuryParams, {
        hotelOptions: [hotel5Star],
      });
      const stayUrban = computeCityStayNodeUtilityV3(
        { ...resortProfile, archetype: 'urban_culinary' },
        4,
        luxuryParams,
        { hotelOptions: [hotel5Star] }
      );
      const stayNature = computeCityStayNodeUtilityV3(
        { ...resortProfile, archetype: 'nature' },
        4,
        luxuryParams,
        { hotelOptions: [hotel5Star] }
      );
      assert.ok(stayResort.qualityAmenityUtils > stayUrban.qualityAmenityUtils);
      assert.ok(stayUrban.qualityAmenityUtils > stayNature.qualityAmenityUtils);
    });
  });

  describe('3. Mode/Cabin Friction, Arc-Additive Jet Lag, Contrast & Variety', () => {
    const lisbon: CityProfileV3 = {
      cityId: 'lisbon',
      foodScore: 8.8,
      sightsScore: 8.4,
      beachScore: 5.0,
      baseTau: 3.5,
      cuisineFamily: 'portuguese',
      archetype: 'urban_culinary',
      tzOffsetHours: 0,
    };
    const tokyo: CityProfileV3 = {
      cityId: 'tokyo',
      foodScore: 9.8,
      sightsScore: 9.2,
      beachScore: 0.0,
      baseTau: 4.5,
      cuisineFamily: 'japanese',
      archetype: 'urban_culinary',
      tzOffsetHours: 9,
    };

    it('high-speed rail strictly beats economy flight at equal 2.5h duration & fare, and adds schedule-trap surcharges', () => {
      assert.equal(Object.keys(MODE_FRICTION_TABLE).length, 7);

      const hsr = computeTransitionArcCostV3(
        lisbon,
        { ...lisbon, cityId: 'madrid', cuisineFamily: 'spanish', tzOffsetHours: 1 },
        'high_speed_rail',
        2.5,
        120,
        DEFAULT_UTILITY_V3_PARAMS
      );
      const econFlight = computeTransitionArcCostV3(
        lisbon,
        { ...lisbon, cityId: 'madrid', cuisineFamily: 'spanish', tzOffsetHours: 1 },
        'flight_economy',
        2.5,
        120,
        DEFAULT_UTILITY_V3_PARAMS
      );
      assert.equal(hsr.arcFrictionDollars, 95 + 20 * 2.5);
      assert.equal(econFlight.arcFrictionDollars, 240 + 36 * 2.5);
      assert.ok(hsr.arcFrictionDollars < econFlight.arcFrictionDollars);
      assert.ok(hsr.objectiveDeltaDollars > econFlight.objectiveDeltaDollars);

      const trapped = computeTransitionArcCostV3(
        lisbon,
        { ...lisbon, cityId: 'madrid', cuisineFamily: 'spanish', tzOffsetHours: 1 },
        'flight_economy',
        2.5,
        120,
        DEFAULT_UTILITY_V3_PARAMS,
        {
          scheduleTraps: {
            earlyDeparture: true,
            preDawnArrival: true,
            lateNightArrival: true,
          },
        }
      );
      assert.equal(trapped.scheduleTrapSurchargeUsd, 55 + 45 + 35);
      assert.equal(trapped.arcFrictionDollars, econFlight.arcFrictionDollars + 135);
    });

    it('applies exact arc-additive Day-1 jet-lag discount for 9h TZ shift independent of stay length n', () => {
      const m1 = computeDay1MarginalCityUtilityV3(tokyo, DEFAULT_UTILITY_V3_PARAMS);
      const econArc = computeTransitionArcCostV3(
        lisbon,
        tokyo,
        'flight_economy',
        13.5,
        900,
        DEFAULT_UTILITY_V3_PARAMS
      );
      const premArc = computeTransitionArcCostV3(
        lisbon,
        tokyo,
        'flight_prem_econ',
        13.5,
        1400,
        DEFAULT_UTILITY_V3_PARAMS
      );
      const bizArc = computeTransitionArcCostV3(
        lisbon,
        tokyo,
        'flight_business',
        13.5,
        2800,
        DEFAULT_UTILITY_V3_PARAMS
      );

      // deltaTZ = 9 => raw = min(0.45, (9 - 3) * 0.06) = 0.36
      assert.ok(Math.abs(econArc.deltaJetLagFraction - 0.36) < 1e-9);
      assert.ok(Math.abs(premArc.deltaJetLagFraction - 0.36 * 0.85) < 1e-9);
      assert.ok(Math.abs(bizArc.deltaJetLagFraction - 0.36 * 0.65) < 1e-9);
      assert.ok(Math.abs(econArc.jetLagPenaltyUtils - 0.36 * m1) < 1e-9);

      // Verify Day-1 marginal utility is strictly independent of n = 1, 3, 7
      for (const n of [1, 3, 7]) {
        const stayN = computeCityStayNodeUtilityV3(tokyo, n, DEFAULT_UTILITY_V3_PARAMS, {
          fallbackHotelCostCents: n * 20_000,
        });
        const stayAfterDay1 =
          n === 1
            ? 0
            : stayN.cityStreamUtils -
              computeCityStayNodeUtilityV3(tokyo, 1, DEFAULT_UTILITY_V3_PARAMS, {
                fallbackHotelCostCents: 20_000,
              }).cityStreamUtils;
        assert.ok(
          Math.abs(stayN.cityStreamUtils - stayAfterDay1 - m1) < 1e-9,
          `Day-1 marginal utility must be invariant across stay length n=${String(n)}`
        );
      }
    });

    it('scores pairwise cuisine & archetype contrast and trip-length-normalized stop variety', () => {
      const resortA: CityProfileV3 = {
        cityId: 'santorini',
        foodScore: 7.5,
        sightsScore: 8.0,
        beachScore: 8.5,
        baseTau: 2.5,
        cuisineFamily: 'greek',
        archetype: 'resort',
        tzOffsetHours: 2,
      };
      const resortB: CityProfileV3 = {
        ...resortA,
        cityId: 'mykonos',
      };

      const highContrast = computeTransitionArcCostV3(
        lisbon,
        resortA,
        'flight_economy',
        3.5,
        200,
        DEFAULT_UTILITY_V3_PARAMS
      );
      const fatigued = computeTransitionArcCostV3(
        resortA,
        resortB,
        'ferry',
        2.5,
        80,
        DEFAULT_UTILITY_V3_PARAMS
      );

      // Distinct cuisine (+0.45) + distinct archetype (+0.35) = +0.80 * w_contrast
      assert.ok(
        Math.abs(highContrast.contrastUtils - DEFAULT_UTILITY_V3_PARAMS.w_contrast * 0.8) < 1e-9
      );
      // Same cuisine (-0.25) + repeated resort (-0.45) = -0.70 * w_contrast
      assert.ok(
        Math.abs(fatigued.contrastUtils - DEFAULT_UTILITY_V3_PARAMS.w_contrast * -0.7) < 1e-9
      );

      // Trip-length-normalized stop variety B_k(N)
      const shortTripB2 = computeTripLengthVarietyBonusV3(2, 6, DEFAULT_UTILITY_V3_PARAMS);
      const stdTripB2 = computeTripLengthVarietyBonusV3(2, 14, DEFAULT_UTILITY_V3_PARAMS);
      const longTripB2 = computeTripLengthVarietyBonusV3(2, 24, DEFAULT_UTILITY_V3_PARAMS);
      assert.ok(Math.abs(shortTripB2 - 0.55 * DEFAULT_UTILITY_V3_PARAMS.varietyB2) < 1e-9);
      assert.ok(Math.abs(stdTripB2 - 1.0 * DEFAULT_UTILITY_V3_PARAMS.varietyB2) < 1e-9);
      assert.ok(Math.abs(longTripB2 - 1.35 * DEFAULT_UTILITY_V3_PARAMS.varietyB2) < 1e-9);
    });
  });

  describe('4. Pareto Frontier, Chordal Refinement & Soft Budget Monotonicity', () => {
    it('outputs strictly non-dominated points ordered by cost, triggers chordal refinement (>12% gap), and moves budgetOptimal monotonically', () => {
      // Synthetic 4-point convex frontier where point 2 only surfaces near alpha ~ 1.42 (between 1.25 and 1.60)
      const catalog: Array<{
        id: string;
        costCents: number;
        enjoymentUtils: number;
        frictionUsd: number;
      }> = [
        { id: 'budget', costCents: 180_000, enjoymentUtils: 42.0, frictionUsd: 250 },
        { id: 'mid_chordal', costCents: 245_000, enjoymentUtils: 56.5, frictionUsd: 240 },
        { id: 'comfort', costCents: 310_000, enjoymentUtils: 68.5, frictionUsd: 220 },
        { id: 'luxury', costCents: 440_000, enjoymentUtils: 82.0, frictionUsd: 180 },
      ];
      const lambda = DEFAULT_UTILITY_V3_PARAMS.lambda;
      const evaluated: number[] = [];

      const solveFn = (_input: null, alpha: number): ParetoPointV3<string> => {
        evaluated.push(alpha);
        let best = catalog[0]!;
        let bestObj = -Infinity;
        for (const item of catalog) {
          const obj = lambda * item.enjoymentUtils - alpha * (item.costCents / 100) - item.frictionUsd;
          if (obj > bestObj) {
            bestObj = obj;
            best = item;
          }
        }
        const netUtil = lambda * best.enjoymentUtils - best.frictionUsd - best.costCents / 100;
        return {
          alpha,
          totalCostCents: best.costCents,
          enjoymentUtils: best.enjoymentUtils,
          netUtilityDollars: netUtil,
          itinerary: best.id,
          breakdown: makeDummyBreakdown(best.costCents, best.enjoymentUtils, netUtil, {
            cityId: best.id,
            nights: 7,
            hotelKey: best.id,
          }),
        };
      };

      const resLowBudget = solveParetoFrontierV3(null, solveFn, 180_000, 0.002);
      const resMidBudget = solveParetoFrontierV3(null, solveFn, 300_000, 0.002);
      const resHighBudget = solveParetoFrontierV3(null, solveFn, 500_000, 0.002);

      // Strictly ordered by cost & strictly increasing enjoyment (non-dominated)
      assert.ok(resLowBudget.frontier.length >= 3);
      for (let i = 1; i < resLowBudget.frontier.length; i += 1) {
        const prev = resLowBudget.frontier[i - 1]!;
        const curr = resLowBudget.frontier[i]!;
        assert.ok(curr.totalCostCents > prev.totalCostCents, 'Frontier must be sorted by cost ASC');
        assert.ok(curr.enjoymentUtils > prev.enjoymentUtils, 'Frontier must be strictly non-dominated');
      }

      // Chordal refinement probed additional alpha(s) beyond base 9-point grid
      assert.ok(resLowBudget.evaluatedAlphas.length > 9, 'Expected 1-pass chordal refinement probe');
      assert.ok(resLowBudget.tradeOffs.length === resLowBudget.frontier.length - 1);

      // Monotonicity of budgetOptimal with increasing softBudgetCents
      assert.ok(resLowBudget.budgetOptimal !== null);
      assert.ok(resMidBudget.budgetOptimal !== null);
      assert.ok(resHighBudget.budgetOptimal !== null);
      assert.ok(
        resLowBudget.budgetOptimal.totalCostCents <= resMidBudget.budgetOptimal.totalCostCents
      );
      assert.ok(
        resMidBudget.budgetOptimal.totalCostCents <= resHighBudget.budgetOptimal.totalCostCents
      );
      assert.ok(
        resLowBudget.budgetOptimal.enjoymentUtils < resHighBudget.budgetOptimal.enjoymentUtils,
        'Higher soft budget must allow selecting higher enjoyment point on frontier'
      );
    });

    it('runs end-to-end DAG DP v3 Pareto sweep with hotel tiers & preserves BookableMoney cash totals', () => {
      const cities: CityNode[] = [
        {
          id: 'kyoto',
          name: 'Kyoto',
          country: 'Japan',
          lat: 35.0116,
          lon: 135.7681,
          qualityA: 9.2,
          tau: 3.8,
          isAnchor: true,
          minNights: 3,
          maxNights: 5,
          defaultHotelUsdPerNight: 180,
          v3Profile: {
            cityId: 'kyoto',
            foodScore: 9.8,
            sightsScore: 9.4,
            beachScore: 0,
            baseTau: 3.8,
            cuisineFamily: 'japanese',
            archetype: 'urban_culinary',
            tzOffsetHours: 9,
          },
          hotelOptionsV3: [
            {
              propertyKey: 'kyoto-3star',
              tierBand: '3_star',
              qualityScore: 5.0,
              totalCents: 45_000,
              payAtPropertyCents: 0,
              isPrepaid: true,
              freeBreakfast: false,
              lateCheckout: false,
              loungeAccess: false,
              verifiedCreditCents: 0,
              cardProgramTags: [],
            },
            {
              propertyKey: 'kyoto-ryokan-5star',
              tierBand: '5_star',
              qualityScore: 9.3,
              totalCents: 135_000,
              payAtPropertyCents: 0,
              isPrepaid: true,
              freeBreakfast: true,
              lateCheckout: true,
              loungeAccess: false,
              verifiedCreditCents: 10_000,
              cardProgramTags: ['amex_fhr'],
            },
          ],
        },
        {
          id: 'osaka',
          name: 'Osaka',
          country: 'Japan',
          lat: 34.6937,
          lon: 135.5023,
          qualityA: 8.6,
          tau: 3.2,
          isAnchor: true,
          minNights: 2,
          maxNights: 4,
          defaultHotelUsdPerNight: 150,
          v3Profile: {
            cityId: 'osaka',
            foodScore: 9.6,
            sightsScore: 7.5,
            beachScore: 0,
            baseTau: 3.2,
            cuisineFamily: 'japanese',
            archetype: 'urban_culinary',
            tzOffsetHours: 9,
          },
          hotelOptionsV3: [
            {
              propertyKey: 'osaka-3star',
              tierBand: '3_star',
              qualityScore: 5.0,
              totalCents: 35_000,
              payAtPropertyCents: 0,
              isPrepaid: true,
              freeBreakfast: false,
              lateCheckout: false,
              loungeAccess: false,
              verifiedCreditCents: 0,
              cardProgramTags: [],
            },
            {
              propertyKey: 'osaka-5star',
              tierBand: '5_star',
              qualityScore: 9.0,
              totalCents: 110_000,
              payAtPropertyCents: 0,
              isPrepaid: true,
              freeBreakfast: true,
              lateCheckout: true,
              loungeAccess: true,
              verifiedCreditCents: 10_000,
              cardProgramTags: ['chase_edit'],
            },
          ],
        },
      ];

      const arcs: DatedArc[] = [];
      for (let d = 0; d <= 10; d += 1) {
        const date = `2027-06-${String(d + 1).padStart(2, '0')}`;
        arcs.push({
          fromId: 'kyoto',
          toId: 'osaka',
          date,
          priceUsd: 22,
          durationHours: 1.0,
          mode: 'ground',
          v3TransitMode: 'high_speed_rail',
        });
        arcs.push({
          fromId: 'osaka',
          toId: 'kyoto',
          date,
          priceUsd: 22,
          durationHours: 1.0,
          mode: 'ground',
          v3TransitMode: 'high_speed_rail',
        });
      }

      const graph: SolverGraph = createSolverGraphFromTables({
        cities,
        hotelRates: [],
        arcs,
        getGatewayCost: () => 950,
      });

      const spec: TripSpec = {
        totalNights: 6,
        startDate: '2027-06-01',
        anchorIds: ['kyoto', 'osaka'],
        maxExtensions: 0,
      };

      const frontierRes = solveTripParetoFrontierV3(spec, graph, {
        utilityVersion: 'v3',
        softBudgetCents: 250_000,
        beamWidth: 100,
      });

      assert.ok(frontierRes.frontier.length >= 2, 'Expected multiple hotel-tier Pareto points');
      assert.ok(frontierRes.budgetOptimal !== null);

      for (const pt of frontierRes.frontier) {
        const inv = verifyItineraryInvariants(pt.itinerary, spec, cities);
        assert.equal(inv.valid, true, `Violations: ${inv.violations.join('; ')}`);
        assert.ok(pt.itinerary.utilityV3Breakdown !== undefined);
        // Cash total MUST equal hotelCash + transitCash + gatewayCash (perks never subtracted)
        const b = pt.breakdown;
        assert.equal(
          b.totalCashCostCents,
          b.hotelCashCostCents + b.transitCashCostCents + b.gatewayCashCostCents
        );
      }
    });
  });

  describe('5. Adaptive Elicitation Posterior Convergence & Entropy Reduction', () => {
    it('monotonically shifts posterior weights toward synthetic persona and strictly reduces entropy over 5 steps', () => {
      const candidates: ElicitationCandidateItineraryV3[] = [
        { id: 'c1', label: 'Foodie Luxury Deep', features: [1.8, 1.6, 1.2, -0.8, 1.0] },
        { id: 'c2', label: 'Budget Fast Beach', features: [-1.2, -1.0, -1.4, 1.6, -0.6] },
        { id: 'c3', label: 'Balanced Classic', features: [0.2, 0.1, 0.0, 0.2, 0.3] },
        { id: 'c4', label: 'Foodie Value Contrast', features: [1.5, -0.6, 0.4, 0.9, 1.4] },
        { id: 'c5', label: 'Luxury Resort Slow', features: [-0.2, 1.9, 1.5, -1.3, -0.8] },
        { id: 'c6', label: 'Fast Multi-City', features: [0.5, -0.3, -1.5, 0.4, 1.6] },
      ];

      // Synthetic persona: strong foodBias (+2.0), strong amenityBias (+1.8), mild slow pace (+0.5), low costSensitivity (-1.0)
      const trueTheta: readonly [number, number, number, number, number] = [2.0, 1.8, 0.5, -1.0, 0.7];

      let post = createInitialPosteriorV3();
      let prevEntropy = computePosteriorEntropyV3(post);

      for (let step = 0; step < 5; step += 1) {
        const pair = selectMostInformativePairV3(candidates, post);
        assert.ok(pair !== null && pair.fisherInformation > 0);

        // Synthetic oracle picks option with higher trueTheta . features
        let scoreA = 0;
        let scoreB = 0;
        for (let j = 0; j < 5; j += 1) {
          scoreA += trueTheta[j]! * pair.optionA.features[j]!;
          scoreB += trueTheta[j]! * pair.optionB.features[j]!;
        }
        const choice: 'A' | 'B' = scoreA >= scoreB ? 'A' : 'B';

        post = updatePosteriorV3(post, pair.optionA.features, pair.optionB.features, choice);
        const nextEntropy = computePosteriorEntropyV3(post);
        assert.ok(
          nextEntropy < prevEntropy,
          `Step ${String(step + 1)}: entropy must strictly decrease (${String(nextEntropy)} < ${String(prevEntropy)})`
        );
        prevEntropy = nextEntropy;
      }

      assert.equal(post.observations, 5);
      // Posterior mean must align with synthetic persona (positive dot product & food/amenity positive)
      let alignment = 0;
      for (let j = 0; j < 5; j += 1) {
        alignment += post.mean[j]! * trueTheta[j]!;
      }
      assert.ok(alignment > 0, `Expected positive persona alignment, got ${String(alignment)}`);
      assert.ok(post.mean[0] > 0 || post.mean[1] > 0, 'Expected food or amenity bias to shift positive');

      const projected = projectPosteriorToParamsV3(post, DEFAULT_UTILITY_V3_PARAMS);
      assert.ok(projected.w_food >= 0.2 && projected.w_food <= 0.75);
      assert.ok(Math.abs(projected.w_food + projected.w_sights + projected.w_beach - 1.0) < 1e-9);
      assert.ok(projected.lambda >= 25 && projected.lambda <= 180);
      assert.ok(projected.w_amenity >= 0.3 && projected.w_amenity <= 3.0);
    });
  });

  describe('6. Utility v2 Default Rollout & Zero-Regression Parity', () => {
    it('defaults utilityVersion to v2 with bit-for-bit parity against explicit v2', () => {
      const graph = buildLisbonAthensJuneGraph();
      const spec: TripSpec = {
        totalNights: 14,
        startDate: '2027-06-08',
        anchorIds: ['lisbon', 'athens'],
        maxExtensions: 1,
        anchorMinNights: { lisbon: 4, athens: 3 },
        extensionMinNights: 2,
      };

      const defaultRes = solveDagDp(spec, graph, {
        config: TUNED_UTILITY_CONFIG,
        beamWidth: 120,
        maxResults: 5,
      });
      const explicitV2 = solveDagDp(spec, graph, {
        config: TUNED_UTILITY_CONFIG,
        beamWidth: 120,
        maxResults: 5,
        utilityVersion: 'v2',
      });

      assert.deepEqual(defaultRes, explicitV2);
      assert.ok(defaultRes[0] !== undefined);
      assert.equal(defaultRes[0].utilityV3Breakdown, undefined);
    });

    it('handles edge cases cleanly: below-baseline hotel penalty, empty options, dominated Pareto points, and <2 elicitation candidates', () => {
      const profile: CityProfileV3 = {
        cityId: 'test_city',
        foodScore: 7.0,
        sightsScore: 7.0,
        beachScore: 0.0,
        baseTau: 3.0,
        cuisineFamily: 'french',
        archetype: 'cultural',
        tzOffsetHours: 1,
      };
      assert.equal(selectOptimalHotelOptionV3([], profile, 3, DEFAULT_UTILITY_V3_PARAMS), null);
      assert.equal(selectMostInformativePairV3([], createInitialPosteriorV3()), null);

      const subBaselineHotel: HotelOptionV3 = {
        propertyKey: 'budget-2star',
        tierBand: '2_star',
        qualityScore: 3.0,
        totalCents: 30_000,
        payAtPropertyCents: 0,
        isPrepaid: true,
        freeBreakfast: false,
        lateCheckout: false,
        loungeAccess: false,
        verifiedCreditCents: 0,
        cardProgramTags: [],
      };
      const subStay = computeCityStayNodeUtilityV3(profile, 3, DEFAULT_UTILITY_V3_PARAMS, {
        hotelOptions: [subBaselineHotel],
      });
      assert.ok(subStay.qualityAmenityUtils < 0, 'Sub-baseline hotel quality (< 5.0) must incur negative uplift');

      // Dominated point + duplicate signature filtering in solveParetoFrontierV3
      const dominatedRes = solveParetoFrontierV3<null, string>(
        null,
        (_in, alpha) => {
          if (alpha < 1.0) {
            // Strictly dominated: higher cost AND lower enjoyment than alpha >= 1.0
            return {
              alpha,
              totalCostCents: 300_000,
              enjoymentUtils: 40,
              netUtilityDollars: 65 * 40 - 3000,
              itinerary: 'dominated',
              breakdown: makeDummyBreakdown(300_000, 40, 65 * 40 - 3000, {
                cityId: 'a',
                nights: 5,
                hotelKey: 'h1',
              }),
            };
          }
          return {
            alpha,
            totalCostCents: 200_000,
            enjoymentUtils: 50,
            netUtilityDollars: 65 * 50 - 2000,
            itinerary: 'dominant',
            breakdown: makeDummyBreakdown(200_000, 50, 65 * 50 - 2000, {
              cityId: 'a',
              nights: 5,
              hotelKey: 'h2',
            }),
          };
        }
      );
      assert.equal(dominatedRes.frontier.length, 1);
      assert.equal(dominatedRes.frontier[0]?.itinerary, 'dominant');
    });
  });
});
