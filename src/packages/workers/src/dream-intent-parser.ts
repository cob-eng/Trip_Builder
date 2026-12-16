import { assertSafeHttpsBaseUrl, withDefaultTimeout } from './adapters/http-safety.js';
import type { FetchLike } from './adapters/duffel-flights.js';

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

export interface DreamIntentParserOptions {
  /** Gemini API key (defaults to process.env.GEMINI_API_KEY). Never hardcode! */
  readonly apiKey?: string | undefined;
  /** Explicit opt-in flag (defaults to process.env.DREAM_LLM_ENABLED === 'true'). */
  readonly llmEnabled?: boolean | undefined;
  /** Defaults to DREAM_LLM_MODEL or gemini-4-hydrogen (lightweight, fast, low-cost). */
  readonly model?: string | undefined;
  /** Defaults to https://generativelanguage.googleapis.com */
  readonly baseUrl?: string | undefined;
  readonly fetchFn?: FetchLike | undefined;
}

const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const DEFAULT_GEMINI_MODEL = process.env.DREAM_LLM_MODEL?.trim() || 'gemini-4-hydrogen';
const ALLOWED_LLM_HOSTS = ['generativelanguage.googleapis.com'] as const;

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

/**
 * Lightweight LLM Intent Parser (Gemini 2.5 Flash-Lite) with deterministic zero-key fallback.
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
  const model = (options.model ?? DEFAULT_GEMINI_MODEL).replace(/[^a-zA-Z0-9._-]/g, '');
  const fetchFn: FetchLike = options.fetchFn ?? fetch;

  const systemInstruction =
    'Extract structured travel intent from the user prompt as strict JSON. ' +
    'NEVER invent prices or flight numbers. Return ONLY JSON with keys: ' +
    'originHint (string|null), targetCities (string[]), targetRegions (string[]), ' +
    'nightsHint (integer 3..21 or null), travelersHint (integer 1..6 or null), ' +
    'paceHint ("fast_highlights"|"balanced"|"slow_deep"|null), ' +
    'budgetHint ("value"|"mid_sweet_spot"|"luxury"|null), ' +
    'transitHint ("low_friction"|"moderate"|"adventurous"|null), ' +
    'focusHint ("food_culture"|"coast_scenery"|"mixed_iconic"|null), ' +
    'monthHints (string[]), keywords (string[]).';

  try {
    const endpoint = `${baseUrl}/v1beta/models/${model}:generateContent`;
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt.slice(0, 1000) }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 16384,
          responseMimeType: 'application/json',
        },
      }),
      signal: withDefaultTimeout(undefined, 240_000),
    });

    if (!res.ok) {
      return parseDreamIntentDeterministic(
        prompt,
        `Lightweight LLM returned HTTP ${res.status}; fell back to deterministic parser.`,
      );
    }

    const body = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || undefined;
    if (!rawText) {
      return parseDreamIntentDeterministic(
        prompt,
        'Lightweight LLM returned empty content; fell back to deterministic parser.',
      );
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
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

    return {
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    return parseDreamIntentDeterministic(
      prompt,
      `Lightweight LLM request failed (${msg}); fell back to deterministic parser.`,
    );
  }
}
