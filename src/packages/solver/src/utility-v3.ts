/**
 * Utility v3 Structural Multi-Stream Utility Engine.
 * Pure TypeScript — zero Node/DOM/framework dependencies.
 *
 * Strictly DAG-additive decomposition:
 * - Node-additive multi-stream stay utility (Food, Sights, Beach/Nature)
 * - Context-dependent hotel/amenity utility + verified perks (never netted into BookableMoney cash)
 * - Mode/cabin travel friction + schedule-trap surcharges
 * - Arc-additive Day-1 jet-lag discount (independent of stay length n >= 1)
 * - State-free pairwise cuisine & archetype contrast
 * - Trip-length-normalized diminishing stop variety B_k(N)
 */

export type UtilityVersion = 'v2' | 'v3';

export type SatiationCurve = 'exponential' | 'mdcev_log' | 'weibull';

export type TransitMode =
  | 'high_speed_rail'
  | 'regional_rail'
  | 'ferry'
  | 'drive'
  | 'flight_economy'
  | 'flight_prem_econ'
  | 'flight_business';

export type CityArchetype = 'urban_culinary' | 'cultural' | 'resort' | 'nature';

export interface ScheduleTrapFlags {
  readonly earlyDeparture?: boolean;
  readonly preDawnArrival?: boolean;
  readonly lateNightArrival?: boolean;
}

export interface CityProfileV3 {
  readonly cityId: string;
  readonly foodScore: number;
  readonly sightsScore: number;
  readonly beachScore: number;
  readonly baseTau: number;
  readonly cuisineFamily: string;
  readonly archetype: CityArchetype;
  readonly tzOffsetHours: number;
}

export interface HotelOptionV3 {
  readonly propertyKey: string;
  readonly tierBand: string;
  readonly qualityScore: number;
  /** Bookable cash stay cost in integer cents. NEVER netted with perks or contingent credits. */
  readonly totalCents: number;
  readonly payAtPropertyCents: number;
  readonly isPrepaid: boolean;
  readonly freeBreakfast: boolean;
  readonly lateCheckout: boolean;
  readonly loungeAccess: boolean;
  readonly verifiedCreditCents: number;
  readonly cardProgramTags: readonly string[];
  /** Optional stay-length basis if this option is scaled across variable stay nights in DP */
  readonly nights?: number;
}

export interface UtilityV3Params {
  readonly lambda: number;
  readonly w_food: number;
  readonly w_sights: number;
  readonly w_beach: number;
  readonly w_amenity: number;
  readonly w_contrast: number;
  readonly tauScale: number;
  readonly satiationCurve: SatiationCurve;
  readonly weibullShape: number;
  readonly breakfastValPerNight: number;
  readonly lateCheckoutVal: number;
  readonly loungeValPerNight: number;
  readonly stayCreditCap: number;
  readonly kappa: number;
  readonly varietyB2: number;
  readonly varietyDecay: number;
  readonly anchorDepthWeight: number;
  readonly routePriorWeight: number;
}

export const DEFAULT_UTILITY_V3_PARAMS: Readonly<UtilityV3Params> = Object.freeze({
  lambda: 65.0,
  w_food: 0.45,
  w_sights: 0.35,
  w_beach: 0.20,
  w_amenity: 1.10,
  w_contrast: 0.80,
  tauScale: 1.0,
  satiationCurve: 'exponential',
  weibullShape: 1.35,
  breakfastValPerNight: 28.0,
  lateCheckoutVal: 35.0,
  loungeValPerNight: 45.0,
  stayCreditCap: 100.0,
  kappa: 0.00008,
  varietyB2: 1.14,
  varietyDecay: 0.48,
  anchorDepthWeight: 0.0,
  routePriorWeight: 0.0,
});

export interface ModeFrictionSpec {
  readonly boardingOverheadUsd: number;
  readonly hourlyFrictionUsd: number;
  readonly cabinJetLagFactor: number;
}

