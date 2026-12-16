/**
 * Online Adaptive Preference Elicitation for Utility v3.
 * Maintains a 5-dimensional diagonal Gaussian posterior:
 *   theta ~ Normal(mu, diag(sigma^2))
 * over [foodBias, amenityBias, paceBias, costSensitivity, contrastBias].
 *
 * Pure TypeScript — zero Node/DOM/framework dependencies.
 */

import {
  DEFAULT_UTILITY_V3_PARAMS,
  type UtilityV3Params,
} from './utility-v3.js';

export type ElicitationDimensionV3 =
  | 'foodBias'
  | 'amenityBias'
  | 'paceBias'
  | 'costSensitivity'
  | 'contrastBias';

export const ELICITATION_DIMENSIONS_V3: readonly [
  'foodBias',
  'amenityBias',
  'paceBias',
  'costSensitivity',
  'contrastBias',
] = Object.freeze([
  'foodBias',
  'amenityBias',
  'paceBias',
  'costSensitivity',
  'contrastBias',
] as const);

export type ElicitationVector5 = readonly [number, number, number, number, number];

export interface ElicitationPosteriorV3 {
  readonly mean: ElicitationVector5;
  readonly variance: ElicitationVector5;
  readonly observations: number;
}

export interface ElicitationCandidateItineraryV3 {
  readonly id: string;
  readonly label: string;
  readonly features: ElicitationVector5;
}

