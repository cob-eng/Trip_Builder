import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './adapters/http-safety.js';
import type { FetchLike } from './adapters/duffel-flights.js';
import {
  estimateGeminiFlashLiteCostCents,
  getSharedLlmBudgetGuard,
  type LlmBudgetGuard,
} from './llm-budget-guard.js';

export type PaceHint = 'fast_highlights' | 'balanced' | 'slow_deep';
export type BudgetHint = 'value' | 'mid_sweet_spot' | 'luxury';
export type TransitHint = 'low_friction' | 'moderate' | 'adventurous';
export type FocusHint = 'food_culture' | 'coast_scenery' | 'mixed_iconic';

export interface ParsedDreamIntent {
  readonly rawPrompt: string;
  readonly parserMode: 'llm_flash_lite' | 'deterministic_fallback';
  readonly modelUsed: string | null;
  readonly originHint: string | null;
  readonly targetCities: readonly string[];
  readonly targetRegions: readonly string[];
  readonly nightsHint: number | null;
  readonly travelersHint: number | null;
  readonly paceHint: PaceHint | null;
  readonly budgetHint: BudgetHint | null;
  readonly transitHint: TransitHint | null;
  readonly focusHint: FocusHint | null;
  readonly monthHints: readonly string[];
  readonly keywords: readonly string[];
  readonly fallbackReason: string | null;
}

export type ThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface DreamIntentParserOptions {
  /** Gemini API key (defaults to process.env.GEMINI_API_KEY). Never hardcode! */
  readonly apiKey?: string | undefined;
  /** Explicit opt-in flag (defaults to process.env.DREAM_LLM_ENABLED === 'true'). */
  readonly llmEnabled?: boolean | undefined;
  /** Defaults to DREAM_LLM_MODEL or gemini-4-hydrogen (lightweight, fast, low-cost). */
  readonly model?: string | undefined;
  /** Defaults to https://generativelanguage.googleapis.com */
  readonly baseUrl?: string | undefined;
  /** Request timeout in ms (defaults to DREAM_LLM_TIMEOUT_MS or 15000ms, clamped 2000..60000). */
  readonly timeoutMs?: number | undefined;
  /** Optional explicit Gemini 3+/4+ thinkingLevel override (defaults to MINIMAL). */
  readonly thinkingLevel?: ThinkingLevel | undefined;
  /** Optional explicit Gemini 2.5 thinkingBudget override (defaults to 0). */
  readonly thinkingBudget?: number | undefined;
  readonly fetchFn?: FetchLike | undefined;
  readonly budgetGuard?: LlmBudgetGuard | undefined;
}

const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const FALLBACK_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_LLM_TIMEOUT_MS = 8_000;
const MIN_LLM_TIMEOUT_MS = 2_000;
const MAX_LLM_TIMEOUT_MS = 60_000;
const ALLOWED_LLM_HOSTS = ['generativelanguage.googleapis.com'] as const;

const INTENT_CACHE_TTL_MS = 10 * 60 * 1000;
const INTENT_CACHE_MAX_ENTRIES = 200;
const LLM_INTENT_CACHE = new Map<
  string,
  { readonly result: ParsedDreamIntent; readonly expiresAtMs: number }
>();

export function clearDreamIntentCache(): void {
  LLM_INTENT_CACHE.clear();
}

export const DREAM_INTENT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    originHint: { type: 'STRING', nullable: true },
    targetCities: { type: 'ARRAY', items: { type: 'STRING' } },
    targetRegions: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
        enum: ['Europe', 'Asia', 'Americas', 'Middle East & Africa', 'Oceania'],
      },
    },
    nightsHint: { type: 'INTEGER', nullable: true },
    travelersHint: { type: 'INTEGER', nullable: true },
    paceHint: {
      type: 'STRING',
      nullable: true,
      enum: ['fast_highlights', 'balanced', 'slow_deep'],
    },
    budgetHint: {
      type: 'STRING',
      nullable: true,
      enum: ['value', 'mid_sweet_spot', 'luxury'],
    },
    transitHint: {
      type: 'STRING',
      nullable: true,
      enum: ['low_friction', 'moderate', 'adventurous'],
    },
    focusHint: {
      type: 'STRING',
      nullable: true,
      enum: ['food_culture', 'coast_scenery', 'mixed_iconic'],
    },
    monthHints: { type: 'ARRAY', items: { type: 'STRING' } },
    keywords: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: [
    'originHint',
    'targetCities',
    'targetRegions',
    'nightsHint',
    'travelersHint',
    'paceHint',
    'budgetHint',
    'transitHint',
    'focusHint',
    'monthHints',
    'keywords',
  ],
} as const;