export const MODE_FRICTION_TABLE: Readonly<Record<TransitMode, ModeFrictionSpec>> = Object.freeze({
  high_speed_rail: Object.freeze({
    boardingOverheadUsd: 95,
    hourlyFrictionUsd: 20,
    cabinJetLagFactor: 1.0,
  }),
  regional_rail: Object.freeze({
    boardingOverheadUsd: 130,
    hourlyFrictionUsd: 26,
    cabinJetLagFactor: 1.0,
  }),
  ferry: Object.freeze({
    boardingOverheadUsd: 130,
    hourlyFrictionUsd: 26,
    cabinJetLagFactor: 1.0,
  }),
  drive: Object.freeze({
    boardingOverheadUsd: 115,
    hourlyFrictionUsd: 28,
    cabinJetLagFactor: 1.0,
  }),
  flight_economy: Object.freeze({
    boardingOverheadUsd: 240,
    hourlyFrictionUsd: 36,
    cabinJetLagFactor: 1.0,
  }),
  flight_prem_econ: Object.freeze({
    boardingOverheadUsd: 195,
    hourlyFrictionUsd: 27,
    cabinJetLagFactor: 0.85,
  }),
  flight_business: Object.freeze({
    boardingOverheadUsd: 140,
    hourlyFrictionUsd: 18,
    cabinJetLagFactor: 0.65,
  }),
});

export const SCHEDULE_TRAP_SURCHARGES_USD = Object.freeze({
  earlyDeparture: 55,
  preDawnArrival: 45,
  lateNightArrival: 35,
});

export const BASELINE_HOTEL_QUALITY_V3 = 5.0;

export const STREAM_TAU_MULTIPLIERS = Object.freeze({
  food: 1.45,
  sights: 0.90,
  beach: 1.15,
});

export const ARCHETYPE_AMENITY_MULTIPLIERS: Readonly<Record<CityArchetype, number>> = Object.freeze(
  {
    resort: 1.45,
    urban_culinary: 0.85,
    cultural: 0.85,
    nature: 0.70,
  }
);

export interface HotelOptionSelectionV3 {
  readonly selectedHotel: HotelOptionV3;
  readonly bestCardProgramHotel: HotelOptionV3 | null;
  readonly qualityAmenityUtils: number;
  readonly perkUtils: number;
  readonly perkDollars: number;
  readonly totalHotelUtils: number;
  readonly hotelCostCents: number;
  readonly hotelCostDollars: number;
  readonly objectiveContributionDollars: number;
}

export interface StayNodeUtilityV3Options {
  readonly hotelOptions?: readonly HotelOptionV3[];
  readonly fallbackHotelCostCents?: number;
  readonly alpha?: number;
  readonly isAnchor?: boolean;
}

export interface StayNodeUtilityV3Result {
  readonly cityId: string;
  readonly nights: number;
  readonly foodUtils: number;
  readonly sightsUtils: number;
  readonly beachUtils: number;
  readonly cityStreamUtils: number;
  readonly qualityAmenityUtils: number;
  readonly perkUtils: number;
  readonly perkDollars: number;
  readonly hotelAmenityUtils: number;
  readonly anchorDepthUtils: number;
  readonly totalStayUtils: number;
  /** Strictly BookableMoney cash hotel cost in cents (never netted with perks/credits). */
  readonly hotelCostCents: number;
  readonly hotelCostDollars: number;
  readonly selectedHotel: HotelOptionV3 | null;
  readonly bestCardProgramHotel: HotelOptionV3 | null;
  readonly objectiveContributionDollars: number;
}

export interface TransitionArcCostV3Options {
  readonly scheduleTraps?: ScheduleTrapFlags;
  readonly alpha?: number;
  readonly nextStopIndex?: number;
  readonly totalTripNights?: number;
}

export interface TransitionArcCostV3Result {
  readonly fromCityId: string;
  readonly toCityId: string;
  readonly transitMode: TransitMode;
  readonly doorToDoorHours: number;
  readonly transitCostCents: number;
  readonly transitCostDollars: number;
  readonly boardingOverheadUsd: number;
  readonly hourlyFrictionUsd: number;
  readonly scheduleTrapSurchargeUsd: number;
  readonly arcFrictionDollars: number;
  readonly deltaTzHours: number;
  readonly deltaJetLagFraction: number;
  readonly day1MarginalUtils: number;
  readonly jetLagPenaltyUtils: number;
  readonly jetLagPenaltyDollars: number;
  readonly contrastUtils: number;
  readonly varietyUtils: number;
  readonly netArcUtils: number;
  readonly objectiveDeltaDollars: number;
}

export interface UtilityV3StopBreakdown {
  readonly cityId: string;
  readonly nights: number;
  readonly foodUtils: number;
  readonly sightsUtils: number;
  readonly beachUtils: number;
  readonly cityStreamUtils: number;
  readonly qualityAmenityUtils: number;
  readonly perkUtils: number;
  readonly perkDollars: number;
  readonly hotelCostCents: number;
  readonly selectedHotelKey: string | null;
  readonly bestCardProgramHotelKey: string | null;
}

