import type { PacePreset, UtilityConfig } from './types.js';
import { applyPacePreset, TUNED_UTILITY_CONFIG } from './utility.js';

export type MoneyVsCityChoice = 'save_money' | 'balanced' | 'add_city';
export type SmallTownVsBigCityChoice = 'big_city_depth' | 'balanced' | 'more_small_towns';
export type TransitDrainChoice = 'low' | 'moderate' | 'high';
export type ClassicVsSurpriseChoice = 'classic' | 'balanced' | 'off_beaten_path';

export interface ElicitationAnswers {
  /** Q1: "One more city for ~$300 more, or keep the money?" */
  readonly moneyVsCity: MoneyVsCityChoice;
  /** Q2: "Settle in or keep moving?" */
  readonly pace: PacePreset;
  /** Q3: "Second small town, or two more nights in the big city?" */
  readonly smallTownVsBigCity: SmallTownVsBigCityChoice;
  /** Q4: "How much does a travel day cost you?" */
  readonly transitDrain: TransitDrainChoice;
  /** Q5: "Classic route or off the beaten path?" */
  readonly classicVsSurprise: ClassicVsSurpriseChoice;
}

export interface ElicitationQuestionSpec<T extends string = string> {
  readonly id: keyof ElicitationAnswers;
  readonly prompt: string;
  readonly options: readonly {
    readonly value: T;
    readonly label: string;
    readonly description: string;
  }[];
}

export const ELICITATION_QUESTIONS: readonly ElicitationQuestionSpec[] = Object.freeze([
  {
    id: 'moneyVsCity',
    prompt: 'One more city for ~$300 more, or keep the money?',
    options: [
      { value: 'save_money', label: 'Keep the money', description: 'Favor lower trip spend over extra stops' },
      { value: 'balanced', label: 'Depends on the city', description: 'Balanced tradeoff between spend and experience' },
      { value: 'add_city', label: 'Add the city', description: 'Willing to spend more for a richer itinerary' },
    ],
  },
  {
    id: 'pace',
    prompt: 'Settle in or keep moving?',
    options: [
      { value: 'slow', label: 'Settle in', description: 'Fewer hotel changes and deeper stays' },
      { value: 'balanced', label: 'Balanced pace', description: 'Mix of deep anchor stays and a quick add-on' },
      { value: 'fast', label: 'Keep moving', description: 'Pack in more destinations across the window' },
    ],
  },
  {
    id: 'smallTownVsBigCity',
    prompt: 'Second small town, or two more nights in the big city?',
    options: [
      { value: 'big_city_depth', label: 'Two more nights in the big city', description: 'Prioritize deeper anchor cities' },
      { value: 'balanced', label: 'Balanced', description: 'Weigh anchor depth and side trips evenly' },
      { value: 'more_small_towns', label: 'Add a second small town', description: 'Reward adding distinct smaller stops' },
    ],
  },
  {
    id: 'transitDrain',
    prompt: 'How much does a travel day cost you?',
    options: [
      { value: 'low', label: 'Barely bothers me', description: 'Happy to hop flights or trains frequently' },
      { value: 'moderate', label: 'Noticeable tradeoff', description: 'Worth a travel day only for a strong stop' },
      { value: 'high', label: 'Drains the trip', description: 'Strongly avoid extra transfers and long transit hours' },
    ],
  },
  {
    id: 'classicVsSurprise',
    prompt: 'Classic route or off the beaten path?',
    options: [
      { value: 'classic', label: 'Classic route', description: 'Lean toward proven iconic pairings' },
      { value: 'balanced', label: 'Balanced', description: 'Respect classics while allowing standout detours' },
      { value: 'off_beaten_path', label: 'Surprise me', description: 'Judge every stop on its own merits without classic bias' },
    ],
  },
]);

export interface ElicitationResult {
  readonly config: UtilityConfig;
  /** Plain-English summary of preferences without exposing internal coefficient names */
  readonly summary: readonly string[];
}

const LAMBDA_MULTIPLIERS: Readonly<Record<MoneyVsCityChoice, number>> = Object.freeze({
  save_money: 0.55,   // ~36 $/util (price-first)
  balanced: 1.0,      // 66 $/util (tuned default)
  add_city: 1.38,     // ~91 $/util (exploration)
});

const DEPTH_VS_VARIETY_SCALES: Readonly<
  Record<SmallTownVsBigCityChoice, { readonly variety: number; readonly anchorDepth: number }>
> = Object.freeze({
  big_city_depth: { variety: 0.72, anchorDepth: 1.35 },
  balanced: { variety: 1.0, anchorDepth: 1.0 },
  more_small_towns: { variety: 1.35, anchorDepth: 0.72 },
});

