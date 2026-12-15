/**
 * Two-level Bayesian shrinkage, cultural/platform z-score calibration,
 * city tail depth (N_eff -> tau_i), and Cobb-Douglas city quality A_i
 * with inland renormalization.
 *
 * Pure TypeScript (zero Node/DOM deps).
 */

export interface ExcursionObservation {
  readonly id: string;
  readonly category: 'food' | 'beach' | 'sights' | 'nature' | 'nightlife' | (string & {});
  /** Raw mean rating on source platform (R_j) */
  readonly rating: number;
  /** Number of reviews (v_j) */
  readonly reviewCount: number;
  /** Platform x category Bayesian prior mean (C_{p,c}) */
  readonly cellPriorMeanC: number;
  /** Bayesian shrinkage pseudo-count (m, typically 50-200) */
  readonly shrinkageM: number;
  /** Calibrated reference pool mean (mu_{p,o,c}) */
  readonly refMeanMu: number;
  /** Calibrated reference pool std dev (sigma_{p,o,c}) */
  readonly refStdSigma: number;
  /** Optional confidence/diversity weight (w_j, default 1.0) */
  readonly weight?: number;
}

export interface CalibratedExcursion {
  readonly id: string;
  readonly category: string;
  readonly shrunkRating: number;
  readonly calibratedZ: number;
  readonly tailWeight: number;
  readonly tailContribution: number;
}

export interface CityTailDepthResult {
  readonly nEff: number;
  readonly depthScore: number;
  readonly calibratedExcursions: readonly CalibratedExcursion[];
}

export interface TailDepthOptions {
  /** High-quality bar s* (default 1.0, top ~16% of reference pool) */
  readonly thresholdSStar?: number;
  /** Logistic temperature (default 0.25) */
  readonly temperature?: number;
}

/**
 * Bayesian shrinkage rating:
 *   R_tilde = (v * R + m * C) / (v + m)
 */
export function shrinkRating(
  rating: number,
  reviewCount: number,
  priorMeanC: number,
  shrinkageM: number
): number {
  if (!Number.isFinite(rating) || !Number.isFinite(priorMeanC)) {
    throw new RangeError('shrinkRating: rating and priorMeanC must be finite');
  }
  if (!Number.isFinite(reviewCount) || reviewCount < 0) {
    throw new RangeError(`shrinkRating: reviewCount must be >= 0, received ${String(reviewCount)}`);
  }
  if (!Number.isFinite(shrinkageM) || shrinkageM < 0) {
    throw new RangeError(`shrinkRating: shrinkageM must be >= 0, received ${String(shrinkageM)}`);
  }
  const denom = reviewCount + shrinkageM;
  if (denom === 0) {
    return priorMeanC;
  }
  return (reviewCount * rating + shrinkageM * priorMeanC) / denom;
}

/**
 * Calibrated reference-pool z-score:
 *   s_j = (R_tilde - mu) / sigma
 */
export function calibratedZScore(
  shrunkRating: number,
  refMeanMu: number,
  refStdSigma: number
): number {
  if (!Number.isFinite(refStdSigma) || refStdSigma <= 0) {
    throw new RangeError(
      `calibratedZScore: refStdSigma must be > 0, received ${String(refStdSigma)}`
    );
  }
  return (shrunkRating - refMeanMu) / refStdSigma;
}

function stableSoftplus(x: number): number {
  if (x > 30) {
    return x;
  }
  if (x < -30) {
    return Math.exp(x);
  }
  return Math.log1p(Math.exp(x));
}

/**
 * Computes city tail depth N_eff from calibrated excursion observations:
 *   N_eff = sum w_j / (1 + exp(-(s_j - 1.0) / 0.25))
 */
export function computeCityTailDepth(
  observations: readonly ExcursionObservation[],
  options: TailDepthOptions = {}
): CityTailDepthResult {
  const sStar = options.thresholdSStar ?? 1.0;
  const temperature = options.temperature ?? 0.25;
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new RangeError(`computeCityTailDepth: temperature must be > 0, received ${String(temperature)}`);
  }

  let nEff = 0;
  let depthScore = 0;
  const calibratedExcursions: CalibratedExcursion[] = [];

  for (const obs of observations) {
    const w = obs.weight ?? 1.0;
    const shrunk = shrinkRating(
      obs.rating,
      obs.reviewCount,
      obs.cellPriorMeanC,
      obs.shrinkageM
    );
    const z = calibratedZScore(shrunk, obs.refMeanMu, obs.refStdSigma);
    const logistic = 1 / (1 + Math.exp(-(z - sStar) / temperature));
    const tailContribution = w * logistic;

    nEff += tailContribution;
    depthScore += w * stableSoftplus(z - sStar);

    calibratedExcursions.push({
      id: obs.id,
      category: obs.category,
      shrunkRating: shrunk,
      calibratedZ: z,
      tailWeight: w,
      tailContribution,
    });
  }

  calibratedExcursions.sort((a, b) => b.calibratedZ - a.calibratedZ);

  return {
    nEff,
    depthScore,
    calibratedExcursions,
  };
}

