'use client';

import React, { useMemo, useRef, useState } from 'react';
import type {
  CardCatalogOption,
  DreamElicitationAnswers,
  DreamRewardInput,
  RobbieTripModel,
  UserHeldCardSelection,
} from '../types.js';
import { formatSignedUsd, formatUsd } from '../exporters/csv-export.js';
import { decodePlanCode, encodePlanCode } from '../exporters/plan-code.js';
import { RobbieTripView } from './RobbieTripView.js';
import {
  formatStartingAirportLabel,
  resolveStartingAirport,
  searchStartingAirports,
} from '../airports.js';

export interface ParetoCandidateView {
  id: string;
  label: string;
  routeTag?: 'Classic' | 'Reveal' | undefined;
  stops: Array<{ city: string; nights: number }>;
  modeledTotalUsd: number;
  utilityScore: number;
  giveUp: string;
  marginalUsd: number;
  truthLabel: 'estimate';
  quarantinedNote: string;
}

export interface WorthDecidingItem {
  question: string;
  marginalCostUsd: number;
  marginalValueUsd: number;
  giveUp: string;
}

export interface TopDateRangeView {
  id: string;
  startDate: string;
  endDate: string;
  label: string;
  modeledDeltaUsd: number;
  weekdayNote: string;
}

export interface ExtensionScoutSuggestion {
  id: string;
  city: string;
  transitLabel: string;
  giveUp: string;
  modeledMarginalUsd: number | null;
  truthLabel: 'estimate' | 'gap';
}

export interface DataFreshnessView {
  source: 'database' | 'bundled_cache';
  liveCount: number;
  cachedCount: number;
  gapCount: number;
  refreshPaused: boolean;
  checkedAt: string;
  note: string;
}

export interface SolveResponseView {
  quarantinedModeled: boolean;
  truthDisclaimer: string;
  derivedParams: { lambda: number; mu: number; B: number; doorHourUsd: number };
  worthDeciding?: WorthDecidingItem[] | undefined;
  topDateRanges: TopDateRangeView[];
  paretoFrontier: ParetoCandidateView[];
  extensionScout: ExtensionScoutSuggestion[];
  tripReport?: RobbieTripModel | undefined;
  dataFreshness?: DataFreshnessView | undefined;
  timingMs?: {
    totalMs: number;
    intentParseMs: number;
    solverMs: number;
    dbCacheReadMs: number;
    flightLookupMs: number;
    liveApiMs: number;
    reportBuildMs: number;
  } | undefined;
}

export interface DreamFlowWizardProps {
  onSolve?: ((answers: DreamElicitationAnswers) => Promise<SolveResponseView>) | undefined;
  cardCatalog?: readonly CardCatalogOption[] | undefined;
  showDevDisclaimers?: boolean | undefined;
}

interface DreamFieldErrors {
  dreamPrompt?: string | undefined;
  homeAirport?: string | undefined;
  dates?: string | undefined;
  travelers?: string | undefined;
  timeValue?: string | undefined;
}