const KNOWN_CITIES: ReadonlyArray<readonly [string, string]> = [
  ['lisbon', 'Lisbon'],
  ['porto', 'Porto'],
  ['athens', 'Athens'],
  ['santorini', 'Santorini'],
  ['crete', 'Crete (Chania)'],
  ['chania', 'Crete (Chania)'],
  ['nafplio', 'Nafplio'],
  ['meteora', 'Meteora'],
  ['madrid', 'Madrid'],
  ['barcelona', 'Barcelona'],
  ['seville', 'Seville'],
  ['granada', 'Granada'],
  ['rome', 'Rome'],
  ['florence', 'Florence'],
  ['venice', 'Venice'],
  ['amalfi', 'Amalfi Coast'],
  ['paris', 'Paris'],
  ['london', 'London'],
  ['amsterdam', 'Amsterdam'],
  ['prague', 'Prague'],
  ['budapest', 'Budapest'],
  ['vienna', 'Vienna'],
  ['istanbul', 'Istanbul'],
  ['cappadocia', 'Cappadocia'],
  ['tokyo', 'Tokyo'],
  ['kyoto', 'Kyoto'],
  ['osaka', 'Osaka'],
  ['seoul', 'Seoul'],
  ['taipei', 'Taipei'],
  ['bangkok', 'Bangkok'],
  ['hanoi', 'Hanoi'],
  ['bali', 'Bali (Ubud)'],
  ['ubud', 'Bali (Ubud)'],
  ['singapore', 'Singapore'],
  ['medellin', 'Medellín'],
  ['medellín', 'Medellín'],
  ['mexico city', 'Mexico City'],
  ['cdmx', 'Mexico City'],
  ['oaxaca', 'Oaxaca'],
  ['cartagena', 'Cartagena'],
  ['lima', 'Lima'],
  ['cusco', 'Cusco'],
  ['buenos aires', 'Buenos Aires'],
  ['rio', 'Rio de Janeiro'],
  ['marrakech', 'Marrakech'],
  ['cape town', 'Cape Town'],
  ['sydney', 'Sydney'],
  ['reykjavik', 'Reykjavik'],
  ['edinburgh', 'Edinburgh'],
  ['dubrovnik', 'Dubrovnik'],
  ['split', 'Split'],
  ['copenhagen', 'Copenhagen'],
  ['stockholm', 'Stockholm'],
  ['zurich', 'Zurich'],
  ['lucerne', 'Lucerne'],
  ['banff', 'Banff'],
  ['montreal', 'Montreal'],
];

const KNOWN_REGIONS: ReadonlyArray<readonly [string, string]> = [
  ['europe', 'Europe'],
  ['mediterranean', 'Europe'],
  ['iberia', 'Europe'],
  ['portugal', 'Europe'],
  ['greece', 'Europe'],
  ['italy', 'Europe'],
  ['spain', 'Europe'],
  ['asia', 'Asia'],
  ['japan', 'Asia'],
  ['southeast asia', 'Asia'],
  ['americas', 'Americas'],
  ['south america', 'Americas'],
  ['latin america', 'Americas'],
  ['mexico', 'Americas'],
  ['africa', 'Middle East & Africa'],
  ['middle east', 'Middle East & Africa'],
  ['morocco', 'Middle East & Africa'],
  ['oceania', 'Oceania'],
  ['australia', 'Oceania'],
];

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
] as const;

