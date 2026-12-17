/**
 * Gemini API Paid Tier 1 Task Router.
 *
 * Maps non-pricing TripBuilderPort workloads onto bounded model / mode configurations
 * and enforces the hard Truth Gate: LLMs and Search/Maps grounding NEVER generate or
 * mutate BookableMoney flight or hotel prices.
 */
import type { GroundingKind, LlmBudgetTask, LlmTaskPriority } from './llm-budget-guard.js';

export type SupportedGeminiTask =
  | 'live_intent_parse'
  | 'us_city_grounding_maps'
  | 'us_city_grounding_search'
  | 'batch_utility_v3_scoring'
  | 'pareto_explanation';

export interface GeminiTaskRouteSpec {
  readonly task: SupportedGeminiTask;
  readonly budgetTask: LlmBudgetTask;
  readonly priority: LlmTaskPriority;
  readonly model: string;
  readonly thinkingLevel: 'MINIMAL' | 'LOW' | 'MEDIUM';
  readonly timeoutMs: number;
  readonly grounding: GroundingKind;
  readonly useBatchApi: boolean;
  readonly useContextCaching: boolean;
  readonly allowsPriceGeneration: false;
  readonly fallbackBehavior: string;
}

const DEFAULT_FAST_MODEL = 'gemini-4-hydrogen';

const ROUTE_TABLE: Readonly<Record<SupportedGeminiTask, GeminiTaskRouteSpec>> = {
  live_intent_parse: {
    task: 'live_intent_parse',
    budgetTask: 'live_intent_parse',
    priority: 1,
    model: DEFAULT_FAST_MODEL,
    thinkingLevel: 'MINIMAL',
    timeoutMs: 12_000,
    grounding: 'none',
    useBatchApi: false,
    useContextCaching: false,
    allowsPriceGeneration: false,
    fallbackBehavior: 'deterministic_fallback',
  },
  us_city_grounding_maps: {
    task: 'us_city_grounding_maps',
    budgetTask: 'offline_enrichment',
    priority: 2,
    model: DEFAULT_FAST_MODEL,
    thinkingLevel: 'LOW',
    timeoutMs: 20_000,
    grounding: 'maps',
    useBatchApi: false,
    useContextCaching: false,
    allowsPriceGeneration: false,
    fallbackBehavior: 'skip_city_for_next_batch',
  },
  us_city_grounding_search: {
    task: 'us_city_grounding_search',
    budgetTask: 'offline_enrichment',
    priority: 2,
    model: DEFAULT_FAST_MODEL,
    thinkingLevel: 'LOW',
    timeoutMs: 20_000,
    grounding: 'search',
    useBatchApi: false,
    useContextCaching: false,
    allowsPriceGeneration: false,
    fallbackBehavior: 'skip_city_for_next_batch',
  },
  batch_utility_v3_scoring: {
    task: 'batch_utility_v3_scoring',
    budgetTask: 'batch_scoring',
    priority: 2,
    model: DEFAULT_FAST_MODEL,
    thinkingLevel: 'LOW',
    timeoutMs: 30_000,
    grounding: 'none',
    useBatchApi: true,
    useContextCaching: true,
    allowsPriceGeneration: false,
    fallbackBehavior: 'deterministic_rubric_score',
  },
  pareto_explanation: {
    task: 'pareto_explanation',
    budgetTask: 'narrative_explanation',
    priority: 3,
    model: 'gemini-2.5-flash',
    thinkingLevel: 'LOW',
    timeoutMs: 12_000,
    grounding: 'none',
    useBatchApi: false,
    useContextCaching: true,
    allowsPriceGeneration: false,
    fallbackBehavior: 'deterministic_tradeoff_template',
  },
};

const FORBIDDEN_PRICING_TASK_RE = /(price|pricing|fare|quote|checkout|bookable|hotel_rate|flight_cost)/i;

/**
 * Resolves a Tier 1 Gemini execution route for an authorized non-pricing task.
 * Throws fail-closed if a caller attempts to route any price/fare/quote task through an LLM.
 */
export function resolveGeminiTaskRoute(
  task: string,
  envModelOverride?: string,
): GeminiTaskRouteSpec {
  if (FORBIDDEN_PRICING_TASK_RE.test(task)) {
    throw new Error(
      `Truth Gate violation: LLM router refuses pricing task "${task}". BookableMoney must originate from authorized travel APIs only.`,
    );
  }
  const spec = ROUTE_TABLE[task as SupportedGeminiTask];
  if (!spec) {
    throw new Error(`Unsupported LLM router task "${task}".`);
  }
  const cleanOverride = envModelOverride?.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  if (cleanOverride && task === 'live_intent_parse') {
    return { ...spec, model: cleanOverride };
  }
  return spec;
}