function addDaysIsoClient(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDaysIsoClient(startIso: string, endIso: string): number | null {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return Math.round((e - s) / 86_400_000);
}

const REWARD_PROGRAM_CATALOG: Array<{
  programId: string;
  programName: string;
  kind: DreamRewardInput['kind'];
  placeholderAmount: string;
}> = [
  {
    programId: 'transferable-ur',
    programName: 'Transferable Bank Points (Chase-style)',
    kind: 'transferable_points',
    placeholderAmount: 'e.g. 80,000 pts',
  },
  {
    programId: 'transferable-mr',
    programName: 'Transferable Bank Points (Amex-style)',
    kind: 'transferable_points',
    placeholderAmount: 'e.g. 60,000 pts',
  },
  {
    programId: 'transferable-c1',
    programName: 'Transferable Travel Miles (Capital One-style)',
    kind: 'transferable_points',
    placeholderAmount: 'e.g. 50,000 miles',
  },
  {
    programId: 'hotel-collection-credit',
    programName: 'Annual Hotel Collection Credit (2+ night rule)',
    kind: 'hotel_credit',
    placeholderAmount: 'e.g. $250 credit',
  },
  {
    programId: 'airline-miles-star',
    programName: 'Alliance Airline Miles (Star / oneworld / SkyTeam)',
    kind: 'airline_miles',
    placeholderAmount: 'e.g. 75,000 miles',
  },
  {
    programId: 'free-night-cert',
    programName: 'Hotel Free-Night Certificate (capped category)',
    kind: 'free_night_cert',
    placeholderAmount: 'e.g. 1 night up to 50k',
  },
];

export function mapElicitationToUtilityParams(
  answers: DreamElicitationAnswers
): { lambda: number; mu: number; B: number } {
  const lambda =
    answers.comfortBudget === 'luxury'
      ? 145
      : answers.comfortBudget === 'mid_sweet_spot'
        ? 110
        : 78;
  const mu =
    answers.paceDepth === 'slow_deep'
      ? 0.28
      : answers.paceDepth === 'balanced'
        ? 0.22
        : 0.16;
  const B =
    answers.transitTolerance === 'low_friction'
      ? 120
      : answers.transitTolerance === 'moderate'
        ? 85
        : 55;
  return { lambda, mu, B };
}

export function DreamFlowWizard({
  onSolve,
  cardCatalog = [],
  showDevDisclaimers,
}: DreamFlowWizardProps): React.JSX.Element {
  const showDev =
    showDevDisclaimers ??
    (process.env.NEXT_PUBLIC_SHOW_DEV_DISCLAIMERS === 'true' ||
      process.env.NODE_ENV !== 'production');

  // Blank-slate entry: NO default destination, NO personal balances
  const [dreamPrompt, setDreamPrompt] = useState<string>('');
  const [homeAirportInput, setHomeAirportInput] = useState<string>('');
  const [airportMenuOpen, setAirportMenuOpen] = useState<boolean>(false);
  const [airportActiveIdx, setAirportActiveIdx] = useState<number>(-1);
  const [startDate, setStartDate] = useState<string>('2027-06-03');
  const [endDate, setEndDate] = useState<string>('2027-06-13');
  const [nights, setNights] = useState<number>(10);
  const [nightsRaw, setNightsRaw] = useState<string>('10');
  const [travelers, setTravelers] = useState<number>(2);
  const [travelersRaw, setTravelersRaw] = useState<string>('2');
  const [checkedBags, setCheckedBags] = useState<number>(1);
  const [sitTogether, setSitTogether] = useState<boolean>(true);
  const [timeValuePerHourUsd, setTimeValuePerHourUsd] = useState<number>(34);
  const [timeValueRaw, setTimeValueRaw] = useState<string>('34');
  const [planCodeInput, setPlanCodeInput] = useState<string>('');
  const [planCodeStatus, setPlanCodeStatus] = useState<string>('');
  const [planCodeStatusKind, setPlanCodeStatusKind] = useState<'ok' | 'error'>('ok');

  // Collapsible searchable rewards & 53-card picker
  const [rewardsOpen, setRewardsOpen] = useState<boolean>(false);
  const [rewardSearch, setRewardSearch] = useState<string>('');
  const [selectedProgramId, setSelectedProgramId] = useState<string>(
    REWARD_PROGRAM_CATALOG[0]?.programId ?? ''
  );
  const [rewardAmountLabel, setRewardAmountLabel] = useState<string>('');
  const [rewards, setRewards] = useState<DreamRewardInput[]>([]);
  const [heldCards, setHeldCards] = useState<UserHeldCardSelection[]>([]);
  const [cardSearch, setCardSearch] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string>(
    cardCatalog[0]?.id ?? ''
  );
  const [cardBalanceInput, setCardBalanceInput] = useState<string>('');
  const [cardAnniversaryMonth, setCardAnniversaryMonth] = useState<number>(6);
  const [cardEnrolledAll, setCardEnrolledAll] = useState<boolean>(false);

  // 5 Plain-English elicitation questions (Advanced Utility Mode removed)
  const [paceDepth, setPaceDepth] =
    useState<DreamElicitationAnswers['paceDepth']>('balanced');
  const [comfortBudget, setComfortBudget] =
    useState<DreamElicitationAnswers['comfortBudget']>('mid_sweet_spot');
  const [transitTolerance, setTransitTolerance] =
    useState<DreamElicitationAnswers['transitTolerance']>('moderate');
  const [experienceFocus, setExperienceFocus] =
    useState<DreamElicitationAnswers['experienceFocus']>('mixed_iconic');
  const [dateFlexibility, setDateFlexibility] =
    useState<DreamElicitationAnswers['dateFlexibility']>('plus_minus_3d');

  const [formExpanded, setFormExpanded] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [fieldErrors, setFieldErrors] = useState<DreamFieldErrors>({});
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [result, setResult] = useState<SolveResponseView | null>(null);

  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const homeAirportRef = useRef<HTMLInputElement | null>(null);
  const endDateRef = useRef<HTMLInputElement | null>(null);
  const travelersRef = useRef<HTMLInputElement | null>(null);
  const timeValueRef = useRef<HTMLInputElement | null>(null);
  const reportTopRef = useRef<HTMLDivElement | null>(null);

  const resolvedOrigin = useMemo(
    () => resolveStartingAirport(homeAirportInput),
    [homeAirportInput]
  );
  const airportSuggestions = useMemo(
    () => searchStartingAirports(homeAirportInput, 6),
    [homeAirportInput]
  );

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return cardCatalog;
    return cardCatalog.filter((c) => {
      const hay =
        `${c.name} ${c.issuer} ${c.transferPartners ?? ''} ${c.lounge ?? ''} ${c.baggage ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [cardCatalog, cardSearch]);

  const filteredPrograms = useMemo(() => {
    const q = rewardSearch.trim().toLowerCase();
    if (!q) return REWARD_PROGRAM_CATALOG;
    return REWARD_PROGRAM_CATALOG.filter((p) =>
      p.programName.toLowerCase().includes(q)
    );
  }, [rewardSearch]);

  function handleAddHeldCard(): void {
    const activeCard =
      filteredCards.find((c) => c.id === selectedCardId) ?? filteredCards[0];
    if (!activeCard) return;
    const card = activeCard;
    const pts = Number(cardBalanceInput.replace(/[^0-9]/g, ''));
    const entry: UserHeldCardSelection = {
      cardId: card.id,
      held: true,
      pointsBalance: Number.isFinite(pts) && pts > 0 ? pts : undefined,
      anniversaryMonth: cardAnniversaryMonth,
      enrolledCreditNames: cardEnrolledAll ? [...card.creditNames] : [],
    };
    setHeldCards((prev) => [
      ...prev.filter((h) => h.cardId !== card.id),
      entry,
    ]);
    setCardBalanceInput('');
  }

  function handleRemoveHeldCard(cardId: string): void {
    setHeldCards((prev) => prev.filter((h) => h.cardId !== cardId));
  }

  function handleAddReward(): void {
    const prog =
      filteredPrograms.find((p) => p.programId === selectedProgramId) ??
      filteredPrograms[0];
    if (!prog || !rewardAmountLabel.trim()) return;
    setRewards((prev) => [
      ...prev.filter((r) => r.programId !== prog.programId),
      {
        programId: prog.programId,
        programName: prog.programName,
        kind: prog.kind,
        amountLabel: rewardAmountLabel.trim(),
      },
    ]);
    setRewardAmountLabel('');
  }

  function handleRemoveReward(programId: string): void {
    setRewards((prev) => prev.filter((r) => r.programId !== programId));
  }

  function validateInputs(
    candidateStart: string,
    candidateEnd: string
  ): DreamFieldErrors {
    const next: DreamFieldErrors = {};
    if (!dreamPrompt.trim()) {
      next.dreamPrompt =
        'Describe your trip (for example: region, cities, pace, or scenery) before building your report.';
    }
    if (homeAirportInput.trim() !== '' && !resolveStartingAirport(homeAirportInput)) {
      next.homeAirport =
        'Pick a city/airport from the suggestions or enter a 3-letter IATA code (e.g. IAD, ORD, LAX).';
    }
    if (!candidateStart || !candidateEnd) {
      next.dates = 'Choose both a start date and an end date.';
    } else if (candidateEnd < candidateStart) {
      next.dates = 'End date must be on or after the start date.';
    } else {
      const span = diffDaysIsoClient(candidateStart, candidateEnd);
      if (span !== null && (span < 7 || span > 21)) {
        next.dates = 'Trip length between start and end date must be 7 to 21 nights.';
      }
    }
    const trimmedNights = nightsRaw.trim();
    const parsedNights = /^\d+$/.test(trimmedNights) ? Number(trimmedNights) : Number.NaN;
    if (!Number.isInteger(parsedNights) || parsedNights < 7 || parsedNights > 21) {
      next.dates = 'Nights must be between 7 and 21.';
    }
    const parsedTrav = Number(travelersRaw);
    if (
      travelersRaw.trim() === '' ||
      !Number.isInteger(parsedTrav) ||
      parsedTrav < 1 ||
      parsedTrav > 6
    ) {
      next.travelers = 'Enter between 1 and 6 travelers.';
    }
    const parsedTime = Number(timeValueRaw);
    if (
      timeValueRaw.trim() === '' ||
      !Number.isFinite(parsedTime) ||
      parsedTime < 0 ||
      parsedTime > 250
    ) {
      next.timeValue = 'Enter a Time value ($/hr) between 0 and 250.';
    }
    return next;
  }

  function handleResetForm(): void {
    setDreamPrompt('');
    setHomeAirportInput('');
    setAirportMenuOpen(false);
    setAirportActiveIdx(-1);
    setStartDate('2027-06-03');
    setEndDate('2027-06-13');
    setNights(10);
    setNightsRaw('10');
    setTravelers(2);
    setTravelersRaw('2');
    setCheckedBags(1);
    setSitTogether(true);
    setTimeValuePerHourUsd(34);
    setTimeValueRaw('34');
    setPaceDepth('balanced');
    setComfortBudget('mid_sweet_spot');
    setTransitTolerance('moderate');
    setExperienceFocus('mixed_iconic');
    setDateFlexibility('plus_minus_3d');
    setRewards([]);
    setHeldCards([]);
    setFieldErrors({});
    setErrorMsg('');
    setPlanCodeStatus('');
    setResult(null);
    setFormExpanded(true);
    promptRef.current?.focus();
  }

  function buildCurrentAnswers(
    overrideStart?: string,
    overrideEnd?: string
  ): DreamElicitationAnswers {
    const resolved = resolveStartingAirport(homeAirportInput);
    return {
      dreamPrompt: dreamPrompt.trim(),
      ...(resolved ? { homeAirport: resolved.iata } : {}),
      startDate: overrideStart ?? startDate,
      endDate: overrideEnd ?? endDate,
      nights,
      travelers,
      checkedBags,
      sitTogether,
      timeValuePerHourUsd,
      paceDepth,
      comfortBudget,
      transitTolerance,
      experienceFocus,
      dateFlexibility,
      rewards,
      heldCards,
    };
  }

  async function runSolve(
    overrideStart?: string,
    overrideEnd?: string
  ): Promise<void> {
    const sDate = overrideStart ?? startDate;
    const eDate = overrideEnd ?? endDate;
    const validation = validateInputs(sDate, eDate);
    if (
      validation.dreamPrompt ||
      validation.homeAirport ||
      validation.dates ||
      validation.travelers ||
      validation.timeValue
    ) {
      setFieldErrors(validation);
      setErrorMsg('');
      setFormExpanded(true);
      if (validation.dreamPrompt) {
        promptRef.current?.focus();
      } else if (validation.homeAirport) {
        homeAirportRef.current?.focus();
      } else if (validation.dates) {
        endDateRef.current?.focus();
      } else if (validation.travelers) {
        travelersRef.current?.focus();
      } else if (validation.timeValue) {
        timeValueRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setErrorMsg('');
    setLoading(true);

    const payload = buildCurrentAnswers(sDate, eDate);

    try {
      let data: SolveResponseView;
      if (onSolve) {
        data = await onSolve(payload);
      } else {
        const resp = await fetch('/api/solve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!resp.ok) {
          const errBody = (await resp.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errBody.error ?? `Solver error (${resp.status})`);
        }
        data = (await resp.json()) as SolveResponseView;
      }
      setResult(data);
      if (data.tripReport) {
        setFormExpanded(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to build trip report.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyDreamPlanCode(): Promise<void> {
    const code = encodePlanCode('dream', buildCurrentAnswers());
    setPlanCodeInput(code);
    setPlanCodeStatusKind('ok');
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      navigator.clipboard.writeText
    ) {
      try {
        await navigator.clipboard.writeText(code);
        setPlanCodeStatus('Copied lossless Plan Code to clipboard.');
        return;
      } catch {
        // Fallback notice below
      }
    }
    setPlanCodeStatus('Generated lossless Plan Code below.');
  }

  function handleLoadDreamPlanCode(): void {
    const decoded = decodePlanCode<DreamElicitationAnswers>(
      planCodeInput,
      'dream'
    );
    if (!decoded) {
      setPlanCodeStatusKind('error');
      setPlanCodeStatus('Invalid Dream Plan Code.');
      return;
    }
    const p = decoded.payload;
    setDreamPrompt(typeof p.dreamPrompt === 'string' ? p.dreamPrompt : '');
    const rawHome =
      typeof p.homeAirport === 'string' ? p.homeAirport.trim().toUpperCase() : '';
    setHomeAirportInput(formatStartingAirportLabel(rawHome) ?? '');
    setAirportMenuOpen(false);
    setAirportActiveIdx(-1);
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    const nextStart =
      typeof p.startDate === 'string' && isoRe.test(p.startDate)
        ? p.startDate
        : '2027-06-03';
    const rawNights =
      typeof p.nights === 'number' && Number.isFinite(p.nights)
        ? Math.round(p.nights)
        : 10;
    const restoredNights = Math.min(21, Math.max(7, rawNights));
    const nextEnd =
      typeof p.endDate === 'string' && isoRe.test(p.endDate)
        ? p.endDate
        : addDaysIsoClient(nextStart, restoredNights);
    setStartDate(nextStart);
    setEndDate(nextEnd);
    setNights(restoredNights);
    setNightsRaw(String(restoredNights));
    const rawTrav =
      typeof p.travelers === 'number' && Number.isFinite(p.travelers)
        ? Math.round(p.travelers)
        : 2;
    const restoredTravelers = Math.min(6, Math.max(1, rawTrav));
    setTravelers(restoredTravelers);
    setTravelersRaw(String(restoredTravelers));
    setCheckedBags(
      typeof p.checkedBags === 'number' && Number.isFinite(p.checkedBags)
        ? Math.min(6, Math.max(0, Math.round(p.checkedBags)))
        : 1
    );
    setSitTogether(p.sitTogether !== false);
    const restoredTime =
      typeof p.timeValuePerHourUsd === 'number' &&
      Number.isFinite(p.timeValuePerHourUsd)
        ? Math.min(250, Math.max(0, Math.round(p.timeValuePerHourUsd)))
        : 34;
    setTimeValuePerHourUsd(restoredTime);
    setTimeValueRaw(String(restoredTime));
    setPaceDepth(p.paceDepth ?? 'balanced');
    setComfortBudget(p.comfortBudget ?? 'mid_sweet_spot');
    setTransitTolerance(p.transitTolerance ?? 'moderate');
    setExperienceFocus(p.experienceFocus ?? 'mixed_iconic');
    setDateFlexibility(p.dateFlexibility ?? 'plus_minus_3d');
    setRewards(Array.isArray(p.rewards) ? p.rewards : []);
    if (Array.isArray(p.heldCards)) {
      setHeldCards(p.heldCards);
    }
    setFieldErrors({});
    setPlanCodeStatusKind('ok');
    setPlanCodeStatus('Restored Dream Flow inputs losslessly.');
  }

  const hasTripReport = Boolean(!loading && result?.tripReport);

  const weekdayDateRangesSlot =
    result && result.topDateRanges.length > 0 ? (
      <section className="section-block" aria-label="Weekday date windows">
        <div className="section-head">
          <div className="eyebrow">Date Windows</div>
          <h2>Nearby weekday departures</h2>
          <p className="sub">
            All weekdays sampled to avoid Tuesday bias. Pick any window to
            re-build your trip report on those exact dates.
          </p>
        </div>
        <div className="robbie-date-grid">
          {result.topDateRanges.map((dr) => {
            const active = startDate === dr.startDate && endDate === dr.endDate;
            return (
              <button
                key={dr.id}
                type="button"
                className="robbie-date-btn"
                aria-pressed={active}
                onClick={() => {
                  setStartDate(dr.startDate);
                  setEndDate(dr.endDate);
                  void runSolve(dr.startDate, dr.endDate);
                }}
              >
                <span className="robbie-date-label">{dr.label}</span>
                <span className="robbie-date-meta">
                  <span className="robbie-date-delta">
                    {formatSignedUsd(dr.modeledDeltaUsd)} modeled shift
                  </span>
                  <span>{dr.weekdayNote}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    ) : null;

  return (
    <div className="robbie-shell">
      <main id="main-content" tabIndex={-1} className="robbie-main">
        {/* Compact Query Summary Bar when live Trip Report is displayed & form collapsed */}
        {hasTripReport && !formExpanded ? (
          <div className="robbie-query-bar" role="region" aria-label="Active trip query">
            <div className="robbie-query-copy">
              <span className="robbie-query-kicker">Active query</span>
              <strong className="robbie-query-prompt">{dreamPrompt}</strong>
              <span className="small">
                {resolvedOrigin ? `From ${resolvedOrigin.label} · ` : ''}
                {startDate} → {endDate} · {nights}n · {travelers} traveler
                {travelers === 1 ? '' : 's'}
                {result?.dataFreshness
                  ? ` · ${result.dataFreshness.source === 'database' ? 'Neon Postgres cache' : 'Verified 2026-12-15 cache'}`
                  : ''}
                {result?.timingMs
                  ? ` · flight lookup ${result.timingMs.flightLookupMs}ms`
                  : ''}
              </span>
            </div>
            <div className="robbie-query-actions">
              <button
                type="button"
                className="robbie-pill-btn"
                onClick={() => setFormExpanded(true)}
              >
                Edit query &amp; tradeoffs
              </button>
              <button
                type="button"
                className="robbie-pill-btn is-subtle"
                onClick={handleResetForm}
              >
                New trip
              </button>
            </div>
          </div>
        ) : null}

        {/* Editorial Dream Builder Form (mirrored from Sample Trip Report aesthetic) */}
        {!hasTripReport || formExpanded ? (
          <div className="robbie-dream-form">
            {!hasTripReport ? (
              <header className="hero" id="top">
                <div className="eyebrow">
                  Live &amp; Cached Trip Builder · Blank Slate
                </div>
                <h1>Describe your dream trip</h1>
                <p className="sub">
                  Describe where and how you want to travel. We pair Neon
                  Postgres cached &amp; live quotes with curated excursions to
                  build a full Low, Mid-Range, and Luxury trip report.
                </p>
              </header>
            ) : null}

            {/* Step 1: Trip Basics */}
            <section className="section-block" aria-label="Trip basics">
              <div className="section-head">
                <div className="eyebrow">Step 1 · Trip Basics</div>
                <h2>Where, when &amp; who is traveling</h2>
                <p className="sub">
                  Blank-slate inputs — no pre-filled destination or personal
                  account data.
                </p>
              </div>
              <div className="card robbie-form-card">
                <div className="robbie-field">
                  <label htmlFor="dream-prompt-input" className="robbie-label">
                    Describe your dream trip
                  </label>
                  <textarea
                    id="dream-prompt-input"
                    ref={promptRef}
                    rows={3}
                    className="robbie-input"
                    value={dreamPrompt}
                    aria-invalid={Boolean(fieldErrors.dreamPrompt)}
                    aria-describedby={
                      fieldErrors.dreamPrompt
                        ? 'dream-prompt-error'
                        : 'dream-prompt-hint'
                    }
                    onChange={(e) => {
                      setDreamPrompt(e.target.value);
                      if (fieldErrors.dreamPrompt && e.target.value.trim()) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          dreamPrompt: undefined,
                        }));
                      }
                    }}
                    placeholder="e.g. 10 days in Europe — great food, historic neighborhoods, London and Paris or Lisbon and Athens..."
                  />
                  <span id="dream-prompt-hint" className="small">
                    Mention cities, regions, pace, or vibe. Verified cached
                    quotes are pulled from Neon Postgres first.
                  </span>
                  {fieldErrors.dreamPrompt ? (
                    <p
                      id="dream-prompt-error"
                      className="feedback-alert"
                      role="alert"
                    >
                      <span aria-hidden="true">⚠ </span>
                      {fieldErrors.dreamPrompt}
                    </p>
                  ) : null}
                </div>

                <div className="robbie-basics-grid">
                  <div className="robbie-field">
                    <label htmlFor="dream-start-date" className="robbie-label">
                      Start date
                    </label>
                    <input
                      id="dream-start-date"
                      type="date"
                      className="robbie-input"
                      value={startDate}
                      aria-invalid={Boolean(fieldErrors.dates)}
                      aria-describedby={
                        fieldErrors.dates ? 'dream-dates-error' : undefined
                      }
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setStartDate(nextStart);
                        const trimmedN = nightsRaw.trim();
                        const parsedN = /^\d+$/.test(trimmedN) ? Number(trimmedN) : Number.NaN;
                        if (nextStart && Number.isInteger(parsedN) && parsedN >= 7 && parsedN <= 21) {
                          const syncedEnd = addDaysIsoClient(nextStart, parsedN);
                          setNights(parsedN);
                          setEndDate(syncedEnd);
                          if (fieldErrors.dates) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              dates: undefined,
                            }));
                          }
                        }
                      }}
                    />
                  </div>
                  <div className="robbie-field">
                    <label htmlFor="dream-end-date" className="robbie-label">
                      End date
                    </label>
                    <input
                      id="dream-end-date"
                      ref={endDateRef}
                      type="date"
                      className="robbie-input"
                      value={endDate}
                      aria-invalid={Boolean(fieldErrors.dates)}
                      aria-describedby={
                        fieldErrors.dates ? 'dream-dates-error' : undefined
                      }
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        setEndDate(nextEnd);
                        const span = diffDaysIsoClient(startDate, nextEnd);
                        if (span !== null && span >= 7 && span <= 21) {
                          setNights(span);
                          setNightsRaw(String(span));
                          if (fieldErrors.dates) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              dates: undefined,
                            }));
                          }
                        }
                      }}
                    />
                  </div>
                  <div className="robbie-field">
                    <label htmlFor="dream-nights" className="robbie-label">
                      Nights (7–21)
                    </label>
                    <input
                      id="dream-nights"
                      type="number"
                      min={7}
                      max={21}
                      className="robbie-input"
                      aria-invalid={Boolean(fieldErrors.dates)}
                      aria-describedby={
                        fieldErrors.dates ? 'dream-dates-error' : undefined
                      }
                      value={nightsRaw}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setNightsRaw(raw);
                        const trimmed = raw.trim();
                        const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
                        if (Number.isInteger(parsed) && parsed >= 7 && parsed <= 21) {
                          setNights(parsed);
                          setEndDate(addDaysIsoClient(startDate, parsed));
                          if (fieldErrors.dates) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              dates: undefined,
                            }));
                          }
                        }
                      }}
                      onBlur={() => {
                        const trimmed = nightsRaw.trim();
                        const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
                        if (!Number.isInteger(parsed) || parsed < 7 || parsed > 21) {
                          // Never silently clamp out-of-range nights on blur: surface validation error instead (ISSUE-002)
                          setFieldErrors((prev) => ({
                            ...prev,
                            dates: 'Nights must be between 7 and 21.',
                          }));
                          return;
                        }
                        setNights(parsed);
                        setNightsRaw(String(parsed));
                        setEndDate(addDaysIsoClient(startDate, parsed));
                        if (fieldErrors.dates) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            dates: undefined,
                          }));
                        }
                      }}
                    />
                  </div>
                  <div className="robbie-field">
                    <label htmlFor="dream-travelers" className="robbie-label">
                      Travelers (1–6)
                    </label>
                    <input
                      id="dream-travelers"
                      ref={travelersRef}
                      type="number"
                      min={1}
                      max={6}
                      className="robbie-input"
                      value={travelersRaw}
                      aria-invalid={Boolean(fieldErrors.travelers)}
                      aria-describedby={
                        fieldErrors.travelers ? 'dream-travelers-error' : undefined
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTravelersRaw(raw);
                        const parsed = Number.parseInt(raw, 10);
                        if (
                          raw.trim() !== '' &&
                          Number.isInteger(parsed) &&
                          parsed >= 1 &&
                          parsed <= 6
                        ) {
                          setTravelers(parsed);
                          if (fieldErrors.travelers) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              travelers: undefined,
                            }));
                          }
                        }
                      }}
                    />
                  </div>
                  <div className="robbie-field robbie-field-airport">
                    <label htmlFor="dream-home-airport" className="robbie-label">
                      Starting city or airport (optional)
                    </label>
                    <div className="robbie-airport-wrap">
                      <div className="robbie-airport-input-row">
                        <input
                          id="dream-home-airport"
                          ref={homeAirportRef}
                          type="text"
                          role="combobox"
                          aria-expanded={airportMenuOpen && airportSuggestions.length > 0}
                          aria-controls="dream-airport-listbox"
                          aria-autocomplete="list"
                          aria-activedescendant={
                            airportMenuOpen &&
                            airportActiveIdx >= 0 &&
                            airportSuggestions[airportActiveIdx]
                              ? `dream-airport-opt-${airportSuggestions[airportActiveIdx].iata}`
                              : undefined
                          }
                          aria-invalid={Boolean(fieldErrors.homeAirport)}
                          aria-describedby={
                            fieldErrors.homeAirport
                              ? 'dream-airport-error'
                              : resolvedOrigin
                                ? 'dream-airport-resolved'
                                : undefined
                          }
                          className="robbie-input"
                          placeholder="City or IATA (e.g. Washington IAD, Chicago ORD, LAX)"
                          autoComplete="off"
                          value={homeAirportInput}
                          onFocus={() => {
                            setAirportMenuOpen(true);
                            setAirportActiveIdx(-1);
                          }}
                          onBlur={() => {
                            setAirportMenuOpen(false);
                            setAirportActiveIdx(-1);
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHomeAirportInput(val);
                            setAirportMenuOpen(true);
                            setAirportActiveIdx(-1);
                            if (
                              fieldErrors.homeAirport &&
                              (val.trim() === '' || Boolean(resolveStartingAirport(val)))
                            ) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                homeAirport: undefined,
                              }));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setAirportMenuOpen(true);
                              setAirportActiveIdx((prev) =>
                                airportSuggestions.length === 0
                                  ? -1
                                  : (prev + 1) % airportSuggestions.length
                              );
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setAirportMenuOpen(true);
                              setAirportActiveIdx((prev) =>
                                airportSuggestions.length === 0
                                  ? -1
                                  : prev <= 0
                                    ? airportSuggestions.length - 1
                                    : prev - 1
                              );
                            } else if (e.key === 'Enter' && airportMenuOpen) {
                              const picked =
                                airportActiveIdx >= 0
                                  ? airportSuggestions[airportActiveIdx]
                                  : airportSuggestions.length === 1
                                    ? airportSuggestions[0]
                                    : undefined;
                              if (picked) {
                                e.preventDefault();
                                setHomeAirportInput(`${picked.city} (${picked.iata})`);
                                setAirportMenuOpen(false);
                                setAirportActiveIdx(-1);
                                setFieldErrors((prev) => ({
                                  ...prev,
                                  homeAirport: undefined,
                                }));
                              }
                            } else if (e.key === 'Escape' && airportMenuOpen) {
                              e.preventDefault();
                              setAirportMenuOpen(false);
                              setAirportActiveIdx(-1);
                            }
                          }}
                        />
                        {homeAirportInput ? (
                          <button
                            type="button"
                            className="robbie-pill-btn is-subtle robbie-airport-clear"
                            aria-label="Clear starting airport"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setHomeAirportInput('');
                              setAirportMenuOpen(false);
                              setAirportActiveIdx(-1);
                              setFieldErrors((prev) => ({
                                ...prev,
                                homeAirport: undefined,
                              }));
                              homeAirportRef.current?.focus();
                            }}
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                      {airportMenuOpen && airportSuggestions.length > 0 ? (
                        <ul
                          id="dream-airport-listbox"
                          role="listbox"
                          aria-label="Starting airport suggestions"
                          className="robbie-airport-menu"
                        >
                          {airportSuggestions.map((opt, idx) => {
                            const active = idx === airportActiveIdx;
                            return (
                              <li
                                key={opt.iata}
                                id={`dream-airport-opt-${opt.iata}`}
                                role="option"
                                aria-selected={active}
                              >
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  className={`robbie-airport-option${active ? ' is-active' : ''}`}
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                  }}
                                  onClick={() => {
                                    setHomeAirportInput(`${opt.city} (${opt.iata})`);
                                    setAirportMenuOpen(false);
                                    setAirportActiveIdx(-1);
                                    setFieldErrors((prev) => ({
                                      ...prev,
                                      homeAirport: undefined,
                                    }));
                                  }}
                                >
                                  <span>
                                    <strong>{opt.city}</strong>{' '}
                                    <span className="small">· {opt.airportName}</span>
                                  </span>
                                  <span className="robbie-airport-iata">{opt.iata}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </div>
                    {resolvedOrigin ? (
                      <span
                        id="dream-airport-resolved"
                        className="small robbie-airport-resolved"
                      >
                        Departing from {resolvedOrigin.label}
                      </span>
                    ) : null}
                  </div>
                  <div className="robbie-field">
                    <span className="robbie-label">Checked bags</span>
                    <div
                      className="robbie-stepper"
                      role="group"
                      aria-label="Checked bags count"
                    >
                      <button
                        type="button"
                        className="robbie-stepper-btn"
                        aria-label="Decrease checked bags"
                        onClick={() => setCheckedBags((c) => Math.max(0, c - 1))}
                      >
                        −
                      </button>
                      <span className="robbie-stepper-val" aria-live="polite">
                        {checkedBags}
                      </span>
                      <button
                        type="button"
                        className="robbie-stepper-btn"
                        aria-label="Increase checked bags"
                        onClick={() => setCheckedBags((c) => Math.min(6, c + 1))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="robbie-field">
                    <label htmlFor="dream-time-value" className="robbie-label">
                      Time value ($/hr)
                    </label>
                    <input
                      id="dream-time-value"
                      ref={timeValueRef}
                      type="number"
                      min={0}
                      max={250}
                      className="robbie-input"
                      value={timeValueRaw}
                      aria-invalid={Boolean(fieldErrors.timeValue)}
                      aria-describedby={
                        fieldErrors.timeValue
                          ? 'dream-timevalue-error'
                          : undefined
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTimeValueRaw(raw);
                        const n = Number(raw);
                        if (
                          raw.trim() !== '' &&
                          Number.isFinite(n) &&
                          n >= 0 &&
                          n <= 250
                        ) {
                          setTimeValuePerHourUsd(n);
                          if (fieldErrors.timeValue) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              timeValue: undefined,
                            }));
                          }
                        }
                      }}
                    />
                  </div>
                </div>

                {fieldErrors.homeAirport ? (
                  <p id="dream-airport-error" className="feedback-alert" role="alert">
                    <span aria-hidden="true">⚠ </span>
                    {fieldErrors.homeAirport}
                  </p>
                ) : null}
                {fieldErrors.dates ? (
                  <p id="dream-dates-error" className="feedback-alert" role="alert">
                    <span aria-hidden="true">⚠ </span>
                    {fieldErrors.dates}
                  </p>
                ) : null}
                {fieldErrors.travelers ? (
                  <p
                    id="dream-travelers-error"
                    className="feedback-alert"
                    role="alert"
                  >
                    <span aria-hidden="true">⚠ </span>
                    {fieldErrors.travelers}
                  </p>
                ) : null}
                {fieldErrors.timeValue ? (
                  <p
                    id="dream-timevalue-error"
                    className="feedback-alert"
                    role="alert"
                  >
                    <span aria-hidden="true">⚠ </span>
                    {fieldErrors.timeValue}
                  </p>
                ) : null}

                <label className="toggle-line">
                  <input
                    type="checkbox"
                    checked={sitTogether}
                    onChange={(e) => setSitTogether(e.target.checked)}
                  />
                  <span>
                    Sit together on flights (include seat-selection terms when
                    checking fares)
                  </span>
                </label>

                {/* Collapsible Rewards & 53-Card Picker */}
                <div className="robbie-disclosure">
                  <button
                    type="button"
                    className="robbie-disclosure-btn"
                    aria-expanded={rewardsOpen}
                    onClick={() => setRewardsOpen((o) => !o)}
                  >
                    <span>
                      Your cards &amp; rewards ({heldCards.length + rewards.length}{' '}
                      added)
                    </span>
                    <span aria-hidden="true">{rewardsOpen ? '▲' : '▼'}</span>
                  </button>
                  {rewardsOpen ? (
                    <div className="robbie-disclosure-panel">
                      <p className="small">
                        Optional: search all {cardCatalog.length || 53} generic
                        public card programs. Zero personal accounts are linked;
                        unverified &amp; contingent credits are never netted into
                        headline totals.
                      </p>
                      {cardCatalog.length > 0 ? (
                        <div className="robbie-subpanel">
                          <input
                            type="search"
                            className="robbie-input"
                            placeholder={`Search all ${cardCatalog.length} cards by name, issuer, or transfer partner...`}
                            aria-label="Search credit card catalog"
                            value={cardSearch}
                            onChange={(e) => {
                              setCardSearch(e.target.value);
                              const q = e.target.value.trim().toLowerCase();
                              const first = cardCatalog.find((c) =>
                                `${c.name} ${c.issuer} ${c.transferPartners ?? ''} ${c.lounge ?? ''} ${c.baggage ?? ''}`
                                  .toLowerCase()
                                  .includes(q)
                              );
                              setSelectedCardId(first ? first.id : '');
                            }}
                          />
                          <div className="robbie-inline-grid">
                            <select
                              aria-label="Select credit card from catalog"
                              className="robbie-input"
                              value={filteredCards.length > 0 ? selectedCardId : ''}
                              disabled={filteredCards.length === 0}
                              onChange={(e) => setSelectedCardId(e.target.value)}
                            >
                              {filteredCards.length === 0 ? (
                                <option value="">No matching cards</option>
                              ) : (
                                filteredCards.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name} ({c.issuer} · ${c.annualFeeUsd}/yr ·{' '}
                                    {c.verifiedInDocs && !c.unverified
                                      ? 'Verified'
                                      : 'Unverified — recheck issuer terms'}
                                    )
                                  </option>
                                ))
                              )}
                            </select>
                            <input
                              type="text"
                              className="robbie-input"
                              aria-label="Optional points or miles balance"
                              placeholder="Balance (e.g. 85000 pts)"
                              value={cardBalanceInput}
                              onChange={(e) => setCardBalanceInput(e.target.value)}
                            />
                            <select
                              aria-label="Card anniversary month"
                              className="robbie-input"
                              value={cardAnniversaryMonth}
                              onChange={(e) =>
                                setCardAnniversaryMonth(Number(e.target.value))
                              }
                            >
                              {[
                                'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
                              ].map((m, idx) => (
                                <option key={m} value={idx + 1}>
                                  Anniv: {m}
                                </option>
                              ))}
                            </select>
                            <label className="robbie-inline-check">
                              <input
                                type="checkbox"
                                checked={cardEnrolledAll}
                                onChange={(e) =>
                                  setCardEnrolledAll(e.target.checked)
                                }
                              />
                              <span>Credits enrolled</span>
                            </label>
                            <button
                              type="button"
                              className="robbie-pill-btn"
                              disabled={filteredCards.length === 0}
                              onClick={handleAddHeldCard}
                            >
                              Add card
                            </button>
                          </div>
                          {heldCards.length > 0 ? (
                            <div className="robbie-chip-row">
                              {heldCards.map((h) => {
                                const meta = cardCatalog.find(
                                  (c) => c.id === h.cardId
                                );
                                const badge =
                                  meta && meta.verifiedInDocs && !meta.unverified
                                    ? 'Verified'
                                    : 'Unverified';
                                return (
                                  <button
                                    key={h.cardId}
                                    type="button"
                                    className="robbie-choice-chip"
                                    aria-pressed={true}
                                    onClick={() => handleRemoveHeldCard(h.cardId)}
                                    title="Click to remove card"
                                  >
                                    {meta?.name ?? h.cardId} [{badge}]
                                    {h.pointsBalance
                                      ? ` · ${h.pointsBalance.toLocaleString()} pts`
                                      : ''}{' '}
                                    ×
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <input
                        type="search"
                        className="robbie-input"
                        placeholder="Filter generic reward programs..."
                        aria-label="Filter reward programs"
                        value={rewardSearch}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRewardSearch(val);
                          const q = val.trim().toLowerCase();
                          const first = REWARD_PROGRAM_CATALOG.find((p) =>
                            !q || p.programName.toLowerCase().includes(q)
                          );
                          setSelectedProgramId(first ? first.programId : '');
                        }}
                      />
                      <div className="robbie-inline-grid">
                        <select
                          aria-label="Select reward program"
                          className="robbie-input"
                          value={filteredPrograms.length > 0 ? selectedProgramId : ''}
                          disabled={filteredPrograms.length === 0}
                          onChange={(e) => setSelectedProgramId(e.target.value)}
                        >
                          {filteredPrograms.length === 0 ? (
                            <option value="">No matching reward programs</option>
                          ) : (
                            filteredPrograms.map((p) => (
                              <option key={p.programId} value={p.programId}>
                                {p.programName}
                              </option>
                            ))
                          )}
                        </select>
                        <input
                          type="text"
                          className="robbie-input"
                          aria-label="Reward amount or credit"
                          placeholder="Amount / credit (e.g. 60,000 pts)"
                          value={rewardAmountLabel}
                          onChange={(e) => setRewardAmountLabel(e.target.value)}
                        />
                        <button
                          type="button"
                          className="robbie-pill-btn"
                          disabled={filteredPrograms.length === 0}
                          onClick={handleAddReward}
                        >
                          Add reward
                        </button>
                      </div>
                      {rewards.length > 0 ? (
                        <div className="robbie-chip-row">
                          {rewards.map((r) => (
                            <button
                              key={r.programId}
                              type="button"
                              className="robbie-choice-chip"
                              aria-pressed={true}
                              onClick={() => handleRemoveReward(r.programId)}
                              title="Click to remove"
                            >
                              {r.programName}: {r.amountLabel} ×
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Step 2: 5 Plain-English Tradeoffs (NO Advanced Utility Mode) */}
            <section
              className="section-block"
              aria-label="Five tradeoff questions"
            >
              <div className="section-head">
                <div className="eyebrow">Step 2 · Preferences</div>
                <h2>5 quick tradeoffs</h2>
                <p className="sub">
                  Pick the option that fits how you travel — sets your default
                  hotel tier, stop pace, and transit tolerance automatically.
                </p>
              </div>
              <div className="card robbie-form-card">
                <div className="robbie-tradeoff-list">
                  <div className="robbie-tradeoff-item">
                    <div className="robbie-tradeoff-q">
                      <span className="robbie-tradeoff-num" aria-hidden="true">
                        01
                      </span>
                      <span>How deep do you like each stop?</span>
                    </div>
                    <div
                      className="robbie-chip-row"
                      role="group"
                      aria-label="Stop depth pace"
                    >
                      {(
                        [
                          ['fast_highlights', 'See more highlights (2–3n/stop)'],
                          ['balanced', 'Balanced pace (3–4n/stop)'],
                          ['slow_deep', 'Slow & deep (4–6n/stop)'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className="robbie-choice-chip"
                          aria-pressed={paceDepth === val}
                          onClick={() => setPaceDepth(val)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="robbie-tradeoff-item">
                    <div className="robbie-tradeoff-q">
                      <span className="robbie-tradeoff-num" aria-hidden="true">
                        02
                      </span>
                      <span>Comfort vs. cash savings?</span>
                    </div>
                    <div
                      className="robbie-chip-row"
                      role="group"
                      aria-label="Comfort vs cash savings"
                    >
                      {(
                        [
                          ['value', 'Low Cost · Stretch dollars'],
                          ['mid_sweet_spot', 'Mid-Range · Premium feel, fair price'],
                          ['luxury', 'High Cost · Flagship & top locations'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className="robbie-choice-chip"
                          aria-pressed={comfortBudget === val}
                          onClick={() => setComfortBudget(val)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="robbie-tradeoff-item">
                    <div className="robbie-tradeoff-q">
                      <span className="robbie-tradeoff-num" aria-hidden="true">
                        03
                      </span>
                      <span>How much inter-city transit feels fine?</span>
                    </div>
                    <div
                      className="robbie-chip-row"
                      role="group"
                      aria-label="Inter-city transit tolerance"
                    >
                      {(
                        [
                          ['low_friction', 'Minimal hops (direct / short rail)'],
                          ['moderate', '1–2 easy hops under 3h'],
                          ['adventurous', 'Open to extra stops & ferries'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className="robbie-choice-chip"
                          aria-pressed={transitTolerance === val}
                          onClick={() => setTransitTolerance(val)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="robbie-tradeoff-item">
                    <div className="robbie-tradeoff-q">
                      <span className="robbie-tradeoff-num" aria-hidden="true">
                        04
                      </span>
                      <span>What makes a destination worth paying 15% more?</span>
                    </div>
                    <div
                      className="robbie-chip-row"
                      role="group"
                      aria-label="Experience focus"
                    >
                      {(
                        [
                          ['food_culture', 'Food, neighborhoods & museums'],
                          ['coast_scenery', 'Coastline, islands & views'],
                          ['mixed_iconic', 'Mix of iconic anchors + hidden gems'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className="robbie-choice-chip"
                          aria-pressed={experienceFocus === val}
                          onClick={() => setExperienceFocus(val)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="robbie-tradeoff-item">
                    <div className="robbie-tradeoff-q">
                      <span className="robbie-tradeoff-num" aria-hidden="true">
                        05
                      </span>
                      <span>How flexible are your dates?</span>
                    </div>
                    <div
                      className="robbie-chip-row"
                      role="group"
                      aria-label="Date flexibility"
                    >
                      {(
                        [
                          ['fixed', 'Exact dates'],
                          ['plus_minus_3d', '±3 days for better fares'],
                          ['month_window', 'Best window in month'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className="robbie-choice-chip"
                          aria-pressed={dateFlexibility === val}
                          onClick={() => setDateFlexibility(val)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Primary CTA + Plan Code Bar */}
                <div className="robbie-cta-wrap">
                  <div className="robbie-cta-row">
                    <button
                      type="button"
                      className="robbie-btn-primary"
                      disabled={loading}
                      aria-busy={loading}
                      onClick={() => void runSolve()}
                    >
                      {loading ? 'Building trip report...' : 'Build Trip Report'}
                    </button>
                    {hasTripReport ? (
                      <button
                        type="button"
                        className="robbie-pill-btn"
                        onClick={() => setFormExpanded(false)}
                      >
                        Return to report
                      </button>
                    ) : null}
                  </div>
                  <p className="small">
                    Builds an interactive Low / Mid-Range / Luxury report with
                    real cached &amp; live hotel picks, curated excursions, and
                    truth-labeled totals.
                  </p>

                  <div className="plan-code-box">
                    <input
                      type="text"
                      aria-label="Dream Flow Plan Code"
                      placeholder="Paste TBP1 Plan Code..."
                      value={planCodeInput}
                      onChange={(e) => setPlanCodeInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="robbie-pill-btn"
                      onClick={handleLoadDreamPlanCode}
                    >
                      Load Code
                    </button>
                    <button
                      type="button"
                      className="robbie-pill-btn is-subtle"
                      onClick={() => void handleCopyDreamPlanCode()}
                    >
                      Copy Code
                    </button>
                  </div>
                  {planCodeStatus ? (
                    <p
                      className={
                        planCodeStatusKind === 'error'
                          ? 'feedback-alert'
                          : 'feedback-ok'
                      }
                      role={planCodeStatusKind === 'error' ? 'alert' : 'status'}
                      aria-live="polite"
                    >
                      {planCodeStatusKind === 'error' ? '⚠ ' : ''}
                      {planCodeStatus}
                    </p>
                  ) : null}
                </div>

                {errorMsg ? (
                  <div className="feedback-alert" role="alert">
                    <p style={{ margin: '0 0 8px' }}>
                      <span aria-hidden="true">⚠ </span>
                      <strong>Could not build trip report:</strong> {errorMsg}
                    </p>
                    <div className="robbie-chip-row">
                      <button
                        type="button"
                        className="robbie-btn-primary"
                        onClick={() => void runSolve()}
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        className="robbie-pill-btn"
                        onClick={handleResetForm}
                      >
                        Reset form
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {/* Accessible Loading Skeleton */}
        {loading ? (
          <section
            className="section-block"
            aria-busy="true"
            aria-label="Building live trip report"
          >
            <div className="card robbie-skeleton-card">
              <div className="eyebrow" role="status" aria-live="polite">
                Pulling Neon Postgres &amp; live cached quotes, hotel tiers, and
                curated excursions...
              </div>
              <div className="robbie-skeleton-bar" style={{ width: '68%' }} />
              <div className="robbie-skeleton-bar" style={{ width: '88%' }} />
              <div className="robbie-skeleton-bar" style={{ width: '54%' }} />
            </div>
          </section>
        ) : null}

        {/* Pre-Solve Blank-Slate Preview (mirrors Sample Trip Report sections) */}
        {!loading && !result ? (
          <section
            className="section-block"
            aria-label="What your live trip report includes"
          >
            <div className="section-head">
              <div className="eyebrow">Your Live Report</div>
              <h2>Ready when you describe your trip</h2>
              <p className="sub">
                Generates the full Sample-Trip-Report layout backed by real
                cached &amp; live quotes:
              </p>
            </div>
            <div className="presets">
              <div className="preset robbie-preview-tile">
                <span className="preset-main">
                  <span className="name">Low / Mid / High Tiers</span>
                  <span className="note">
                    Switch Value, Mid-Range, and Luxury hotels per stop with
                    live net total recalculation.
                  </span>
                </span>
              </div>
              <div className="preset robbie-preview-tile">
                <span className="preset-main">
                  <span className="name">Curated Excursions</span>
                  <span className="note">
                    Toggle real sights with cached photos, prices, durations,
                    and trap warnings per city.
                  </span>
                </span>
              </div>
              <div className="preset robbie-preview-tile">
                <span className="preset-main">
                  <span className="name">Truth Ledger &amp; Exports</span>
                  <span className="note">
                    Verified live &amp; cached quotes only; export CSV, Summary,
                    Print/PDF, or Offline HTML.
                  </span>
                </span>
              </div>
            </div>
          </section>
        ) : null}

        {/* Full Mirrored Sample-Trip-Report Output */}
        {hasTripReport && result?.tripReport ? (
          <div ref={reportTopRef}>
            <RobbieTripView
              key={result.tripReport.id}
              trip={result.tripReport}
              embedded
              showDevDisclaimers={showDev}
              dataFreshnessNote={result.dataFreshness?.note}
              onEditPreferences={() => {
                setFormExpanded(true);
                setTimeout(() => promptRef.current?.focus(), 50);
              }}
              topExtraSlot={weekdayDateRangesSlot}
            />
          </div>
        ) : null}

        {/* Graceful Fallback if custom onSolve mock omits tripReport */}
        {!loading && result && !result.tripReport ? (
          <section className="section-block" aria-label="Optimization summary">
            <div className="section-head">
              <div className="eyebrow">Itinerary Options</div>
              <h2>Top Ranked Itineraries</h2>
            </div>
            <div className="shape-grid">
              {result.paretoFrontier.slice(0, 4).map((cand) => (
                <article className="card" key={cand.id}>
                  <h3>{cand.label}</h3>
                  <p className="small">
                    {cand.stops.map((s) => `${s.city} ${s.nights}n`).join(' → ')}
                  </p>
                  <p>
                    <strong>{formatUsd(cand.modeledTotalUsd)}</strong> ·{' '}
                    <span className="small">{cand.giveUp}</span>
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      {/* Pre-solve Sticky Total Bar (once tripReport renders, RobbieTripView owns .totalbar) */}
      {!hasTripReport ? (
        <aside className="totalbar" aria-label="Trip builder summary">
          <div className="inner">
            <div className="total-live" aria-live="polite" aria-atomic="true">
              <div className="label">
                {nights}n · {travelers} traveler{travelers === 1 ? '' : 's'} ·{' '}
                {checkedBags} checked bag{checkedBags === 1 ? '' : 's'} · $
                {timeValuePerHourUsd}/hr
              </div>
              <div className="amount" style={{ fontSize: '0.95rem' }}>
                {loading ? 'Building report...' : 'Blank slate'}
              </div>
            </div>
            <a href="#top">Top ↑</a>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