export function parseDreamIntentDeterministic(
  rawPrompt: string,
  fallbackReason: string | null = null,
): ParsedDreamIntent {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  const citiesSet = new Set<string>();
  for (const [needle, canonical] of KNOWN_CITIES) {
    const rx = new RegExp(`(?<![a-z])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`, 'i');
    if (rx.test(lower)) citiesSet.add(canonical);
  }

  const regionsSet = new Set<string>();
  for (const [needle, canonical] of KNOWN_REGIONS) {
    if (lower.includes(needle)) regionsSet.add(canonical);
  }

  const monthHints = MONTHS.filter((m) => lower.includes(m)).map(
    (m) => m.charAt(0).toUpperCase() + m.slice(1),
  );

  // Extract nights ("10 nights", "12 days", "2 weeks")
  let nightsHint: number | null = null;
  const nightsMatch = /\b(\d{1,2})\s*(?:nights?|days?)\b/i.exec(prompt);
  const weeksMatch = /\b(\d)\s*weeks?\b/i.exec(prompt);
  if (nightsMatch?.[1]) {
    nightsHint = Math.min(21, Math.max(3, Number(nightsMatch[1])));
  } else if (weeksMatch?.[1]) {
    nightsHint = Math.min(21, Math.max(3, Number(weeksMatch[1]) * 7));
  }

  // Extract travelers ("for 2", "solo", "couple", "family of 4")
  let travelersHint: number | null = null;
  const travMatch = /\b(?:for|of)\s*(\d)\s*(?:people|travelers|adults|persons|guests)?\b/i.exec(prompt);
  if (/\b(?:solo|just me|myself)\b/i.test(lower)) {
    travelersHint = 1;
  } else if (/\b(?:couple|honeymoon|two of us|2 of us)\b/i.test(lower)) {
    travelersHint = 2;
  } else if (travMatch?.[1]) {
    travelersHint = Math.min(6, Math.max(1, Number(travMatch[1])));
  }

  // Extract origin airport code or "from <City>"
  let originHint: string | null = null;
  const iataOrigin = /\bfrom\s+([A-Z]{3})\b/.exec(prompt);
  if (iataOrigin?.[1]) {
    originHint = iataOrigin[1];
  } else {
    const cityOrigin = /\bfrom\s+([A-Za-z][A-Za-z .'-]{2,24})(?:,| to | in | for |$)/i.exec(prompt);
    if (cityOrigin?.[1]) originHint = cityOrigin[1].trim();
  }

  const paceHint: PaceHint | null = /\b(slow|relaxed|deep|unhurried|chill|linger)\b/i.test(lower)
    ? 'slow_deep'
    : /\b(fast|packed|highlights|bucket list|see everything|whirlwind)\b/i.test(lower)
      ? 'fast_highlights'
      : null;

  const budgetHint: BudgetHint | null = /\b(luxury|5-star|five-star|splurge|flagship|boutique luxury)\b/i.test(lower)
    ? 'luxury'
    : /\b(budget|cheap|value|deal|affordable|under \$|frugal|low cost)\b/i.test(lower)
      ? 'value'
      : /\b(mid-range|midrange|sweet spot|comfortable)\b/i.test(lower)
        ? 'mid_sweet_spot'
        : null;

  const transitHint: TransitHint | null = /\b(nonstop|direct flight|minimal transit|low friction|easy|no layovers)\b/i.test(lower)
    ? 'low_friction'
    : /\b(train|rail|ferry|road trip|adventurous|overland)\b/i.test(lower)
      ? 'adventurous'
      : null;

  const focusHint: FocusHint | null = /\b(food|wine|tapa|ramen|museum|art|history|culture|ruins|architecture)\b/i.test(lower)
    ? 'food_culture'
    : /\b(beach|coast|island|sea|caldera|hike|mountain|scenery|nature)\b/i.test(lower)
      ? 'coast_scenery'
      : null;

  const keywordMatches = [
    'food', 'wine', 'beach', 'coast', 'history', 'museums', 'rail', 'nonstop',
    'honeymoon', 'architecture', 'hiking', 'islands', 'nightlife', 'family',
  ].filter((kw) => lower.includes(kw));

  return {
    rawPrompt: prompt,
    parserMode: 'deterministic_fallback',
    modelUsed: null,
    originHint,
    targetCities: [...citiesSet],
    targetRegions: [...regionsSet],
    nightsHint,
    travelersHint,
    paceHint,
    budgetHint,
    transitHint,
    focusHint,
    monthHints,
    keywords: keywordMatches,
    fallbackReason,
  };
}

function asStringArray(value: unknown, maxItems = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, 48))
    .slice(0, maxItems);
}

