import { after, NextRequest, NextResponse } from 'next/server';
import {
  getSharedPool,
  upsertBookableFlightsBatch,
  upsertModeledFlightsBatch,
} from '@tripbuilder/db';
import {
  addDaysIso,
  computeExtensionMarginals,
  DEFAULT_UTILITY_V3_PARAMS,
  elicitUtilityConfig,
  evaluateHeldCardsSummary,
  solveDagDp,
  solveTripDP,
  solveTripParetoFrontierV3,
  TUNED_UTILITY_CONFIG,
  type CityNode,
  type CityProfileV3,
  type ElicitationAnswers as SolverElicitationAnswers,
  type HotelOptionV3,
  type SatiationCurve,
  type SolverGraph,
  type UserHeldCardInput,
  type UtilityConfig,
  type UtilityV3Params,
  type UtilityVersion,
} from '@tripbuilder/solver';
import {
  resolveStartingAirport,
  type DreamElicitationAnswers,
  type UserHeldCardSelection,
} from '@tripbuilder/ui';
import {
  isRefreshPausedFromEnv,
  parseDreamIntent,
} from '@tripbuilder/workers';
import { buildExplore110DynamicRoute } from '@/lib/explore110-route-builder';
import { buildLiveTripReport } from '@/lib/live-trip-report-builder';
import { checkRateLimit } from '@/lib/rate-limit';
import { SUMMER_2027_110_DESTINATIONS } from '@/lib/sample-data';
import { buildExploreCityProfileV3 } from '@/lib/v3-profile-builder';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const parts = value.split('-').map(Number);
  const [y, m, d] = parts;
  if (y === undefined || m === undefined || d === undefined) return false;
  if (y < 2025 || y > 2035) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const VALID_REWARD_KINDS = new Set([
  'transferable_points',
  'airline_miles',
  'hotel_credit',
  'free_night_cert',
] as const);

function sanitizeRewardsInput(raw: unknown): DreamElicitationAnswers['rewards'] {
  if (!Array.isArray(raw)) return [];
  const out: DreamElicitationAnswers['rewards'] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.programId !== 'string' || rec.programId.trim().length === 0) continue;
    const kind =
      typeof rec.kind === 'string' &&
      (VALID_REWARD_KINDS as Set<string>).has(rec.kind)
        ? (rec.kind as DreamElicitationAnswers['rewards'][number]['kind'])
        : 'transferable_points';
    const programName =
      typeof rec.programName === 'string' && rec.programName.trim().length > 0
        ? rec.programName.trim().slice(0, 80)
        : rec.programId.trim().slice(0, 80);
    const amountLabel =
      typeof rec.amountLabel === 'string'
        ? rec.amountLabel.trim().slice(0, 64)
        : '';
    out.push({
      programId: rec.programId.trim().slice(0, 64),
      programName,
      kind,
      amountLabel,
    });
  }
  return out;
}

function sanitizeHeldCardsInput(raw: unknown): UserHeldCardSelection[] {
  if (!Array.isArray(raw)) return [];
  const out: UserHeldCardSelection[] = [];
  for (const item of raw.slice(0, 15)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.cardId !== 'string' || rec.cardId.trim().length === 0) continue;
    const pts =
      typeof rec.pointsBalance === 'number' && Number.isFinite(rec.pointsBalance) && rec.pointsBalance >= 0
        ? Math.min(10_000_000, Math.round(rec.pointsBalance))
        : undefined;
    const anniv =
      typeof rec.anniversaryMonth === 'number' && Number.isInteger(rec.anniversaryMonth)
        ? Math.min(12, Math.max(1, rec.anniversaryMonth))
        : undefined;
    const enrolled = Array.isArray(rec.enrolledCreditNames)
      ? rec.enrolledCreditNames
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 80))
          .slice(0, 10)
      : undefined;
    out.push({
      cardId: rec.cardId.trim().slice(0, 80),
      held: rec.held !== false,
      ...(pts !== undefined ? { pointsBalance: pts } : {}),
      ...(anniv !== undefined ? { anniversaryMonth: anniv } : {}),
      ...(enrolled !== undefined ? { enrolledCreditNames: enrolled } : {}),
    });
  }
  return out;
}

interface SolveV3RequestOptions {
  readonly utilityVersion: UtilityVersion;
  readonly softBudgetCents?: number;
  readonly v3ParamOverrides?: Partial<UtilityV3Params>;
}

const VALID_SATIATION_CURVES = new Set<SatiationCurve>([
  'exponential',
  'mdcev_log',
  'weibull',
]);

function clampFinite(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.min(max, Math.max(min, value));
}