/**
 * Maps effective tail depth N_eff into city satiation capacity tau_i:
 *   tau_i = tauMin + beta * ln(1 + N_eff)
 *
 * Defaults (tauMin = 0.7, beta = 1.2) calibrate:
 *   N_eff = 5  -> tau ~ 2.85n (one-icon / compact city)
 *   N_eff = 15 -> tau ~ 4.03n (mid-depth city)
 *   N_eff = 80 -> tau ~ 5.97n (deep metropolis)
 */
export function computeTauFromTailDepth(
  nEff: number,
  tauMin: number = 0.7,
  beta: number = 1.2
): number {
  if (!Number.isFinite(nEff) || nEff < 0) {
    throw new RangeError(`computeTauFromTailDepth: nEff must be >= 0, received ${String(nEff)}`);
  }
  return tauMin + beta * Math.log(1 + nEff);
}

export interface CobbDouglasDimensions {
  /** Normalized food quality score in (0, 1] */
  readonly food?: number | null;
  /** Normalized beach quality score in (0, 1]; omit or null for inland cities */
  readonly beach?: number | null;
  /** Normalized sights quality score in (0, 1] */
  readonly sights?: number | null;
}

export interface CobbDouglasWeights {
  readonly food: number;
  readonly beach: number;
  readonly sights: number;
}

export const DEFAULT_COBB_DOUGLAS_WEIGHTS: Readonly<CobbDouglasWeights> = Object.freeze({
  food: 0.35,
  beach: 0.25,
  sights: 0.4,
});

export interface CobbDouglasResult {
  readonly qualityA: number;
  readonly inlandRenormalized: boolean;
  readonly effectiveWeights: {
    readonly food: number;
    readonly beach: number;
    readonly sights: number;
  };
}

/**
 * Cobb-Douglas city quality A_i:
 *   Coastal: A_i = 10 * Food^0.35 * Beach^0.25 * Sights^0.40
 *   Inland (beach absent/null): renormalize exponents over available dimensions
 *     (Food^(0.35/0.75) * Sights^(0.40/0.75)) so exponents always sum to 1.0.
 */
export function computeCobbDouglasQualityA(
  dimensions: CobbDouglasDimensions,
  weights: CobbDouglasWeights = DEFAULT_COBB_DOUGLAS_WEIGHTS
): CobbDouglasResult {
  const entries: Array<{ key: 'food' | 'beach' | 'sights'; value: number; rawWeight: number }> = [];

  const maybeAdd = (
    key: 'food' | 'beach' | 'sights',
    val: number | null | undefined,
    rawWeight: number
  ): void => {
    if (val === undefined || val === null) {
      return;
    }
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      throw new RangeError(
        `computeCobbDouglasQualityA: ${key} must be in [0, 1], received ${String(val)}`
      );
    }
    entries.push({ key, value: Math.max(val, 1e-4), rawWeight });
  };

  maybeAdd('food', dimensions.food, weights.food);
  maybeAdd('beach', dimensions.beach, weights.beach);
  maybeAdd('sights', dimensions.sights, weights.sights);

  if (entries.length === 0) {
    throw new RangeError('computeCobbDouglasQualityA: at least one dimension is required');
  }

  let weightSum = 0;
  for (const e of entries) {
    weightSum += e.rawWeight;
  }
  if (weightSum <= 0) {
    throw new RangeError('computeCobbDouglasQualityA: sum of weights must be > 0');
  }

  let product = 1;
  const eff = { food: 0, beach: 0, sights: 0 };
  for (const e of entries) {
    const normWeight = e.rawWeight / weightSum;
    eff[e.key] = normWeight;
    product *= Math.pow(e.value, normWeight);
  }

  return {
    qualityA: 10 * product,
    inlandRenormalized: dimensions.beach === undefined || dimensions.beach === null,
    effectiveWeights: eff,
  };
}

export interface TauFalsifierCityInput {
  readonly cityId: string;
  readonly cityName?: string;
  /** Observed average/median nights from published itineraries */
  readonly publishedNights: number;
  /** Predicted city capacity tau_i derived from excursion tail depth N_eff */
  readonly excursionTailTau: number;
  /** City/metro population (must be > 0; evaluated as ln(population)) */
  readonly population: number;
}