export interface UtilityV3ArcBreakdown {
  readonly fromCityId: string;
  readonly toCityId: string;
  readonly transitMode: TransitMode;
  readonly doorToDoorHours: number;
  readonly transitCostCents: number;
  readonly arcFrictionDollars: number;
  readonly jetLagPenaltyUtils: number;
  readonly jetLagPenaltyDollars: number;
  readonly contrastUtils: number;
  readonly varietyUtils: number;
}

export interface UtilityV3Breakdown {
  readonly utilityVersion: 'v3';
  readonly costMultiplierAlpha: number;
  readonly foodUtils: number;
  readonly sightsUtils: number;
  readonly beachUtils: number;
  readonly cityStreamUtils: number;
  readonly qualityAmenityUtils: number;
  readonly perkUtils: number;
  readonly perkDollars: number;
  readonly contrastUtils: number;
  readonly varietyUtils: number;
  readonly jetLagPenaltyUtils: number;
  readonly anchorDepthUtils: number;
  readonly enjoymentUtils: number;
  readonly grossEnjoymentDollars: number;
  readonly totalFrictionDollars: number;
  readonly jetLagPenaltyDollars: number;
  readonly totalCashCostCents: number;
  readonly totalCashCostDollars: number;
  readonly hotelCashCostCents: number;
  readonly transitCashCostCents: number;
  readonly gatewayCashCostCents: number;
  /** Unscaled net utility: lambda * E(x) - FrictionDollars(x) - C(x) */
  readonly netUtilityDollars: number;
  /** DP objective at active alpha: lambda * E(x) - alpha * C(x) - FrictionDollars(x) */
  readonly alphaObjectiveDollars: number;
  readonly softBudgetCents?: number;
  readonly softBudgetPenaltyDollars: number;
  /** Exact curved soft-budget score: netUtilityDollars - kappa * max(0, C - C_soft)^2 */
  readonly curvedUtilityDollars: number;
  readonly stops: readonly UtilityV3StopBreakdown[];
  readonly arcs: readonly UtilityV3ArcBreakdown[];
}

export function resolveUtilityV3Params(
  overrides?: Partial<UtilityV3Params>
): UtilityV3Params {
  if (overrides === undefined) {
    return DEFAULT_UTILITY_V3_PARAMS;
  }
  return {
    ...DEFAULT_UTILITY_V3_PARAMS,
    ...overrides,
  };
}

/**
 * Single-stream satiation utility over `nights` nights.
 * Supports:
 * - 'exponential': A * tauEff * (1 - exp(-n / tauEff))
 * - 'mdcev_log':   A * tauEff * ln((n / tauEff) + 1)
 * - 'weibull':     S-shaped Day-2 peak, normalized so Day 1..3 sum matches exponential anchor exactly
 */
export function computeStreamStayUtility(
  A: number,
  tauEff: number,
  nights: number,
  curve: SatiationCurve = 'exponential',
  shape = 1.35
): number {
  if (nights <= 0 || tauEff <= 0 || A <= 0 || !Number.isFinite(A) || !Number.isFinite(tauEff)) {
    return 0;
  }
  if (curve === 'mdcev_log') {
    return A * tauEff * Math.log(nights / tauEff + 1);
  }
  if (curve === 'weibull') {
    let rawSum = 0;
    for (let k = 1; k <= nights; k += 1) {
      const x = k / tauEff;
      rawSum += Math.pow(x, shape - 1) * Math.exp(-Math.pow(x, shape));
    }
    let anchorWeibull3 = 0;
    for (let k = 1; k <= 3; k += 1) {
      const x = k / tauEff;
      anchorWeibull3 += Math.pow(x, shape - 1) * Math.exp(-Math.pow(x, shape));
    }
    if (anchorWeibull3 <= 0) {
      return 0;
    }
    const anchorExp3 = tauEff * (1 - Math.exp(-3 / tauEff));
    const normFactor = anchorExp3 / anchorWeibull3;
    return A * normFactor * rawSum;
  }
  return A * tauEff * (1 - Math.exp(-nights / tauEff));
}

/**
 * Exact Day-1 marginal city stream utility m_v(1), strictly independent of stay length n >= 1.
 * Used for mathematically exact arc-additive jet-lag discounting.
 */