function sanitizeV3ParamOverrides(raw: unknown): Partial<UtilityV3Params> | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const r = raw as Record<string, unknown>;
  const out: Record<string, number | SatiationCurve> = {};

  const numericBounds: ReadonlyArray<readonly [keyof UtilityV3Params, number, number]> = [
    ['lambda', 20, 250],
    ['w_food', 0, 1],
    ['w_sights', 0, 1],
    ['w_beach', 0, 1],
    ['w_amenity', 0, 5],
    ['w_contrast', 0, 5],
    ['tauScale', 0.4, 2.5],
    ['weibullShape', 0.6, 3.0],
    ['breakfastValPerNight', 0, 150],
    ['lateCheckoutVal', 0, 200],
    ['loungeValPerNight', 0, 250],
    ['stayCreditCap', 0, 500],
    ['kappa', 0, 0.01],
    ['varietyB2', 0, 5],
    ['varietyDecay', 0.1, 0.95],
    ['anchorDepthWeight', 0, 5],
    ['routePriorWeight', 0, 5],
  ];

  for (const [key, min, max] of numericBounds) {
    const val = clampFinite(r[key], min, max);
    if (val !== undefined) {
      out[key] = val;
    }
  }

  if (
    typeof r.satiationCurve === 'string' &&
    VALID_SATIATION_CURVES.has(r.satiationCurve as SatiationCurve)
  ) {
    out.satiationCurve = r.satiationCurve as SatiationCurve;
  }

  return Object.keys(out).length > 0 ? (out as Partial<UtilityV3Params>) : undefined;
}

function validateSolvePayload(
  body: unknown
):
  | { ok: true; data: DreamElicitationAnswers; v3Options: SolveV3RequestOptions }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.dreamPrompt !== 'string' || b.dreamPrompt.trim().length < 2) {
    return { ok: false, error: 'dreamPrompt must be a non-empty string.' };
  }
  if (b.dreamPrompt.length > 1000) {
    return { ok: false, error: 'dreamPrompt exceeds 1000 characters.' };
  }
  const startDate = isValidCalendarIsoDate(b.startDate)
    ? b.startDate
    : '2027-06-03';
  const candidateEnd = isValidCalendarIsoDate(b.endDate)
    ? b.endDate
    : addDaysIso(startDate, 10);
  const endDate =
    candidateEnd > startDate ? candidateEnd : addDaysIso(startDate, 10);
  const nights =
    typeof b.nights === 'number' && Number.isInteger(b.nights)
      ? Math.min(21, Math.max(7, b.nights))
      : 10;
  const travelers =
    typeof b.travelers === 'number' && Number.isInteger(b.travelers)
      ? Math.min(6, Math.max(1, b.travelers))
      : 2;
  const checkedBags =
    typeof b.checkedBags === 'number' && Number.isInteger(b.checkedBags)
      ? Math.min(8, Math.max(0, b.checkedBags))
      : 1;
  const timeValuePerHourUsd =
    typeof b.timeValuePerHourUsd === 'number' &&
    Number.isFinite(b.timeValuePerHourUsd)
      ? Math.min(300, Math.max(0, b.timeValuePerHourUsd))
      : 34;

  const paceDepth =
    b.paceDepth === 'fast_highlights' ||
    b.paceDepth === 'balanced' ||
    b.paceDepth === 'slow_deep'
      ? b.paceDepth
      : 'balanced';
  const comfortBudget =
    b.comfortBudget === 'value' ||
    b.comfortBudget === 'mid_sweet_spot' ||
    b.comfortBudget === 'luxury'
      ? b.comfortBudget
      : 'mid_sweet_spot';
  const transitTolerance =
    b.transitTolerance === 'low_friction' ||
    b.transitTolerance === 'moderate' ||
    b.transitTolerance === 'adventurous'
      ? b.transitTolerance
      : 'moderate';
  const experienceFocus =
    b.experienceFocus === 'food_culture' ||
    b.experienceFocus === 'coast_scenery' ||
    b.experienceFocus === 'mixed_iconic'
      ? b.experienceFocus
      : 'mixed_iconic';
  const dateFlexibility =
    b.dateFlexibility === 'fixed' ||
    b.dateFlexibility === 'plus_minus_3d' ||
    b.dateFlexibility === 'month_window'
      ? b.dateFlexibility
      : 'plus_minus_3d';

  const utilityVersion: UtilityVersion = b.utilityVersion === 'v3' ? 'v3' : 'v2';
  const homeRaw =
    typeof b.homeAirport === 'string' ? b.homeAirport.trim().slice(0, 80) : '';
  const resolvedHome = homeRaw.length > 0 ? resolveStartingAirport(homeRaw) : null;
  if (homeRaw.length > 0 && !resolvedHome) {
    return {
      ok: false,
      error:
        'Unrecognized homeAirport. Choose a supported city/airport or enter a 3-letter IATA code.',
    };
  }
  const homeAirport = resolvedHome?.iata;
  const softBudgetCents =
    typeof b.softBudgetCents === 'number' &&
    Number.isFinite(b.softBudgetCents) &&
    b.softBudgetCents > 0
      ? Math.min(50_000_000, Math.max(50_000, Math.round(b.softBudgetCents)))
      : undefined;
  const v3ParamOverrides = sanitizeV3ParamOverrides(b.v3ParamOverrides);

  return {
    ok: true,
    data: {
      dreamPrompt: b.dreamPrompt.trim(),
      ...(homeAirport ? { homeAirport } : {}),
      startDate,
      endDate,
      nights,
      travelers,
      checkedBags,
      timeValuePerHourUsd,
      paceDepth,
      comfortBudget,
      transitTolerance,
      experienceFocus,
      dateFlexibility,
      rewards: sanitizeRewardsInput(b.rewards),
      heldCards: sanitizeHeldCardsInput(b.heldCards),
    },
    v3Options: {
      utilityVersion,
      ...(softBudgetCents !== undefined ? { softBudgetCents } : {}),
      ...(v3ParamOverrides !== undefined ? { v3ParamOverrides } : {}),
    },
  };
}