export interface ElicitationPairV3 {
  readonly optionA: ElicitationCandidateItineraryV3;
  readonly optionB: ElicitationCandidateItineraryV3;
  readonly winProbA: number;
  readonly fisherInformation: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sigmoid(x: number): number {
  const c = clamp(x, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

/**
 * Initializes the 5D diagonal Gaussian prior over
 * [foodBias, amenityBias, paceBias, costSensitivity, contrastBias].
 */
export function createInitialPosteriorV3(
  priorMean: ElicitationVector5 = [0, 0, 0, 0, 0],
  priorVariance: ElicitationVector5 = [1, 1, 1, 1, 1]
): ElicitationPosteriorV3 {
  const safeVar: ElicitationVector5 = [
    Math.max(1e-4, priorVariance[0]),
    Math.max(1e-4, priorVariance[1]),
    Math.max(1e-4, priorVariance[2]),
    Math.max(1e-4, priorVariance[3]),
    Math.max(1e-4, priorVariance[4]),
  ];
  return {
    mean: [priorMean[0], priorMean[1], priorMean[2], priorMean[3], priorMean[4]],
    variance: safeVar,
    observations: 0,
  };
}

/**
 * Computes differential entropy H(theta) of the 5D diagonal Gaussian posterior:
 *   H = 0.5 * sum_j ln(2 * pi * e * sigma_j^2)
 */
export function computePosteriorEntropyV3(posterior: ElicitationPosteriorV3): number {
  const twoPiE = 2 * Math.PI * Math.E;
  let total = 0;
  for (let j = 0; j < 5; j += 1) {
    const v = Math.max(1e-8, posterior.variance[j] ?? 1e-8);
    total += 0.5 * Math.log(twoPiE * v);
  }
  return total;
}

/**
 * Selects the unordered candidate pair (A, B) maximizing Bradley-Terry Fisher information:
 *   I(pair) = P(A > B) * (1 - P(A > B)) * sum_j ( (phi_A,j - phi_B,j)^2 * sigma_j^2 )
 */
export function selectMostInformativePairV3(
  candidates: readonly ElicitationCandidateItineraryV3[],
  posterior: ElicitationPosteriorV3
): ElicitationPairV3 | null {
  if (candidates.length < 2) {
    return null;
  }

  let best: ElicitationPairV3 | null = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const optA = candidates[i];
    if (optA === undefined) {
      continue;
    }
    for (let k = i + 1; k < candidates.length; k += 1) {
      const optB = candidates[k];
      if (optB === undefined) {
        continue;
      }

      let logit = 0;
      let weightedDiffSq = 0;
      for (let j = 0; j < 5; j += 1) {
        const diff = (optA.features[j] ?? 0) - (optB.features[j] ?? 0);
        logit += (posterior.mean[j] ?? 0) * diff;
        weightedDiffSq += diff * diff * (posterior.variance[j] ?? 1);
      }

      const winProbA = sigmoid(logit);
      const fisherInformation = winProbA * (1 - winProbA) * weightedDiffSq;

      if (best === null || fisherInformation > best.fisherInformation) {
        best = {
          optionA: optA,
          optionB: optB,
          winProbA,
          fisherInformation,
        };
      }
    }
  }

  return best;
}

/**
 * Applies a 1-step damped Newton / diagonal Laplace posterior update given a user A/B choice.
 * Strictly reduces posterior variance and entropy whenever features differ on at least one dimension.
 */
export function updatePosteriorV3(
  posterior: ElicitationPosteriorV3,
  featuresA: ElicitationVector5,
  featuresB: ElicitationVector5,
  choice: 'A' | 'B',
  damping = 0.85
): ElicitationPosteriorV3 {
  const safeDamping = clamp(damping, 0.05, 1.0);
  const y = choice === 'A' ? 1 : 0;

  const delta: [number, number, number, number, number] = [
    featuresA[0] - featuresB[0],
    featuresA[1] - featuresB[1],
    featuresA[2] - featuresB[2],
    featuresA[3] - featuresB[3],
    featuresA[4] - featuresB[4],
  ];

  let logit = 0;
  for (let j = 0; j < 5; j += 1) {
    logit += (posterior.mean[j] ?? 0) * (delta[j] ?? 0);
  }
  const p = sigmoid(logit);
  const curvature = Math.max(1e-6, p * (1 - p));
  const residual = y - p;

  const nextMean: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const nextVar: [number, number, number, number, number] = [1, 1, 1, 1, 1];

  for (let j = 0; j < 5; j += 1) {
    const oldMean = posterior.mean[j] ?? 0;
    const oldVar = Math.max(1e-4, posterior.variance[j] ?? 1);
    const d = delta[j] ?? 0;

    const priorPrecision = 1 / oldVar;
    const postPrecision = priorPrecision + curvature * d * d;
    const updatedVar = Math.max(1e-4, 1 / postPrecision);
    const step = safeDamping * updatedVar * residual * d;

    nextVar[j] = updatedVar;
    nextMean[j] = clamp(oldMean + step, -4.0, 4.0);
  }

  return {
    mean: nextMean,
    variance: nextVar,
    observations: posterior.observations + 1,
  };
}

/**
 * Projects the 5D Gaussian posterior means monotonically into bounded UtilityV3Params:
 * - foodBias -> shifts (w_food, w_sights, w_beach) while preserving sum = 1.0
 * - amenityBias -> scales w_amenity in [0.30, 3.00]
 * - paceBias -> scales tauScale in [0.55, 1.85]
 * - costSensitivity -> inversely scales lambda in [25.0, 180.0]
 * - contrastBias -> scales w_contrast in [0.10, 2.50]
 */
export function projectPosteriorToParamsV3(
  posterior: ElicitationPosteriorV3,
  baseParams: UtilityV3Params = DEFAULT_UTILITY_V3_PARAMS
): UtilityV3Params {
  const [foodBias, amenityBias, paceBias, costSensitivity, contrastBias] = posterior.mean;

  const rawFood = baseParams.w_food * Math.exp(0.35 * clamp(foodBias, -2.5, 2.5));
  const baseOtherSum = Math.max(1e-6, baseParams.w_sights + baseParams.w_beach);
  const tentativeFood = clamp(rawFood / (rawFood + baseOtherSum), 0.2, 0.75);
  const remaining = 1 - tentativeFood;
  const w_sights = remaining * (baseParams.w_sights / baseOtherSum);
  const w_beach = remaining * (baseParams.w_beach / baseOtherSum);

  const w_amenity = clamp(baseParams.w_amenity * Math.exp(0.35 * amenityBias), 0.3, 3.0);
  const tauScale = clamp(baseParams.tauScale * Math.exp(0.25 * paceBias), 0.55, 1.85);
  const lambda = clamp(baseParams.lambda * Math.exp(-0.3 * costSensitivity), 25.0, 180.0);
  const w_contrast = clamp(baseParams.w_contrast * Math.exp(0.35 * contrastBias), 0.1, 2.5);

  return {
    ...baseParams,
    lambda,
    w_food: tentativeFood,
    w_sights,
    w_beach,
    w_amenity,
    w_contrast,
    tauScale,
  };
}