export function computeDay1MarginalCityUtilityV3(
  profile: CityProfileV3,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS
): number {
  const tauFood = STREAM_TAU_MULTIPLIERS.food * params.tauScale * profile.baseTau;
  const tauSights = STREAM_TAU_MULTIPLIERS.sights * params.tauScale * profile.baseTau;
  const tauBeach = STREAM_TAU_MULTIPLIERS.beach * params.tauScale * profile.baseTau;

  const food1 = computeStreamStayUtility(
    profile.foodScore,
    tauFood,
    1,
    params.satiationCurve,
    params.weibullShape
  );
  const sights1 = computeStreamStayUtility(
    profile.sightsScore,
    tauSights,
    1,
    params.satiationCurve,
    params.weibullShape
  );
  const beach1 = computeStreamStayUtility(
    profile.beachScore,
    tauBeach,
    1,
    params.satiationCurve,
    params.weibullShape
  );

  return params.w_food * food1 + params.w_sights * sights1 + params.w_beach * beach1;
}

/**
 * Concave hotel quality uplift anchored at neutral 3-star baseline_q = 5.0:
 *   uplift(q) = max(0, q - 5.0)^0.85 - 1.2 * max(0, 5.0 - q)
 */
export function computeHotelQualityUpliftV3(qualityScore: number): number {
  const clampedQ = Math.min(10, Math.max(0, qualityScore));
  const above = Math.max(0, clampedQ - BASELINE_HOTEL_QUALITY_V3);
  const below = Math.max(0, BASELINE_HOTEL_QUALITY_V3 - clampedQ);
  return Math.pow(above, 0.85) - 1.2 * below;
}

/**
 * Verified non-contingent hotel perk dollar value.
 * Kept strictly separate from BookableMoney cash room totals.
 */
export function computeVerifiedPerkDollarsV3(
  option: HotelOptionV3,
  nights: number,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS
): number {
  if (nights <= 0) {
    return 0;
  }
  const breakfast = option.freeBreakfast ? params.breakfastValPerNight * nights : 0;
  const lateCheckout = option.lateCheckout ? params.lateCheckoutVal : 0;
  const lounge = option.loungeAccess ? params.loungeValPerNight * nights : 0;
  const verifiedCreditDollars = Math.max(0, option.verifiedCreditCents) / 100;
  const cappedCredit = Math.min(verifiedCreditDollars, params.stayCreditCap);
  return breakfast + lateCheckout + lounge + cappedCredit;
}

/**
 * Evaluates candidate hotel options for a stay node and selects:
 *   h* = argmax_h [ lambda * U_hotel(i, h, n) - alpha * hotelCostDollars(h) ]
 * Also retains the best card-program option for payment-routing comparison.
 */
export function selectOptimalHotelOptionV3(
  options: readonly HotelOptionV3[],
  profile: CityProfileV3,
  nights: number,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS,
  alpha = 1.0
): HotelOptionSelectionV3 | null {
  if (options.length === 0) {
    return null;
  }

  const gammaCtx = ARCHETYPE_AMENITY_MULTIPLIERS[profile.archetype];
  const nightScale = nights > 0 ? Math.pow(nights, 0.92) : 0;

  let bestOverall: HotelOptionSelectionV3 | null = null;
  let bestCardHotel: HotelOptionV3 | null = null;
  let bestCardObj = -Infinity;

  for (const option of options) {
    const uplift = computeHotelQualityUpliftV3(option.qualityScore);
    const qualityAmenityUtils = params.w_amenity * gammaCtx * uplift * nightScale;
    const perkDollars = computeVerifiedPerkDollarsV3(option, nights, params);
    const perkUtils = params.lambda > 0 ? perkDollars / params.lambda : 0;
    const totalHotelUtils = qualityAmenityUtils + perkUtils;
    const hotelCostCents = Math.max(0, Math.round(option.totalCents));
    const hotelCostDollars = hotelCostCents / 100;
    const objectiveContributionDollars =
      params.lambda * totalHotelUtils - alpha * hotelCostDollars;

    if (
      option.cardProgramTags.length > 0 &&
      objectiveContributionDollars > bestCardObj
    ) {
      bestCardObj = objectiveContributionDollars;
      bestCardHotel = option;
    }

    if (
      bestOverall === null ||
      objectiveContributionDollars > bestOverall.objectiveContributionDollars
    ) {
      bestOverall = {
        selectedHotel: option,
        bestCardProgramHotel: null,
        qualityAmenityUtils,
        perkUtils,
        perkDollars,
        totalHotelUtils,
        hotelCostCents,
        hotelCostDollars,
        objectiveContributionDollars,
      };
    }
  }

  if (bestOverall === null) {
    return null;
  }

  return {
    ...bestOverall,
    bestCardProgramHotel: bestCardHotel,
  };
}