function buildCityProfileV3(city: CityNode): CityProfileV3 {
  return buildExploreCityProfileV3(city);
}

function buildV3EnrichedGraph(baseGraph: SolverGraph): SolverGraph {
  const citiesWithV3: readonly CityNode[] = baseGraph.cities.map((city) => ({
    ...city,
    v3Profile: buildCityProfileV3(city),
  }));

  return {
    cities: citiesWithV3,
    getHotelPrice(cityId: string, date: string): number | undefined {
      return baseGraph.getHotelPrice(cityId, date);
    },
    getArc(fromId: string, toId: string, date: string) {
      return baseGraph.getArc(fromId, toId, date);
    },
    getGatewayCost(
      entryCityId: string,
      exitCityId: string,
      startDate: string,
      endDate: string
    ): number | undefined {
      return baseGraph.getGatewayCost(entryCityId, exitCityId, startDate, endDate);
    },
    getHotelOptionsV3(
      cityId: string,
      checkInDate: string,
      checkOutDate: string
    ): readonly HotelOptionV3[] | undefined {
      if (baseGraph.getHotelOptionsV3 !== undefined) {
        const existing = baseGraph.getHotelOptionsV3(cityId, checkInDate, checkOutDate);
        if (existing !== undefined && existing.length > 0) {
          return existing;
        }
      }
      let baseStayUsd = 0;
      let cursor = checkInDate;
      let guard = 0;
      while (cursor < checkOutDate && guard < 35) {
        const nightUsd = baseGraph.getHotelPrice(cityId, cursor);
        if (nightUsd === undefined || !Number.isFinite(nightUsd)) {
          return undefined;
        }
        baseStayUsd += nightUsd;
        cursor = addDaysIso(cursor, 1);
        guard += 1;
      }
      if (guard === 0) {
        return undefined;
      }
      const baseCents = Math.max(100, Math.round(baseStayUsd * 100));
      // Strictly BookableMoney cash totals: perks & verified credits are NEVER subtracted from totalCents
      return [
        {
          propertyKey: `${cityId}:value_3star`,
          tierBand: '3_star',
          qualityScore: 5.0,
          totalCents: baseCents,
          payAtPropertyCents: 0,
          isPrepaid: true,
          freeBreakfast: false,
          lateCheckout: false,
          loungeAccess: false,
          verifiedCreditCents: 0,
          cardProgramTags: [],
        },
        {
          propertyKey: `${cityId}:boutique_4star`,
          tierBand: '4_star',
          qualityScore: 7.4,
          totalCents: Math.round(baseCents * 1.38),
          payAtPropertyCents: 0,
          isPrepaid: true,
          freeBreakfast: true,
          lateCheckout: false,
          loungeAccess: false,
          verifiedCreditCents: 0,
          cardProgramTags: ['chase_edit'],
        },
        {
          propertyKey: `${cityId}:luxury_5star`,
          tierBand: '5_star',
          qualityScore: 9.1,
          totalCents: Math.round(baseCents * 2.05),
          payAtPropertyCents: Math.round(baseCents * 2.05),
          isPrepaid: false,
          freeBreakfast: true,
          lateCheckout: true,
          loungeAccess: true,
          verifiedCreditCents: 10_000,
          cardProgramTags: ['amex_fhr', 'chase_edit'],
        },
      ];
    },
  };
}

