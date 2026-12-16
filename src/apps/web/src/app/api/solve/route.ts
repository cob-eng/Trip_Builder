import { NextRequest, NextResponse } from 'next/server';
import {
  addDaysIso,
  computeExtensionMarginals,
  elicitUtilityConfig,
  evaluateHeldCardsSummary,
  solveDagDp,
  solveTripDP,
  TUNED_UTILITY_CONFIG,
  type ElicitationAnswers as SolverElicitationAnswers,
  type UserHeldCardInput,
  type UtilityConfig,
} from '@tripbuilder/solver';
import type {
  DreamElicitationAnswers,
  UserHeldCardSelection,
} from '@tripbuilder/ui';
import {
  isRefreshPausedFromEnv,
  parseDreamIntent,
} from '@tripbuilder/workers';
import { buildExplore110DynamicRoute } from '@/lib/explore110-route-builder';
import { checkRateLimit } from '@/lib/rate-limit';
import { SUMMER_2027_110_DESTINATIONS } from '@/lib/sample-data';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const parts = value.split('-').map(Number);
  const [y, m, d] = parts;
  if (y === undefined || m === undefined || d === undefined) return false;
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

function validateSolvePayload(
  body: unknown
): { ok: true; data: DreamElicitationAnswers } | { ok: false; error: string } {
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
  const endDate = isValidCalendarIsoDate(b.endDate)
    ? b.endDate
    : addDaysIso(startDate, 10);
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

  const adv =
    b.advancedMode && typeof b.advancedMode === 'object'
      ? (b.advancedMode as Record<string, unknown>)
      : undefined;

  return {
    ok: true,
    data: {
      dreamPrompt: b.dreamPrompt.trim(),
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
      advancedMode:
        adv && adv.enabled === true
          ? {
              enabled: true,
              lambda:
                typeof adv.lambda === 'number' && Number.isFinite(adv.lambda)
                  ? Math.min(200, Math.max(20, adv.lambda))
                  : 66,
              mu:
                typeof adv.mu === 'number' && Number.isFinite(adv.mu)
                  ? Math.min(400, Math.max(0, adv.mu))
                  : 241,
              B:
                typeof adv.B === 'number' && Number.isFinite(adv.B)
                  ? Math.min(3.0, Math.max(0.1, adv.B))
                  : 1.14,
            }
          : undefined,
    },
  };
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
  // Parse natural-language dreamPrompt via lightweight LLM (Gemini 2.5 Flash-Lite) when enabled,
  // or cleanly via the deterministic local parser when no key is set or disabled.
  const parsedIntent = await parseDreamIntent(answers.dreamPrompt);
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

  const config: UtilityConfig = answers.advancedMode?.enabled
    ? {
        ...elicited.config,
        lambdaUsdPerUtil: answers.advancedMode.lambda,
        hopPenaltyUsd: answers.advancedMode.mu,
        varietyB2: answers.advancedMode.B,
        frictionUsdPerHour: answers.timeValuePerHourUsd,
      }
    : {
        ...elicited.config,
        frictionUsdPerHour: answers.timeValuePerHourUsd,
      };

  // Build dynamic SolverGraph + TripSpec grounded in the real Explore 110 rows (110/94/1,526/17)
  // (falls back to canonical Lisbon-Athens June graph when no other cities/regions are requested).
  // Pace was already applied inside elicitUtilityConfig(); omit spec.pace so solveDagDp does not apply it twice.
  const { graph, spec, meta: routeMeta } = buildExplore110DynamicRoute(
    parsedIntent,
    answers,
    SUMMER_2027_110_DESTINATIONS
  );

  const dpResult = solveTripDP(spec, graph, {
    config,
    beamWidth: 120,
    topK: 4,
  });
  const ranked = dpResult.topItineraries;

  const marginalsReport = computeExtensionMarginals(spec, graph, config, {
    beamWidth: 100,
  });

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

  const cardRoutingSummary = evaluateHeldCardsSummary(
    answers.heldCards ?? [],
    {
      tripStartDate: answers.startDate,
      tripEndDate: answers.endDate,
      nights: answers.nights,
    }
  );

  return NextResponse.json({
    quarantinedModeled: true,
    truthDisclaimer:
      'All solver outputs use quarantined hand-set calibration priors (truthLabel: "estimate"). Never treat modeled totals as live checkout fares. Unverified and contingent card credits are never netted into headline totals.',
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
  });
}