/**
 * Evaluates a node-additive city stay under Utility v3.
 * Cash hotel cost (hotelCostCents / hotelCostDollars) is NEVER netted with perks or credits.
 */
export function computeCityStayNodeUtilityV3(
  profile: CityProfileV3,
  nights: number,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS,
  options: StayNodeUtilityV3Options = {}
): StayNodeUtilityV3Result {
  const alpha = options.alpha ?? 1.0;

  const tauFood = STREAM_TAU_MULTIPLIERS.food * params.tauScale * profile.baseTau;
  const tauSights = STREAM_TAU_MULTIPLIERS.sights * params.tauScale * profile.baseTau;
  const tauBeach = STREAM_TAU_MULTIPLIERS.beach * params.tauScale * profile.baseTau;

  const foodUtils =
    params.w_food *
    computeStreamStayUtility(
      profile.foodScore,
      tauFood,
      nights,
      params.satiationCurve,
      params.weibullShape
    );
  const sightsUtils =
    params.w_sights *
    computeStreamStayUtility(
      profile.sightsScore,
      tauSights,
      nights,
      params.satiationCurve,
      params.weibullShape
    );
  const beachUtils =
    params.w_beach *
    computeStreamStayUtility(
      profile.beachScore,
      tauBeach,
      nights,
      params.satiationCurve,
      params.weibullShape
    );
  const cityStreamUtils = foodUtils + sightsUtils + beachUtils;

  const hotelSelection =
    options.hotelOptions !== undefined && options.hotelOptions.length > 0
      ? selectOptimalHotelOptionV3(options.hotelOptions, profile, nights, params, alpha)
      : null;

  const qualityAmenityUtils = hotelSelection?.qualityAmenityUtils ?? 0;
  const perkUtils = hotelSelection?.perkUtils ?? 0;
  const perkDollars = hotelSelection?.perkDollars ?? 0;
  const hotelAmenityUtils = hotelSelection?.totalHotelUtils ?? 0;

  const hotelCostCents =
    hotelSelection !== null
      ? hotelSelection.hotelCostCents
      : Math.max(0, Math.round(options.fallbackHotelCostCents ?? 0));
  const hotelCostDollars = hotelCostCents / 100;

  const anchorDepthUtils =
    params.anchorDepthWeight > 0 && options.isAnchor === true && nights > 3
      ? params.anchorDepthWeight * Math.log2(nights / 3)
      : 0;

  const totalStayUtils = cityStreamUtils + hotelAmenityUtils + anchorDepthUtils;
  const objectiveContributionDollars =
    params.lambda * totalStayUtils - alpha * hotelCostDollars;

  return {
    cityId: profile.cityId,
    nights,
    foodUtils,
    sightsUtils,
    beachUtils,
    cityStreamUtils,
    qualityAmenityUtils,
    perkUtils,
    perkDollars,
    hotelAmenityUtils,
    anchorDepthUtils,
    totalStayUtils,
    hotelCostCents,
    hotelCostDollars,
    selectedHotel: hotelSelection?.selectedHotel ?? null,
    bestCardProgramHotel: hotelSelection?.bestCardProgramHotel ?? null,
    objectiveContributionDollars,
  };
}

/**
 * Pairwise state-free cuisine & archetype contrast score in utils:
 * - Distinct cuisine family: +0.45, identical cuisine family: -0.25
 * - Distinct archetype: +0.35, repeated resort back-to-back: -0.45
 */
export function computePairwiseContrastUtilsV3(
  fromProfile: CityProfileV3,
  toProfile: CityProfileV3,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS
): number {
  const fromCuisine = fromProfile.cuisineFamily.trim().toLowerCase();
  const toCuisine = toProfile.cuisineFamily.trim().toLowerCase();
  const cuisineScore =
    fromCuisine.length > 0 && toCuisine.length > 0
      ? fromCuisine !== toCuisine
        ? 0.45
        : -0.25
      : 0;

  let archetypeScore = 0;
  if (fromProfile.archetype !== toProfile.archetype) {
    archetypeScore = 0.35;
  } else if (fromProfile.archetype === 'resort' && toProfile.archetype === 'resort') {
    archetypeScore = -0.45;
  }

  return params.w_contrast * (cuisineScore + archetypeScore);
}