function resolveTimeoutMs(override?: number): number {
  const raw =
    override ??
    (process.env.DREAM_LLM_TIMEOUT_MS ? Number(process.env.DREAM_LLM_TIMEOUT_MS) : DEFAULT_LLM_TIMEOUT_MS);
  if (!Number.isFinite(raw)) return DEFAULT_LLM_TIMEOUT_MS;
  return Math.min(MAX_LLM_TIMEOUT_MS, Math.max(MIN_LLM_TIMEOUT_MS, Math.round(raw)));
}

type ThinkingConfigPayload =
  | { readonly thinkingLevel: ThinkingLevel; readonly includeThoughts: false }
  | { readonly thinkingBudget: number; readonly includeThoughts: false };

function buildThinkingConfig(
  model: string,
  options: DreamIntentParserOptions,
): ThinkingConfigPayload | undefined {
  const rawLevel = (options.thinkingLevel ?? process.env.DREAM_LLM_THINKING_LEVEL ?? '')
    .trim()
    .toUpperCase();
  if (rawLevel === 'MINIMAL' || rawLevel === 'LOW' || rawLevel === 'MEDIUM' || rawLevel === 'HIGH') {
    return { thinkingLevel: rawLevel, includeThoughts: false };
  }

  const rawBudget =
    options.thinkingBudget ??
    (process.env.DREAM_LLM_THINKING_BUDGET !== undefined &&
    process.env.DREAM_LLM_THINKING_BUDGET.trim() !== ''
      ? Number(process.env.DREAM_LLM_THINKING_BUDGET)
      : undefined);
  if (rawBudget !== undefined && Number.isFinite(rawBudget) && rawBudget >= 0) {
    return { thinkingBudget: Math.min(4096, Math.round(rawBudget)), includeThoughts: false };
  }

  // Gemini 2.5 models use numeric thinkingBudget (0 disables reasoning overhead).
  if (/^gemini-2\.5/i.test(model)) {
    return { thinkingBudget: 0, includeThoughts: false };
  }
  // Gemini 4.x models (e.g. gemini-4-hydrogen) support low|medium|high|xhigh (default high).
  if (/^gemini-4/i.test(model)) {
    return { thinkingLevel: 'LOW', includeThoughts: false };
  }
  // Gemini 3.x models support MINIMAL thinkingLevel for lowest extraction latency.
  if (/^gemini-3/i.test(model)) {
    return { thinkingLevel: 'MINIMAL', includeThoughts: false };
  }
  return undefined;
}