function deriveV3Params(
  answers: DreamElicitationAnswers,
  overrides?: Partial<UtilityV3Params>
): UtilityV3Params {
  const lambdaBase =
    answers.comfortBudget === 'luxury'
      ? 85.0
      : answers.comfortBudget === 'value'
        ? 50.0
        : DEFAULT_UTILITY_V3_PARAMS.lambda;
  const amenityBase =
    answers.comfortBudget === 'luxury'
      ? 1.55
      : answers.comfortBudget === 'value'
        ? 0.65
        : DEFAULT_UTILITY_V3_PARAMS.w_amenity;
  const tauScaleBase =
    answers.paceDepth === 'slow_deep'
      ? 1.25
      : answers.paceDepth === 'fast_highlights'
        ? 0.8
        : DEFAULT_UTILITY_V3_PARAMS.tauScale;
  const streamWeights =
    answers.experienceFocus === 'food_culture'
      ? { w_food: 0.55, w_sights: 0.35, w_beach: 0.10 }
      : answers.experienceFocus === 'coast_scenery'
        ? { w_food: 0.30, w_sights: 0.30, w_beach: 0.40 }
        : {
            w_food: DEFAULT_UTILITY_V3_PARAMS.w_food,
            w_sights: DEFAULT_UTILITY_V3_PARAMS.w_sights,
            w_beach: DEFAULT_UTILITY_V3_PARAMS.w_beach,
          };

  const merged: UtilityV3Params = {
    ...DEFAULT_UTILITY_V3_PARAMS,
    lambda: lambdaBase,
    w_amenity: amenityBase,
    tauScale: tauScaleBase,
    ...streamWeights,
    ...overrides,
  };
  const weightSum = merged.w_food + merged.w_sights + merged.w_beach;
  if (weightSum > 0 && Math.abs(weightSum - 1) > 1e-6) {
    return {
      ...merged,
      w_food: merged.w_food / weightSum,
      w_sights: merged.w_sights / weightSum,
      w_beach: merged.w_beach / weightSum,
    };
  }
  return merged;
}

function mapToSolverElicitation(
  answers: DreamElicitationAnswers
): SolverElicitationAnswers {
  return {
    moneyVsCity:
      answers.comfortBudget === 'value'
        ? 'save_money'
        : answers.comfortBudget === 'luxury'
          ? 'add_city'
          : 'balanced',
    pace:
      answers.paceDepth === 'slow_deep'
        ? 'slow'
        : answers.paceDepth === 'fast_highlights'
          ? 'fast'
          : 'balanced',
    smallTownVsBigCity:
      answers.paceDepth === 'slow_deep'
        ? 'big_city_depth'
        : answers.paceDepth === 'fast_highlights'
          ? 'more_small_towns'
          : 'balanced',
    transitDrain:
      answers.transitTolerance === 'low_friction'
        ? 'high'
        : answers.transitTolerance === 'adventurous'
          ? 'low'
          : 'moderate',
    classicVsSurprise:
      answers.experienceFocus === 'mixed_iconic'
        ? 'classic'
        : answers.experienceFocus === 'coast_scenery'
          ? 'off_beaten_path'
          : 'balanced',
  };
}