/**
 * Trip-length-normalized diminishing stop variety bonus B_k(N):
 *   B_k(N) = clamp(N / 14, 0.55, 1.35) * B_2 * decay^(k - 2)   for k >= 2
 */
export function computeTripLengthVarietyBonusV3(
  stopIndex: number,
  totalTripNights: number,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS
): number {
  if (stopIndex < 2 || totalTripNights <= 0) {
    return 0;
  }
  const lengthScale = Math.min(1.35, Math.max(0.55, totalTripNights / 14));
  return lengthScale * params.varietyB2 * Math.pow(params.varietyDecay, stopIndex - 2);
}

/**
 * Evaluates an arc-additive transition hop u -> v under Utility v3:
 * - Mode/cabin boarding overhead + hourly friction + schedule-trap surcharges
 * - Arc-additive Day-1 jet-lag discount deltaJL(deltaTZ, cabin) * m_v(1)
 * - Pairwise cuisine & archetype contrast deltaContrast(u -> v)
 * - Trip-length-normalized stop variety B_k(N) (when nextStopIndex & totalTripNights provided)
 */
export function computeTransitionArcCostV3(
  fromProfile: CityProfileV3,
  toProfile: CityProfileV3,
  transitMode: TransitMode,
  doorToDoorHours: number,
  transitCostDollars: number,
  params: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS,
  options: TransitionArcCostV3Options = {}
): TransitionArcCostV3Result {
  const alpha = options.alpha ?? 1.0;
  const spec = MODE_FRICTION_TABLE[transitMode];
  const safeHours = Math.max(0, doorToDoorHours);
  const transitCostCents = Math.max(0, Math.round(transitCostDollars * 100));
  const safeTransitCostDollars = transitCostCents / 100;

  const traps = options.scheduleTraps;
  const scheduleTrapSurchargeUsd =
    (traps?.earlyDeparture === true ? SCHEDULE_TRAP_SURCHARGES_USD.earlyDeparture : 0) +
    (traps?.preDawnArrival === true ? SCHEDULE_TRAP_SURCHARGES_USD.preDawnArrival : 0) +
    (traps?.lateNightArrival === true ? SCHEDULE_TRAP_SURCHARGES_USD.lateNightArrival : 0);

  const boardingOverheadUsd = spec.boardingOverheadUsd;
  const hourlyFrictionUsd = spec.hourlyFrictionUsd * safeHours;
  const arcFrictionDollars = boardingOverheadUsd + hourlyFrictionUsd + scheduleTrapSurchargeUsd;

  const deltaTzHours = Math.abs(toProfile.tzOffsetHours - fromProfile.tzOffsetHours);
  const rawJetLag = Math.min(0.45, Math.max(0, (deltaTzHours - 3) * 0.06));
  const deltaJetLagFraction = rawJetLag * spec.cabinJetLagFactor;
  const day1MarginalUtils = computeDay1MarginalCityUtilityV3(toProfile, params);
  const jetLagPenaltyUtils = deltaJetLagFraction * day1MarginalUtils;
  const jetLagPenaltyDollars = params.lambda * jetLagPenaltyUtils;

  const contrastUtils = computePairwiseContrastUtilsV3(fromProfile, toProfile, params);
  const varietyUtils =
    options.nextStopIndex !== undefined && options.totalTripNights !== undefined
      ? computeTripLengthVarietyBonusV3(options.nextStopIndex, options.totalTripNights, params)
      : 0;

  const netArcUtils = contrastUtils + varietyUtils - jetLagPenaltyUtils;
  const objectiveDeltaDollars =
    params.lambda * netArcUtils - alpha * safeTransitCostDollars - arcFrictionDollars;

  return {
    fromCityId: fromProfile.cityId,
    toCityId: toProfile.cityId,
    transitMode,
    doorToDoorHours: safeHours,
    transitCostCents,
    transitCostDollars: safeTransitCostDollars,
    boardingOverheadUsd,
    hourlyFrictionUsd,
    scheduleTrapSurchargeUsd,
    arcFrictionDollars,
    deltaTzHours,
    deltaJetLagFraction,
    day1MarginalUtils,
    jetLagPenaltyUtils,
    jetLagPenaltyDollars,
    contrastUtils,
    varietyUtils,
    netArcUtils,
    objectiveDeltaDollars,
  };
}