function redactErrorSnippet(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/https?:\/\/[^\s'"]+/gi, '[URL]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function stripJsonCodeFences(text: string): string {
  const trimmed = text.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ? match[1].trim() : trimmed;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

/**
 * Lightweight LLM Intent Parser (Gemini Flash / Hydrogen) with deterministic zero-key fallback.
 * Uses thinkingConfig minimization + strict responseSchema so JSON extraction completes in ~1–3s.
 * Strictly extracts structured TripSpec intent ONLY — NEVER invents or estimates travel prices.
 */
export async function parseDreamIntent(
  rawPrompt: string,
  options: DreamIntentParserOptions = {},
): Promise<ParsedDreamIntent> {
  const prompt = rawPrompt.trim();
  const llmEnabled =
    options.llmEnabled ?? process.env.DREAM_LLM_ENABLED?.toLowerCase() === 'true';
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (!llmEnabled) {
    return parseDreamIntentDeterministic(
      prompt,
      'DREAM_LLM_ENABLED is not true; using deterministic local NL parser.',
    );
  }
  if (!apiKey) {
    return parseDreamIntentDeterministic(
      prompt,
      'GEMINI_API_KEY is not configured; using deterministic local NL parser.',
    );
  }

  const baseUrl = assertSafeHttpsBaseUrl(
    options.baseUrl ?? DEFAULT_GEMINI_BASE,
    ALLOWED_LLM_HOSTS,
  );
  const resolvedModel =
    options.model ?? process.env.DREAM_LLM_MODEL?.trim() ?? FALLBACK_GEMINI_MODEL;
  const model =
    (resolvedModel || FALLBACK_GEMINI_MODEL).replace(/[^a-zA-Z0-9._-]/g, '') ||
    FALLBACK_GEMINI_MODEL;

  const cacheKey = `${model}|${prompt.toLowerCase()}`;
  const nowMs = Date.now();
  const cachedHit = LLM_INTENT_CACHE.get(cacheKey);
  if (cachedHit && cachedHit.expiresAtMs > nowMs) {
    return cachedHit.result;
  }

  const budgetGuard = options.budgetGuard ?? getSharedLlmBudgetGuard();
  const budgetDecision = budgetGuard.canExecute('live_intent_parse', 0.25, 'none');
  if (!budgetDecision.allowed) {
    return parseDreamIntentDeterministic(
      prompt,
      budgetDecision.reason ?? 'LLM monthly soft budget reached; fell back to deterministic parser.',
    );
  }

  const fetchFn: FetchLike = options.fetchFn ?? fetch;
  const timeoutMs = resolveTimeoutMs(options.timeoutMs);

  const systemInstruction =
    'Extract structured travel intent from the user prompt as compact JSON matching the schema. ' +
    'NEVER invent prices or flight numbers. Use null for unmentioned scalar fields and [] for unmentioned lists.';

  const makeRequest = async (
    thinkingConfig: ThinkingConfigPayload | undefined,
    budgetMs: number,
  ): Promise<Response> => {
    const endpoint = `${baseUrl}/v1beta/models/${model}:generateContent`;
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
      responseSchema: DREAM_INTENT_RESPONSE_SCHEMA,
    };
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }
    return await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt.slice(0, 1000) }] }],
        generationConfig,
      }),
      signal: withDefaultTimeout(undefined, budgetMs),
    });
  };

  const startedAt = Date.now();
  try {
    const initialThinking = buildThinkingConfig(model, options);
    let res = await makeRequest(initialThinking, timeoutMs);

    // Self-heal once if a specific model rejects MINIMAL or thinkingConfig with HTTP 400.
    if (res.status === 400 && initialThinking) {
      const errSnippet = redactErrorSnippet(await res.text().catch(() => ''));
      const remainingMs = timeoutMs - (Date.now() - startedAt);
      if (remainingMs >= 2_500 && /thinking|budget|level/i.test(errSnippet)) {
        const retryThinking: ThinkingConfigPayload | undefined =
          'thinkingLevel' in initialThinking && initialThinking.thinkingLevel === 'MINIMAL'
            ? { thinkingLevel: 'LOW', includeThoughts: false }
            : undefined;
        res = await makeRequest(retryThinking, remainingMs);
      } else {
        console.info(
          JSON.stringify({
            event: 'dream_llm_parse',
            model,
            status: res.status,
            latencyMs: Date.now() - startedAt,
            fallback: true,
          }),
        );
        return parseDreamIntentDeterministic(
          prompt,
          `Lightweight LLM returned HTTP 400${errSnippet ? ` (${errSnippet})` : ''}; fell back to deterministic parser.`,
        );
      }
    }

    if (!res.ok) {
      const errSnippet = redactErrorSnippet(await res.text().catch(() => ''));
      console.info(
        JSON.stringify({
          event: 'dream_llm_parse',
          model,
          status: res.status,
          latencyMs: Date.now() - startedAt,
          fallback: true,
        }),
      );
      return parseDreamIntentDeterministic(
        prompt,
        `Lightweight LLM returned HTTP ${res.status}${errSnippet ? ` (${errSnippet})` : ''}; fell back to deterministic parser.`,
      );
    }

    const body = (await res.json()) as GeminiGenerateContentResponse;
    const candidate = body?.candidates?.[0];
    const finishReason = candidate?.finishReason ?? 'UNKNOWN';
    const parts = candidate?.content?.parts ?? [];
    // Strictly exclude internal thought parts before joining answer JSON text.
    const rawText = parts
      .filter((p) => p.thought !== true && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    const promptToks = body?.usageMetadata?.promptTokenCount ?? 250;
    const outputToks = body?.usageMetadata?.candidatesTokenCount ?? 180;
    budgetGuard.recordUsage({
      task: 'live_intent_parse',
      estimatedCents: estimateGeminiFlashLiteCostCents(promptToks, outputToks, false),
      promptTokens: promptToks,
      outputTokens: outputToks,
    });

    console.info(
      JSON.stringify({
        event: 'dream_llm_parse',
        model,
        status: res.status,
        latencyMs: Date.now() - startedAt,
        finishReason,
        promptTokens: body?.usageMetadata?.promptTokenCount ?? null,
        outputTokens: body?.usageMetadata?.candidatesTokenCount ?? null,
        thoughtTokens: body?.usageMetadata?.thoughtsTokenCount ?? null,
        emptyOutput: rawText.length === 0,
      }),
    );

    if (!rawText) {
      return parseDreamIntentDeterministic(
        prompt,
        `Lightweight LLM returned empty content (finishReason=${finishReason}); fell back to deterministic parser.`,
      );
    }

    const parsed = JSON.parse(stripJsonCodeFences(rawText)) as Record<string, unknown>;
    const det = parseDreamIntentDeterministic(prompt, null);

    const nightsRaw = parsed.nightsHint;
    const nightsHint =
      typeof nightsRaw === 'number' && Number.isInteger(nightsRaw) && nightsRaw >= 3 && nightsRaw <= 21
        ? nightsRaw
        : det.nightsHint;

    const travRaw = parsed.travelersHint;
    const travelersHint =
      typeof travRaw === 'number' && Number.isInteger(travRaw) && travRaw >= 1 && travRaw <= 6
        ? travRaw
        : det.travelersHint;

    const paceHint: PaceHint | null =
      parsed.paceHint === 'fast_highlights' ||
      parsed.paceHint === 'balanced' ||
      parsed.paceHint === 'slow_deep'
        ? parsed.paceHint
        : det.paceHint;

    const budgetHint: BudgetHint | null =
      parsed.budgetHint === 'value' ||
      parsed.budgetHint === 'mid_sweet_spot' ||
      parsed.budgetHint === 'luxury'
        ? parsed.budgetHint
        : det.budgetHint;

    const transitHint: TransitHint | null =
      parsed.transitHint === 'low_friction' ||
      parsed.transitHint === 'moderate' ||
      parsed.transitHint === 'adventurous'
        ? parsed.transitHint
        : det.transitHint;

    const focusHint: FocusHint | null =
      parsed.focusHint === 'food_culture' ||
      parsed.focusHint === 'coast_scenery' ||
      parsed.focusHint === 'mixed_iconic'
        ? parsed.focusHint
        : det.focusHint;

    const llmCities = asStringArray(parsed.targetCities);
    const llmRegions = asStringArray(parsed.targetRegions);
    const llmMonths = asStringArray(parsed.monthHints, 6);
    const llmKeywords = asStringArray(parsed.keywords, 10);

    const llmResult: ParsedDreamIntent = {
      rawPrompt: prompt,
      parserMode: 'llm_flash_lite',
      modelUsed: model,
      originHint:
        typeof parsed.originHint === 'string' && parsed.originHint.trim().length > 0
          ? parsed.originHint.trim().slice(0, 48)
          : det.originHint,
      targetCities: llmCities.length > 0 ? llmCities : det.targetCities,
      targetRegions: llmRegions.length > 0 ? llmRegions : det.targetRegions,
      nightsHint,
      travelersHint,
      paceHint,
      budgetHint,
      transitHint,
      focusHint,
      monthHints: llmMonths.length > 0 ? llmMonths : det.monthHints,
      keywords: llmKeywords.length > 0 ? llmKeywords : det.keywords,
      fallbackReason: null,
    };

    if (LLM_INTENT_CACHE.size >= INTENT_CACHE_MAX_ENTRIES) {
      const oldestKey = LLM_INTENT_CACHE.keys().next().value;
      if (oldestKey !== undefined) {
        LLM_INTENT_CACHE.delete(oldestKey);
      }
    }
    LLM_INTENT_CACHE.set(cacheKey, {
      result: llmResult,
      expiresAtMs: Date.now() + INTENT_CACHE_TTL_MS,
    });
    return llmResult;
  } catch (err) {
    const msg = redactErrorSnippet(err instanceof Error ? err.message : 'unknown error');
    return parseDreamIntentDeterministic(
      prompt,
      `Lightweight LLM request failed (${msg || 'unknown error'}); fell back to deterministic parser.`,
    );
  }
}