/**
 * POST /api/solve
 * Validates TripSpec + ElicitationAnswers, invokes @tripbuilder/solver,
 * returns Pareto frontier (top 3-4 with Classic/Reveal tags), marginals,
 * explicit give-ups, "Worth deciding" items, and quarantined modeled disclaimer.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const tRouteStart = performance.now();
  const rl = checkRateLimit(req, {
    keyPrefix: 'api:solve',
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded. Please retry shortly.',
        retryAfterSec: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSec) },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Malformed JSON payload.' },
      { status: 400 }
    );
  }

  const parsed = validateSolvePayload(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const answers = parsed.data;
  const v3Options = parsed.v3Options;
  // Parse natural-language dreamPrompt via lightweight LLM (cached 10m per prompt) when enabled,
  // or cleanly via the deterministic local parser when no key is set or disabled.
  const tIntentStart = performance.now();
  const rawParsedIntent = await parseDreamIntent(answers.dreamPrompt);
  const intentParseMs = Math.round(performance.now() - tIntentStart);
  const normalizedPromptOrigin = rawParsedIntent.originHint
    ? resolveStartingAirport(rawParsedIntent.originHint)?.iata ?? rawParsedIntent.originHint
    : null;
  const parsedIntent = answers.homeAirport
    ? { ...rawParsedIntent, originHint: answers.homeAirport }
    : normalizedPromptOrigin !== rawParsedIntent.originHint
      ? { ...rawParsedIntent, originHint: normalizedPromptOrigin }
      : rawParsedIntent;
  const refreshPaused = isRefreshPausedFromEnv();
  const providerStatus = {
    refreshPaused,
    intentParser: parsedIntent.parserMode,
    duffelFlights: process.env.DUFFEL_API_KEY ? (refreshPaused ? 'configured_paused' : 'ready') : 'needs_key',
    liteApiHotels: process.env.LITEAPI_API_KEY ? (refreshPaused ? 'configured_paused' : 'ready') : 'needs_key',
    travelpayoutsRadar: process.env.TRAVELPAYOUTS_API_TOKEN ? (refreshPaused ? 'configured_paused' : 'ready') : 'needs_key',
    ticketmasterEvents: process.env.TICKETMASTER_API_KEY ? (refreshPaused ? 'configured_paused' : 'ready') : 'needs_key',
    allowlistDealScout: refreshPaused ? 'configured_paused' : 'ready',
  };

  const solverElicitation = mapToSolverElicitation(answers);
  const elicited = elicitUtilityConfig(solverElicitation, TUNED_UTILITY_CONFIG);

  const config: UtilityConfig = {
    ...elicited.config,
    frictionUsdPerHour: answers.timeValuePerHourUsd,
  };

  // Build dynamic SolverGraph + TripSpec grounded in the real Explore 110 rows (110/94/1,526/17)
  // (falls back to canonical Lisbon-Athens June graph when no other cities/regions are requested).
  // Pace was already applied inside elicitUtilityConfig(); omit spec.pace so solveDagDp does not apply it twice.
  const tSolverStart = performance.now();
  const { graph, spec, meta: routeMeta } = buildExplore110DynamicRoute(
    parsedIntent,
    answers,
    SUMMER_2027_110_DESTINATIONS
  );

  // Run Utility v3 path directly without repeating the redundant v2 marginals / 5-day sweep
  if (v3Options.utilityVersion === 'v3') {
    const v3Graph = buildV3EnrichedGraph(graph);
    const v3Params = deriveV3Params(answers, v3Options.v3ParamOverrides);
    const paretoV3Result = solveTripParetoFrontierV3(spec, v3Graph, {
      utilityVersion: 'v3',
      utilityV3Params: v3Params,
      ...(v3Options.softBudgetCents !== undefined
        ? { softBudgetCents: v3Options.softBudgetCents }
        : {}),
      beamWidth: 80,
      maxResults: 5,
    });
    const budgetOptimalV3 = paretoV3Result.budgetOptimal ?? paretoV3Result.frontier[0] ?? null;
    if (!budgetOptimalV3) {
      return NextResponse.json(
        {
          error:
            'No feasible itinerary matched those constraints. Try adjusting nights or selected cities.',
        },
        { status: 422 },
      );
    }

    const solverMs = Math.round(performance.now() - tSolverStart);
    const serializeParetoPoint = (
      pt: (typeof paretoV3Result.frontier)[number]
    ) => ({
      alpha: pt.alpha,
      totalCashCostCents: pt.totalCostCents,
      modeledTotalUsd: Math.round(pt.totalCostCents / 100),
      enjoymentUtils: Number(pt.enjoymentUtils.toFixed(2)),
      netUtilityDollars: Number(pt.netUtilityDollars.toFixed(2)),
      curvedUtilityDollars: Number(
        (pt.curvedUtilityDollars ?? pt.netUtilityDollars).toFixed(2)
      ),
      stops: pt.itinerary.stops.map((s) => ({
        cityId: s.cityId,
        city: s.cityName,
        nights: s.nights,
        hotelCashCostUsd: s.hotelCostUsd,
        selectedHotelKey: s.selectedHotelKey ?? null,
      })),
      breakdown: pt.breakdown,
      truthLabel: 'estimate' as const,
      quarantinedNote:
        'Modeled Utility v3 estimate — perks & credits are evaluated in utility only and never netted into BookableMoney cash totals.',
    });

    const baselineCostV3 = Math.round(budgetOptimalV3.totalCostCents / 100);
    const establishedSet = new Set(
      (spec.establishedRoutes ?? []).map((r) => r.join('->'))
    );
    const paretoFrontier = paretoV3Result.frontier.slice(0, 4).map((pt, idx) => {
      const sig = pt.itinerary.stops.map((s) => s.cityId).join('->');
      return {
        id: `pareto-${idx + 1}`,
        label:
          idx === 0
            ? 'Best Overall Value (v3)'
            : `Pareto Option ${idx + 1} (α=${pt.alpha})`,
        routeTag: (establishedSet.has(sig) ? 'Classic' : 'Reveal') as
          | 'Classic'
          | 'Reveal',
        stops: pt.itinerary.stops.map((s) => ({ city: s.cityName, nights: s.nights })),
        modeledTotalUsd: Math.round(pt.totalCostCents / 100),
        utilityScore: Math.round(pt.netUtilityDollars),
        giveUp: paretoV3Result.tradeOffs[idx] ?? 'Balanced cost-vs-enjoyment frontier point.',
        marginalUsd: Math.round(pt.totalCostCents / 100) - baselineCostV3,
        truthLabel: 'estimate' as const,
        quarantinedNote:
          'Modeled Utility v3 estimate — quarantined out of verified checkout totals.',
      };
    });

    const topDateRanges = [0].map((offset, idx) => {
      const dt = addDaysIso(answers.startDate, offset);
      const endDt = addDaysIso(dt, answers.nights);
      const weekday = new Date(`${dt}T00:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      return {
        id: `dr-${idx}`,
        startDate: dt,
        endDate: endDt,
        label: `${weekday} ${dt} → ${endDt}`,
        modeledDeltaUsd: 0,
        weekdayNote: `${weekday} departure`,
      };
    });

    const extensionScout = routeMeta.extensionCandidates.map((cityName, idx) => {
      const matchingFrontierPt = paretoV3Result.frontier.find((pt) =>
        pt.itinerary.stops.some((s) => s.cityName === cityName),
      );
      const deltaUsd = matchingFrontierPt
        ? Math.round(matchingFrontierPt.totalCostCents / 100) - baselineCostV3
        : 0;
      return {
        id: `ext-v3-${idx}`,
        city: cityName,
        transitLabel: 'Available extension candidate',
        giveUp: matchingFrontierPt
          ? `Included in Pareto α=${matchingFrontierPt.alpha} frontier option`
          : 'Pareto extension candidate — compare cost vs. enjoyment in v3 frontier.',
        modeledMarginalUsd: deltaUsd,
        truthLabel: 'estimate' as const,
      };
    });

    const cardRoutingSummary = evaluateHeldCardsSummary(
      answers.heldCards ?? [],
      {
        tripStartDate: answers.startDate,
        tripEndDate: answers.endDate,
        nights: answers.nights,
      }
    );

    const {
      tripReport,
      dataFreshness,
      timingMs: reportTimingMs,
      pendingFlightCacheWrites,
    } = await buildLiveTripReport({
      answers,
      parsedIntent,
      stops: budgetOptimalV3.itinerary.stops.map((s) => ({
        cityId: s.cityId,
        cityName: s.cityName,
        nights: s.nights,
        isAnchor: s.isAnchor,
      })),
      paretoOptions: paretoFrontier,
      topDateRanges,
      extensionCandidates: extensionScout,
      cardRoutingSummary,
    });

    if (
      process.env['DATABASE_URL']?.trim() &&
      (pendingFlightCacheWrites.bookable.length > 0 || pendingFlightCacheWrites.modeled.length > 0)
    ) {
      after(async () => {
        try {
          const pool = getSharedPool({ max: 2, connectionTimeoutMillis: 3_000, queryTimeoutMs: 5_000 });
          if (pendingFlightCacheWrites.bookable.length > 0) {
            await upsertBookableFlightsBatch(pool, [...pendingFlightCacheWrites.bookable], {
              bestEffort: true,
            });
          }
          if (pendingFlightCacheWrites.modeled.length > 0) {
            await upsertModeledFlightsBatch(pool, [...pendingFlightCacheWrites.modeled], {
              bestEffort: true,
            });
          }
        } catch {
          // Best-effort write-through cache
        }
      });
    }

    return NextResponse.json({
      quarantinedModeled: true,
      hasVerifiedQuotes: dataFreshness.liveCount + dataFreshness.cachedCount > 0,
      utilityVersion: 'v3' as const,
      truthDisclaimer:
        'All solver outputs use quarantined calibration priors (truthLabel: "estimate"). Never treat modeled totals as live checkout fares. Hotel perks and contingent card credits are NEVER netted into BookableMoney cash totals.',
      parsedIntent,
      providerStatus,
      routeMeta,
      cardRoutingSummary,
      preferenceSummary: elicited.summary,
      derivedParams: {
        lambda: config.lambdaUsdPerUtil,
        mu: config.hopPenaltyUsd,
        B: config.varietyB2,
        anchorDepthWeight: config.anchorDepthWeight,
        doorHourUsd: config.frictionUsdPerHour,
      },
      utilityV3Params: v3Params,
      ...(v3Options.softBudgetCents !== undefined
        ? { softBudgetCents: v3Options.softBudgetCents }
        : {}),
      utilityV3Breakdown: budgetOptimalV3.breakdown,
      paretoFrontierV3: {
        frontier: paretoV3Result.frontier.map(serializeParetoPoint),
        budgetOptimal: serializeParetoPoint(budgetOptimalV3),
        tradeOffs: paretoV3Result.tradeOffs,
        evaluatedAlphas: paretoV3Result.evaluatedAlphas,
      },
      worthDeciding: [] as Array<{
        question: string;
        marginalCostUsd: number;
        marginalValueUsd: number;
        giveUp: string;
      }>,
      topDateRanges,
      paretoFrontier,
      extensionScout,
      tripReport,
      dataFreshness,
      timingMs: {
        totalMs: Math.round(performance.now() - tRouteStart),
        intentParseMs,
        solverMs,
        dbCacheReadMs: reportTimingMs.dbCacheReadMs,
        flightLookupMs: reportTimingMs.flightLookupMs,
        liveApiMs: reportTimingMs.liveApiMs,
        reportBuildMs: reportTimingMs.reportBuildMs,
      },
    });
  }

  let ranked: ReturnType<typeof solveTripDP>['topItineraries'];
  let marginalsReport: ReturnType<typeof computeExtensionMarginals>;
  try {
    const dpResult = solveTripDP(spec, graph, {
      config,
      beamWidth: 120,
      topK: 4,
    });
    ranked = dpResult.topItineraries;
    if (ranked.length === 0) {
      return NextResponse.json(
        {
          error:
            'No feasible itinerary matched those constraints. Try adjusting nights or selected cities.',
        },
        { status: 422 },
      );
    }

    marginalsReport = computeExtensionMarginals(spec, graph, config, {
      beamWidth: 100,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Solver constraint mismatch';
    if (msg.toLowerCase().includes('no feasible')) {
      console.warn('[api/solve] Infeasible constraints:', msg);
      return NextResponse.json(
        {
          error:
            'Could not find a feasible itinerary for those dates and night count. Try adjusting nights or cities.',
        },
        { status: 422 },
      );
    }
    console.error('[api/solve] Unexpected solver error:', err);
    throw err;
  }

  const baselineCost = marginalsReport.baseline.totalCostUsd;
  const baselineNightsByCity = new Map(
    marginalsReport.baseline.stops.map((s) => [s.cityId, s.nights])
  );

  // Sample 5 nearby weekdays so Tuesday bias never hides better departure dates
  const candidateOffsets = [-2, -1, 0, 1, 2];
  const topDateRanges = candidateOffsets.map((offset, idx) => {
    const dt = addDaysIso(answers.startDate, offset);
    const endDt = addDaysIso(dt, answers.nights);
    const datedTop = solveDagDp({ ...spec, startDate: dt }, graph, {
      config,
      beamWidth: 60,
      maxResults: 1,
    })[0];
    const delta = datedTop
      ? Math.round(datedTop.totalCostUsd - baselineCost)
      : 0;
    const weekday = new Date(`${dt}T00:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'short',
      timeZone: 'UTC',
    });
    return {
      id: `dr-${idx}`,
      startDate: dt,
      endDate: endDt,
      label: `${weekday} ${dt} → ${endDt}`,
      modeledDeltaUsd: delta,
      weekdayNote: `${weekday} departure`,
    };
  });

  const paretoFrontier = ranked.slice(0, 4).map((sol, idx) => {
    const extStop = sol.stops.find((s) => !s.isAnchor);
    const marginalMatch = extStop
      ? marginalsReport.marginals.find(
          (m) => m.extensionCityId === extStop.cityId
        )
      : undefined;

    const shifts: string[] = [];
    for (const s of sol.stops) {
      const baseN = baselineNightsByCity.get(s.cityId) ?? 0;
      if (s.nights < baseN) {
        shifts.push(`takes ${baseN - s.nights}n from ${s.cityName} (${baseN}→${s.nights})`);
      }
    }

    const tag: 'Classic' | 'Reveal' =
      sol.divergence.kind === 'classic_match' ? 'Classic' : 'Reveal';

    return {
      id: `pareto-${idx + 1}`,
      label:
        idx === 0
          ? 'Best Overall Value'
          : sol.labels.includes('cheapest')
            ? 'Lowest Modeled Spend'
            : sol.labels.includes('fewest_hops')
              ? 'Fewest Hops'
              : `Pareto Option ${idx + 1}`,
      routeTag: tag,
      stops: sol.stops.map((s) => ({ city: s.cityName, nights: s.nights })),
      modeledTotalUsd: Math.round(sol.totalCostUsd),
      utilityScore: Math.round(sol.valueUsd),
      giveUp:
        marginalMatch && marginalMatch.giveUps.length > 0
          ? marginalMatch.giveUps.map((g) => g.description).join('; ')
          : shifts.length > 0
            ? shifts.join('; ')
            : 'Keeps anchors at full depth; skips extra side-stop variety.',
      marginalUsd: marginalMatch
        ? Math.round(marginalMatch.marginalCostUsd)
        : Math.round(sol.totalCostUsd - baselineCost),
      truthLabel: 'estimate' as const,
      quarantinedNote:
        'Modeled prior estimate from @tripbuilder/solver — quarantined out of verified checkout totals.',
    };
  });

  const extensionScout = marginalsReport.marginals.map((m) => ({
    id: `ext-${m.extensionCityId}`,
    city: m.extensionCityName,
    transitLabel: `+${m.marginalDoorHours}h door-to-door vs baseline`,
    giveUp:
      m.giveUps.length > 0
        ? m.giveUps.map((g) => g.description).join('; ')
        : 'Re-balances trip nights cleanly',
    modeledMarginalUsd: Math.round(m.marginalCostUsd),
    truthLabel: 'estimate' as const,
  }));

  const worthDeciding = marginalsReport.marginals.slice(0, 3).map((m) => ({
    question: `Add ${m.extensionCityName}?`,
    marginalCostUsd: Math.round(m.marginalCostUsd),
    marginalValueUsd: Math.round(m.marginalValueUsd),
    giveUp:
      m.giveUps.length > 0
        ? m.giveUps.map((g) => g.description).join('; ')
        : 'Adds transit time',
  }));

  const solverMs = Math.round(performance.now() - tSolverStart);

  const cardRoutingSummary = evaluateHeldCardsSummary(
    answers.heldCards ?? [],
    {
      tripStartDate: answers.startDate,
      tripEndDate: answers.endDate,
      nights: answers.nights,
    }
  );

  // Build full Sample-Trip-Report-style RobbieTripModel grounded in Neon Postgres / live / verified cached observations
  const topSolution = ranked[0] ?? marginalsReport.baseline;
  const {
    tripReport,
    dataFreshness,
    timingMs: reportTimingMs,
    pendingFlightCacheWrites,
  } = await buildLiveTripReport({
    answers,
    parsedIntent,
    stops: topSolution.stops.map((s) => ({
      cityId: s.cityId,
      cityName: s.cityName,
      nights: s.nights,
      isAnchor: s.isAnchor,
    })),
    paretoOptions: paretoFrontier,
    topDateRanges,
    extensionCandidates: extensionScout,
    cardRoutingSummary,
  });

  if (
    process.env['DATABASE_URL']?.trim() &&
    (pendingFlightCacheWrites.bookable.length > 0 || pendingFlightCacheWrites.modeled.length > 0)
  ) {
    after(async () => {
      try {
        const pool = getSharedPool({ max: 2, connectionTimeoutMillis: 3_000, queryTimeoutMs: 5_000 });
        if (pendingFlightCacheWrites.bookable.length > 0) {
          await upsertBookableFlightsBatch(pool, [...pendingFlightCacheWrites.bookable], {
            bestEffort: true,
          });
        }
        if (pendingFlightCacheWrites.modeled.length > 0) {
          await upsertModeledFlightsBatch(pool, [...pendingFlightCacheWrites.modeled], {
            bestEffort: true,
          });
        }
      } catch {
        // Best-effort write-through cache
      }
    });
  }

  return NextResponse.json({
    quarantinedModeled: true,
    hasVerifiedQuotes: dataFreshness.liveCount + dataFreshness.cachedCount > 0,
    utilityVersion: 'v2' as const,
    truthDisclaimer:
      'Verified live & cached quotes sum into the trip report ledger; solver shape alternatives and unpriced gaps remain quarantined out of verified totals.',
    parsedIntent,
    providerStatus,
    routeMeta,
    cardRoutingSummary,
    preferenceSummary: elicited.summary,
    derivedParams: {
      lambda: config.lambdaUsdPerUtil,
      mu: config.hopPenaltyUsd,
      B: config.varietyB2,
      anchorDepthWeight: config.anchorDepthWeight,
      doorHourUsd: config.frictionUsdPerHour,
    },
    worthDeciding,
    topDateRanges,
    paretoFrontier,
    extensionScout,
    tripReport,
    dataFreshness,
    timingMs: {
      totalMs: Math.round(performance.now() - tRouteStart),
      intentParseMs,
      solverMs,
      dbCacheReadMs: reportTimingMs.dbCacheReadMs,
      flightLookupMs: reportTimingMs.flightLookupMs,
      liveApiMs: reportTimingMs.liveApiMs,
      reportBuildMs: reportTimingMs.reportBuildMs,
    },
  });
}