export interface TauVsLogPopulationResult {
  readonly sampleSize: number;
  readonly tauPearsonR: number;
  readonly logPopPearsonR: number;
  /** OLS-calibrated RMSE predicting publishedNights from excursionTailTau */
  readonly tauRmse: number;
  /** OLS-calibrated RMSE predicting publishedNights from ln(population) */
  readonly logPopRmse: number;
  /** Positive when excursion-tail tau has higher Pearson r than ln(population) */
  readonly deltaPearsonR: number;
  /** Negative when excursion-tail tau has lower RMSE than ln(population) */
  readonly deltaRmse: number;
  readonly keepExcursionTailTau: boolean;
  readonly verdict: 'keep_excursion_tail_tau' | 'drop_excursion_tail_tau';
  readonly reason: string;
}

function pearsonRAndOlsRmse(
  xs: readonly number[],
  ys: readonly number[]
): { readonly r: number; readonly rmse: number } {
  const n = xs.length;
  if (n === 0) {
    return { r: 0, rmse: Number.POSITIVE_INFINITY };
  }

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i] ?? 0;
    sumY += ys[i] ?? 0;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (xs[i] ?? 0) - meanX;
    const dy = (ys[i] ?? 0) - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;

  let sse = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = intercept + slope * (xs[i] ?? 0);
    const err = (ys[i] ?? 0) - pred;
    sse += err * err;
  }
  const rmse = Math.sqrt(sse / n);
  return { r, rmse };
}

/**
 * Falsifier test (CONTEXT.md §6, §14 #5):
 * Compares excursion-tail tau against ln(population) at predicting published itinerary nights
 * using Pearson r and OLS RMSE. Drops excursion-tail tau unless it strictly beats ln(population)
 * on both correlation and RMSE (with sampleSize >= 3).
 */
export function evaluateTauVsLogPopulationFalsifier(
  cities: readonly TauFalsifierCityInput[]
): TauVsLogPopulationResult {
  if (cities.length < 3) {
    return {
      sampleSize: cities.length,
      tauPearsonR: 0,
      logPopPearsonR: 0,
      tauRmse: Number.POSITIVE_INFINITY,
      logPopRmse: Number.POSITIVE_INFINITY,
      deltaPearsonR: 0,
      deltaRmse: 0,
      keepExcursionTailTau: false,
      verdict: 'drop_excursion_tail_tau',
      reason: `Insufficient sample size (${String(cities.length)} < 3) to validate excursion-tail tau over ln(population).`,
    };
  }

  const publishedNights: number[] = [];
  const taus: number[] = [];
  const logPops: number[] = [];

  for (const c of cities) {
    if (!Number.isFinite(c.publishedNights) || c.publishedNights <= 0) {
      throw new RangeError(
        `evaluateTauVsLogPopulationFalsifier: invalid publishedNights for ${c.cityId}`
      );
    }
    if (!Number.isFinite(c.excursionTailTau) || c.excursionTailTau <= 0) {
      throw new RangeError(
        `evaluateTauVsLogPopulationFalsifier: invalid excursionTailTau for ${c.cityId}`
      );
    }
    if (!Number.isFinite(c.population) || c.population <= 0) {
      throw new RangeError(
        `evaluateTauVsLogPopulationFalsifier: population must be > 0 for ${c.cityId}`
      );
    }
    publishedNights.push(c.publishedNights);
    taus.push(c.excursionTailTau);
    logPops.push(Math.log(c.population));
  }

  const tauStats = pearsonRAndOlsRmse(taus, publishedNights);
  const popStats = pearsonRAndOlsRmse(logPops, publishedNights);

  const deltaPearsonR = tauStats.r - popStats.r;
  const deltaRmse = tauStats.rmse - popStats.rmse;
  const keepExcursionTailTau =
    tauStats.r > popStats.r + 1e-9 && tauStats.rmse < popStats.rmse - 1e-9;

  return {
    sampleSize: cities.length,
    tauPearsonR: tauStats.r,
    logPopPearsonR: popStats.r,
    tauRmse: tauStats.rmse,
    logPopRmse: popStats.rmse,
    deltaPearsonR,
    deltaRmse,
    keepExcursionTailTau,
    verdict: keepExcursionTailTau ? 'keep_excursion_tail_tau' : 'drop_excursion_tail_tau',
    reason: keepExcursionTailTau
      ? `Keep excursion-tail tau: beats ln(population) on Pearson r (${tauStats.r.toFixed(3)} vs ${popStats.r.toFixed(3)}) and RMSE (${tauStats.rmse.toFixed(3)} vs ${popStats.rmse.toFixed(3)}).`
      : `Drop excursion-tail tau: fails to beat ln(population) (r ${tauStats.r.toFixed(3)} vs ${popStats.r.toFixed(3)}, RMSE ${tauStats.rmse.toFixed(3)} vs ${popStats.rmse.toFixed(3)}).`,
  };
}