const TRANSIT_DRAIN_SCALES: Readonly<
  Record<TransitDrainChoice, { readonly hop: number; readonly friction: number }>
> = Object.freeze({
  low: { hop: 0.7, friction: 0.7 },
  moderate: { hop: 1.0, friction: 1.0 },
  high: { hop: 1.4, friction: 1.45 },
});

const CLASSIC_VS_SURPRISE_SCALES: Readonly<Record<ClassicVsSurpriseChoice, number>> = Object.freeze({
  classic: 1.5,
  balanced: 1.0,
  off_beaten_path: 0.15,
});

export const DEFAULT_ELICITATION_ANSWERS: Readonly<ElicitationAnswers> = Object.freeze({
  moneyVsCity: 'balanced',
  pace: 'balanced',
  smallTownVsBigCity: 'balanced',
  transitDrain: 'moderate',
  classicVsSurprise: 'balanced',
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Maps the 5 plain-English preference questions onto UtilityConfig directions:
 *   moneyVsCity        -> lambdaUsdPerUtil
 *   pace               -> applyPacePreset (varietyB2 / hopPenaltyUsd / anchorDepthWeight)
 *   smallTownVsBigCity -> varietyB2 vs anchorDepthWeight
 *   transitDrain       -> hopPenaltyUsd + frictionUsdPerHour
 *   classicVsSurprise  -> routePriorWeight
 *
 * Hard invariant: NEVER mutates baseConfig and NEVER alters tauScale.
 */
export function elicitUtilityConfig(
  answers: ElicitationAnswers,
  baseConfig: UtilityConfig = TUNED_UTILITY_CONFIG
): ElicitationResult {
  const paced = applyPacePreset(baseConfig, answers.pace);
  const lambdaMult = LAMBDA_MULTIPLIERS[answers.moneyVsCity];
  const depthVar = DEPTH_VS_VARIETY_SCALES[answers.smallTownVsBigCity];
  const transit = TRANSIT_DRAIN_SCALES[answers.transitDrain];
  const routeMult = CLASSIC_VS_SURPRISE_SCALES[answers.classicVsSurprise];

  const config: UtilityConfig = {
    lambdaUsdPerUtil: round2(baseConfig.lambdaUsdPerUtil * lambdaMult),
    varietyB2: round2(paced.varietyB2 * depthVar.variety),
    varietyDecay: baseConfig.varietyDecay,
    hopPenaltyUsd: round2(paced.hopPenaltyUsd * transit.hop),
    anchorDepthWeight: round2(paced.anchorDepthWeight * depthVar.anchorDepth),
    // Hard invariant: city satiation capacity scaling is NEVER modified by elicitation
    tauScale: baseConfig.tauScale,
    routePriorWeight: round2(baseConfig.routePriorWeight * routeMult),
    frictionUsdPerHour: round2(baseConfig.frictionUsdPerHour * transit.friction),
    satiationForm: baseConfig.satiationForm,
  };

  const summary: string[] = [];

  if (answers.moneyVsCity === 'save_money') {
    summary.push('Budget-conscious: keeps trip spend tight unless an extra stop clearly pays off.');
  } else if (answers.moneyVsCity === 'add_city') {
    summary.push('Experience-forward: willing to invest more for higher-value stops.');
  } else {
    summary.push('Balanced spend-versus-experience tradeoff.');
  }

  if (answers.pace === 'slow') {
    summary.push('Unhurried pace: favors longer stays and fewer hotel changes.');
  } else if (answers.pace === 'fast') {
    summary.push('Energetic pace: open to covering more destinations.');
  } else {
    summary.push('Balanced pace across anchor cities and extensions.');
  }

  if (answers.smallTownVsBigCity === 'big_city_depth') {
    summary.push('Prefers extra nights in headline cities over adding smaller side stops.');
  } else if (answers.smallTownVsBigCity === 'more_small_towns') {
    summary.push('Likes weaving in extra smaller stops for variety.');
  }

  if (answers.transitDrain === 'high') {
    summary.push('Strongly protects against tiring transfer days and long transit hours.');
  } else if (answers.transitDrain === 'low') {
    summary.push('Comfortable with frequent hops and transit days.');
  }

  if (answers.classicVsSurprise === 'classic') {
    summary.push('Leans toward proven classic route combinations.');
  } else if (answers.classicVsSurprise === 'off_beaten_path') {
    summary.push('Open to unexpected detours beyond classic tourist pairings.');
  }

  return { config, summary };
}
