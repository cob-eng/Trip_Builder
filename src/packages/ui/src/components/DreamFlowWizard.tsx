'use client';

import React, { useMemo, useRef, useState } from 'react';
import type {
  CardCatalogOption,
  DreamElicitationAnswers,
  DreamRewardInput,
  UserHeldCardSelection,
} from '../types.js';
import { formatSignedUsd, formatUsd } from '../exporters/csv-export.js';
import { decodePlanCode, encodePlanCode } from '../exporters/plan-code.js';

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

export interface SolveResponseView {
  quarantinedModeled: true;
  truthDisclaimer: string;
  derivedParams: { lambda: number; mu: number; B: number; doorHourUsd: number };
  worthDeciding?: WorthDecidingItem[] | undefined;
  topDateRanges: TopDateRangeView[];
  paretoFrontier: ParetoCandidateView[];
  extensionScout: ExtensionScoutSuggestion[];
}

export interface DreamFlowWizardProps {
  onSolve?: ((answers: DreamElicitationAnswers) => Promise<SolveResponseView>) | undefined;
  cardCatalog?: readonly CardCatalogOption[] | undefined;
  showDevDisclaimers?: boolean | undefined;
}

interface DreamFieldErrors {
  dreamPrompt?: string | undefined;
  dates?: string | undefined;
  timeValue?: string | undefined;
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
  if (answers.advancedMode?.enabled) {
    return {
      lambda: answers.advancedMode.lambda,
      mu: answers.advancedMode.mu,
      B: answers.advancedMode.B,
    };
  }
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
  const [startDate, setStartDate] = useState<string>('2027-06-03');
  const [endDate, setEndDate] = useState<string>('2027-06-15');
  const [nights, setNights] = useState<number>(12);
  const [travelers, setTravelers] = useState<number>(2);
  const [checkedBags, setCheckedBags] = useState<number>(1);
  const [sitTogether, setSitTogether] = useState<boolean>(true);
  const [timeValuePerHourUsd, setTimeValuePerHourUsd] = useState<number>(34);
  const [timeValueRaw, setTimeValueRaw] = useState<string>('34');
  const [planCodeInput, setPlanCodeInput] = useState<string>('');
  const [planCodeStatus, setPlanCodeStatus] = useState<string>('');

  // Collapsible searchable rewards picker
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

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return cardCatalog;
    return cardCatalog.filter((c) => {
      const hay = `${c.name} ${c.issuer} ${c.transferPartners ?? ''} ${c.lounge ?? ''} ${c.baggage ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [cardCatalog, cardSearch]);

  function handleAddHeldCard(): void {
    const chosenId = selectedCardId || filteredCards[0]?.id;
    if (!chosenId) return;
    const card = cardCatalog.find((c) => c.id === chosenId);
    if (!card) return;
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

  // 5 Plain-English elicitation questions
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

  // Hidden raw lambda/mu/B sliders behind Advanced Mode drawer
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [advancedEnabled, setAdvancedEnabled] = useState<boolean>(false);
  const [lambdaVal, setLambdaVal] = useState<number>(110);
  const [muVal, setMuVal] = useState<number>(0.22);
  const [bVal, setBVal] = useState<number>(85);

  const [loading, setLoading] = useState<boolean>(false);
  const [fieldErrors, setFieldErrors] = useState<DreamFieldErrors>({});
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [result, setResult] = useState<SolveResponseView | null>(null);

  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const endDateRef = useRef<HTMLInputElement | null>(null);
  const timeValueRef = useRef<HTMLInputElement | null>(null);

  const filteredPrograms = useMemo(() => {
    const q = rewardSearch.trim().toLowerCase();
    if (!q) return REWARD_PROGRAM_CATALOG;
    return REWARD_PROGRAM_CATALOG.filter((p) =>
      p.programName.toLowerCase().includes(q)
    );
  }, [rewardSearch]);

  function handleAddReward(): void {
    const prog = REWARD_PROGRAM_CATALOG.find(
      (p) => p.programId === selectedProgramId
    );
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
        'Enter a trip description or vibe (for example: region, pace, or scenery) before building the frontier.';
    }
    if (!candidateStart || !candidateEnd) {
      next.dates = 'Choose both a start date and an end date.';
    } else if (candidateEnd < candidateStart) {
      next.dates = 'End date must be on or after the start date.';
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
    setStartDate('2027-06-03');
    setEndDate('2027-06-15');
    setNights(12);
    setTravelers(2);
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
    setResult(null);
    promptRef.current?.focus();
  }

  async function runSolve(
    overrideStart?: string,
    overrideEnd?: string
  ): Promise<void> {
    const sDate = overrideStart ?? startDate;
    const eDate = overrideEnd ?? endDate;
    const validation = validateInputs(sDate, eDate);
    if (validation.dreamPrompt || validation.dates || validation.timeValue) {
      setFieldErrors(validation);
      setErrorMsg('');
      if (validation.dreamPrompt) {
        promptRef.current?.focus();
      } else if (validation.dates) {
        endDateRef.current?.focus();
      } else if (validation.timeValue) {
        timeValueRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setErrorMsg('');
    setLoading(true);

    const payload: DreamElicitationAnswers = {
      dreamPrompt: dreamPrompt.trim(),
      startDate: sDate,
      endDate: eDate,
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
      advancedMode: advancedEnabled
        ? { enabled: true, lambda: lambdaVal, mu: muVal, B: bVal }
        : { enabled: false, lambda: lambdaVal, mu: muVal, B: bVal },
    };

    try {
      if (onSolve) {
        const res = await onSolve(payload);
        setResult(res);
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
        const data = (await resp.json()) as SolveResponseView;
        setResult(data);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to run optimizer.'
      );
    } finally {
      setLoading(false);
    }
  }

  function buildCurrentAnswers(): DreamElicitationAnswers {
    return {
      dreamPrompt: dreamPrompt.trim(),
      startDate,
      endDate,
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
      advancedMode: {
        enabled: advancedEnabled,
        lambda: lambdaVal,
        mu: muVal,
        B: bVal,
      },
    };
  }

  async function handleCopyDreamPlanCode(): Promise<void> {
    const code = encodePlanCode('dream', buildCurrentAnswers());
    setPlanCodeInput(code);
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      navigator.clipboard.writeText
    ) {
      try {
        await navigator.clipboard.writeText(code);
        setPlanCodeStatus('Copied lossless Dream Plan Code to clipboard.');
        return;
      } catch {
        // Fallback notice
      }
    }
    setPlanCodeStatus('Generated lossless Dream Plan Code below.');
  }

  function handleLoadDreamPlanCode(): void {
    const decoded = decodePlanCode<DreamElicitationAnswers>(
      planCodeInput,
      'dream'
    );
    if (!decoded) {
      setPlanCodeStatus('Invalid Dream Plan Code.');
      return;
    }
    const p = decoded.payload;
    setDreamPrompt(p.dreamPrompt ?? '');
    setStartDate(p.startDate ?? '2027-06-03');
    setEndDate(p.endDate ?? '2027-06-15');
    setNights(p.nights ?? 12);
    setTravelers(p.travelers ?? 2);
    setCheckedBags(p.checkedBags ?? 1);
    setSitTogether(p.sitTogether ?? true);
    const restoredTime = p.timeValuePerHourUsd ?? 34;
    setTimeValuePerHourUsd(restoredTime);
    setTimeValueRaw(String(restoredTime));
    setPaceDepth(p.paceDepth ?? 'balanced');
    setComfortBudget(p.comfortBudget ?? 'mid_sweet_spot');
    setTransitTolerance(p.transitTolerance ?? 'moderate');
    setExperienceFocus(p.experienceFocus ?? 'mixed_iconic');
    setDateFlexibility(p.dateFlexibility ?? 'plus_minus_3d');
    setRewards(Array.isArray(p.rewards) ? p.rewards : []);
    if (p.advancedMode) {
      setAdvancedEnabled(Boolean(p.advancedMode.enabled));
      setLambdaVal(p.advancedMode.lambda);
      setMuVal(p.advancedMode.mu);
      setBVal(p.advancedMode.B);
    }
    setFieldErrors({});
    setPlanCodeStatus('Restored Dream Flow inputs losslessly.');
  }

  return (
    <div className="fc-shell">
      <main id="main-content" tabIndex={-1} className="fc-wrap">
        <header className="fc-hero">
          <div className="fc-kicker">Whole-Trip Optimizer · Blank Slate</div>
          <h1>Describe your dream trip</h1>
          <p className="fc-lede">
            Start from a blank slate. Answer five plain-English tradeoff
            questions — the optimizer finds Pareto-optimal multi-city shapes,
            shows exact give-ups, and labels every modeled vs verified dollar.
          </p>
          <hr className="motif" aria-hidden="true" />
        </header>

        {/* Top Cluster: Dream Prompt + Date Range + Collapsible Rewards */}
        <section className="fc-truth-note" aria-label="Trip basics">
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="fc-field">
              <label htmlFor="dream-prompt-input" className="fc-field-label">
                Describe your dream trip
              </label>
              <textarea
                id="dream-prompt-input"
                ref={promptRef}
                rows={3}
                className="fc-field-input"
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
                placeholder="e.g. 12 days in early summer — great food, walkable old towns, coastal scenery, open to two or three cities..."
              />
              <span id="dream-prompt-hint" className="fc-field-hint">
                Blank-slate input — no destination is pre-filled. Mention vibe,
                season, or region preferences.
              </span>
              {fieldErrors.dreamPrompt ? (
                <p id="dream-prompt-error" className="fc-field-error" role="alert">
                  <span aria-hidden="true">⚠</span>
                  <span>{fieldErrors.dreamPrompt}</span>
                </p>
              ) : null}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
              }}
            >
              <div className="fc-field">
                <label htmlFor="dream-start-date" className="fc-field-label">
                  Date range start
                </label>
                <input
                  id="dream-start-date"
                  type="date"
                  className="fc-field-input"
                  value={startDate}
                  aria-invalid={Boolean(fieldErrors.dates)}
                  aria-describedby={
                    fieldErrors.dates ? 'dream-dates-error' : undefined
                  }
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartDate(nextStart);
                    if (fieldErrors.dates && nextStart && endDate >= nextStart) {
                      setFieldErrors((prev) => ({ ...prev, dates: undefined }));
                    }
                  }}
                />
              </div>
              <div className="fc-field">
                <label htmlFor="dream-end-date" className="fc-field-label">
                  Date range end
                </label>
                <input
                  id="dream-end-date"
                  ref={endDateRef}
                  type="date"
                  className="fc-field-input"
                  value={endDate}
                  aria-invalid={Boolean(fieldErrors.dates)}
                  aria-describedby={
                    fieldErrors.dates ? 'dream-dates-error' : undefined
                  }
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    setEndDate(nextEnd);
                    if (fieldErrors.dates && startDate && nextEnd >= startDate) {
                      setFieldErrors((prev) => ({ ...prev, dates: undefined }));
                    }
                  }}
                />
              </div>
              <div className="fc-field">
                <label htmlFor="dream-nights" className="fc-field-label">
                  Nights
                </label>
                <input
                  id="dream-nights"
                  type="number"
                  min={3}
                  max={28}
                  className="fc-field-input"
                  value={nights}
                  onChange={(e) => setNights(Number(e.target.value) || 7)}
                />
              </div>
              <div className="fc-field">
                <label htmlFor="dream-travelers" className="fc-field-label">
                  Travelers
                </label>
                <input
                  id="dream-travelers"
                  type="number"
                  min={1}
                  max={6}
                  className="fc-field-input"
                  value={travelers}
                  onChange={(e) => setTravelers(Number(e.target.value) || 1)}
                />
              </div>
              <div className="fc-field">
                <span className="fc-field-label">Checked bags</span>
                <div
                  role="group"
                  aria-label="Checked bags count"
                  style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  <button
                    type="button"
                    aria-label="Decrease checked bags"
                    onClick={() => setCheckedBags((c) => Math.max(0, c - 1))}
                    style={{ minWidth: 44, minHeight: 44, padding: '6px 12px' }}
                  >
                    −
                  </button>
                  <span
                    aria-live="polite"
                    style={{
                      minWidth: 28,
                      textAlign: 'center',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {checkedBags}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase checked bags"
                    onClick={() => setCheckedBags((c) => Math.min(6, c + 1))}
                    style={{ minWidth: 44, minHeight: 44, padding: '6px 12px' }}
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="fc-field">
                <label htmlFor="dream-time-value" className="fc-field-label">
                  Time value ($/hr)
                </label>
                <input
                  id="dream-time-value"
                  ref={timeValueRef}
                  type="number"
                  min={0}
                  max={250}
                  className="fc-field-input"
                  value={timeValueRaw}
                  aria-invalid={Boolean(fieldErrors.timeValue)}
                  aria-describedby={
                    fieldErrors.timeValue ? 'dream-timevalue-error' : undefined
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    setTimeValueRaw(raw);
                    const n = Number(raw);
                    if (raw.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 250) {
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

            {fieldErrors.dates ? (
              <p id="dream-dates-error" className="fc-field-error" role="alert">
                <span aria-hidden="true">⚠</span>
                <span>{fieldErrors.dates}</span>
              </p>
            ) : null}
            {fieldErrors.timeValue ? (
              <p
                id="dream-timevalue-error"
                className="fc-field-error"
                role="alert"
              >
                <span aria-hidden="true">⚠</span>
                <span>{fieldErrors.timeValue}</span>
              </p>
            ) : null}

            {/* Sit together on its own dedicated row */}
            <div style={{ display: 'flex', alignItems: 'center', paddingTop: 4 }}>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 44,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={sitTogether}
                  onChange={(e) => setSitTogether(e.target.checked)}
                  style={{ width: 20, height: 20, accentColor: 'var(--acc)' }}
                />
                <span>
                  Sit together on flights (include seat-selection terms when
                  checking fares)
                </span>
              </label>
            </div>

            {/* Collapsible Your Rewards Picker — Searchable dropdown, NO personal data, NO BYOK API keys */}
            <div
              style={{
                borderTop: '1px solid var(--line)',
                paddingTop: 12,
              }}
            >
              <button
                type="button"
                aria-expanded={rewardsOpen}
                onClick={() => setRewardsOpen((o) => !o)}
              >
                Your cards &amp; rewards ({heldCards.length + rewards.length} added){' '}
                {rewardsOpen ? '▲' : '▼'}
              </button>
              {rewardsOpen ? (
                <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--mut)', maxWidth: '65ch' }}>
                    Optional: search all {cardCatalog.length || 53} generic public
                    card programs and enter your own points balance, anniversary
                    month, and enrollment status. Nothing links to personal
                    accounts; unverified &amp; contingent credits are never
                    netted into headline totals.
                  </p>
                  {cardCatalog.length > 0 ? (
                    <div
                      style={{
                        display: 'grid',
                        gap: 8,
                        padding: 12,
                        border: '1px solid var(--line)',
                        borderRadius: 12,
                        background: 'var(--bg)',
                      }}
                    >
                      <input
                        type="search"
                        className="fc-search"
                        placeholder={`Search all ${cardCatalog.length} cards by name, issuer, or transfer partner...`}
                        aria-label="Search credit card catalog"
                        value={cardSearch}
                        onChange={(e) => {
                          setCardSearch(e.target.value);
                          const q = e.target.value.trim().toLowerCase();
                          const first = cardCatalog.find((c) =>
                            `${c.name} ${c.issuer} ${c.transferPartners ?? ''}`
                              .toLowerCase()
                              .includes(q)
                          );
                          if (first) setSelectedCardId(first.id);
                        }}
                      />
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                          gap: 8,
                        }}
                      >
                        <select
                          aria-label="Select credit card from catalog"
                          className="fc-field-input"
                          value={selectedCardId}
                          onChange={(e) => setSelectedCardId(e.target.value)}
                        >
                          {filteredCards.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.issuer} · ${c.annualFeeUsd}/yr ·{' '}
                              {c.verifiedInDocs && !c.unverified
                                ? 'Verified'
                                : 'Unverified — recheck issuer terms'}
                              )
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="fc-field-input"
                          aria-label="Optional points or miles balance"
                          placeholder="Balance (e.g. 85000 pts)"
                          value={cardBalanceInput}
                          onChange={(e) => setCardBalanceInput(e.target.value)}
                        />
                        <select
                          aria-label="Card anniversary month"
                          className="fc-field-input"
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
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 13,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={cardEnrolledAll}
                            onChange={(e) =>
                              setCardEnrolledAll(e.target.checked)
                            }
                          />
                          Credits enrolled
                        </label>
                        <button type="button" onClick={handleAddHeldCard}>
                          Add card
                        </button>
                      </div>
                      {heldCards.length > 0 ? (
                        <div className="fc-chips">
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
                                className="fc-chip"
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
                    className="fc-search"
                    placeholder="Filter generic reward programs..."
                    aria-label="Filter reward programs"
                    value={rewardSearch}
                    onChange={(e) => setRewardSearch(e.target.value)}
                  />
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 8,
                    }}
                  >
                    <select
                      aria-label="Select reward program"
                      className="fc-field-input"
                      value={selectedProgramId}
                      onChange={(e) => setSelectedProgramId(e.target.value)}
                    >
                      {filteredPrograms.map((p) => (
                        <option key={p.programId} value={p.programId}>
                          {p.programName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="fc-field-input"
                      aria-label="Reward amount or credit"
                      placeholder="Amount / credit (e.g. 60,000 pts)"
                      value={rewardAmountLabel}
                      onChange={(e) => setRewardAmountLabel(e.target.value)}
                    />
                    <button type="button" onClick={handleAddReward}>
                      Add reward
                    </button>
                  </div>
                  {rewards.length > 0 ? (
                    <div className="fc-chips">
                      {rewards.map((r) => (
                        <button
                          key={r.programId}
                          type="button"
                          className="fc-chip"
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

        {/* 5 Plain-English Elicitation Questions */}
        <section className="fc-truth-note" aria-label="Five tradeoff questions">
          <h2 style={{ fontSize: 22, marginBottom: 12 }}>
            5 quick tradeoffs (no math sliders required)
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            <div>
              <strong>1. How deep do you like each stop?</strong>
              <div
                className="fc-chips"
                role="group"
                aria-label="Stop depth pace"
                style={{ marginTop: 6 }}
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
                    aria-pressed={paceDepth === val}
                    onClick={() => setPaceDepth(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <strong>2. Comfort vs. cash savings?</strong>
              <div
                className="fc-chips"
                role="group"
                aria-label="Comfort vs cash savings"
                style={{ marginTop: 6 }}
              >
                {(
                  [
                    ['value', 'Stretch dollars'],
                    ['mid_sweet_spot', 'Premium feel, fair price'],
                    ['luxury', 'Splurge for top locations'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={comfortBudget === val}
                    onClick={() => setComfortBudget(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <strong>3. How much inter-city transit feels fine?</strong>
              <div
                className="fc-chips"
                role="group"
                aria-label="Inter-city transit tolerance"
                style={{ marginTop: 6 }}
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
                    aria-pressed={transitTolerance === val}
                    onClick={() => setTransitTolerance(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <strong>4. What makes a destination worth paying 15% more?</strong>
              <div
                className="fc-chips"
                role="group"
                aria-label="Experience focus"
                style={{ marginTop: 6 }}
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
                    aria-pressed={experienceFocus === val}
                    onClick={() => setExperienceFocus(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <strong>5. How flexible are your dates?</strong>
              <div
                className="fc-chips"
                role="group"
                aria-label="Date flexibility"
                style={{ marginTop: 6 }}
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
                    aria-pressed={dateFlexibility === val}
                    onClick={() => setDateFlexibility(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hidden Advanced Mode Drawer (raw lambda / mu / B sliders) */}
          <div
            style={{
              marginTop: 18,
              paddingTop: 12,
              borderTop: '1px solid var(--line)',
            }}
          >
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((o) => !o)}
            >
              Advanced Mode (utility λ / μ / B) {advancedOpen ? '▲' : '▼'}
            </button>
            {advancedOpen ? (
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    minHeight: 44,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={advancedEnabled}
                    onChange={(e) => setAdvancedEnabled(e.target.checked)}
                    style={{ width: 20, height: 20, accentColor: 'var(--acc)' }}
                  />
                  <span>
                    Override plain-English mapping with custom λ / μ / B
                  </span>
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    Quality scale λ = {lambdaVal} ($/utility unit)
                  </span>
                  <input
                    type="range"
                    min={40}
                    max={180}
                    step={5}
                    disabled={!advancedEnabled}
                    value={lambdaVal}
                    onChange={(e) => setLambdaVal(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    Satiation decay μ = {muVal.toFixed(2)}
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.45}
                    step={0.01}
                    disabled={!advancedEnabled}
                    value={muVal}
                    onChange={(e) => setMuVal(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    Hop friction penalty B = ${bVal}
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    step={5}
                    disabled={!advancedEnabled}
                    value={bVal}
                    onChange={(e) => setBVal(Number(e.target.value))}
                  />
                </label>
              </div>
            ) : null}
          </div>

          <div
            style={{
              marginTop: 18,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <button
              type="button"
              className="fc-btn-primary"
              disabled={loading}
              aria-busy={loading}
              onClick={() => void runSolve()}
            >
              {loading ? 'Solving Pareto frontier...' : 'Build Pareto Frontier'}
            </button>
            <button type="button" onClick={() => void handleCopyDreamPlanCode()}>
              Copy Plan Code
            </button>
          </div>
          <div
            style={{
              marginTop: 10,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <input
              type="text"
              className="fc-field-input"
              aria-label="Dream Flow Plan Code"
              placeholder="Paste TBP1 Plan Code to reload saved Dream Flow inputs..."
              value={planCodeInput}
              onChange={(e) => setPlanCodeInput(e.target.value)}
              style={{
                flex: '1 1 220px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 13,
              }}
            />
            <button type="button" onClick={handleLoadDreamPlanCode}>
              Load Plan Code
            </button>
          </div>
          {planCodeStatus ? (
            <p
              aria-live="polite"
              style={{ fontSize: 13, color: 'var(--mut)', marginTop: 6 }}
            >
              {planCodeStatus}
            </p>
          ) : null}

          {/* Actionable Solver Error Alert */}
          {errorMsg ? (
            <div className="fc-alert-error" role="alert">
              <p className="fc-alert-error-title">
                <span aria-hidden="true">⚠ </span>Could not complete optimization
              </p>
              <p className="fc-alert-error-body">{errorMsg}</p>
              <div className="fc-alert-actions">
                <button
                  type="button"
                  className="fc-btn-primary"
                  onClick={() => void runSolve()}
                >
                  Retry solve
                </button>
                <button type="button" onClick={handleResetForm}>
                  Reset form
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Accessible Loading Skeleton */}
        {loading ? (
          <section
            className="fc-skeleton-wrap"
            aria-busy="true"
            aria-label="Loading optimization results"
          >
            <div
              className="fc-skeleton-status"
              role="status"
              aria-live="polite"
            >
              Building Pareto frontier, sampling weekday date windows, and
              computing re-optimized marginals...
            </div>
            <div className="fc-grid" aria-hidden="true">
              {[0, 1, 2].map((idx) => (
                <div className="fc-skeleton-card" key={idx}>
                  <div className="fc-skeleton-bar" style={{ width: '62%' }} />
                  <div className="fc-skeleton-bar" style={{ width: '85%' }} />
                  <div className="fc-skeleton-bar" style={{ width: '48%' }} />
                  <div className="fc-skeleton-bar" style={{ width: '74%' }} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Pre-Solve Blank-Slate Empty State Preview (NO default cities) */}
        {!loading && !result ? (
          <section
            className="fc-empty-state"
            aria-label="What the optimizer generates"
          >
            <h3>Ready when you describe your trip</h3>
            <p>
              Enter your blank-slate trip description above and select{' '}
              <strong>Build Pareto Frontier</strong> to generate{' '}
              {showDev
                ? 'three quarantined modeled outputs with explicit give-ups:'
                : 'three modeled itinerary options with clear tradeoffs:'}
            </p>
            <div className="fc-preview-grid">
              <div className="fc-preview-card">
                <strong>1. Pareto frontier</strong>
                <span>
                  Top ranked multi-city itinerary shapes (Classic &amp; Reveal
                  tags), modeled total estimates, and exact give-ups per choice.
                </span>
              </div>
              <div className="fc-preview-card">
                <strong>2. Worth deciding</strong>
                <span>
                  Re-optimized marginal cost vs. net value tradeoffs so you can
                  see which decisions actually move the needle.
                </span>
              </div>
              <div className="fc-preview-card">
                <strong>3. Extension scout</strong>
                <span>
                  Nearby &lt;2h flight or ≤3h rail side-trips with{' '}
                  {showDev
                    ? 'explicit give-ups and strict gap/estimate quarantine labels.'
                    : 'clear tradeoffs and cost notes.'}
                </span>
              </div>
            </div>
          </section>
        ) : null}

        {/* Results: Top 5 Date Ranges + Worth Deciding + Pareto Frontier + Extension Scout */}
        {!loading && result ? (
          <div style={{ display: 'grid', gap: 20, marginTop: 20 }}>
            {showDev ? (
              <section className="fc-extrap-banner" role="status">
                <strong>Quarantined Modeled Output:</strong>{' '}
                {result.truthDisclaimer}
              </section>
            ) : null}

            {/* Top Date Ranges */}
            <section className="fc-truth-note" aria-label="Top date ranges">
              <h2 style={{ fontSize: 22, marginBottom: 10 }}>
                Top 5 Date Ranges (all weekdays sampled)
              </h2>
              <div className="fc-chips">
                {result.topDateRanges.map((dr) => (
                  <button
                    key={dr.id}
                    type="button"
                    className="fc-chip"
                    onClick={() => {
                      setStartDate(dr.startDate);
                      setEndDate(dr.endDate);
                      void runSolve(dr.startDate, dr.endDate);
                    }}
                  >
                    {dr.label} ({formatSignedUsd(dr.modeledDeltaUsd)} modeled ·{' '}
                    {dr.weekdayNote})
                  </button>
                ))}
              </div>
            </section>

            {/* Worth Deciding */}
            {result.worthDeciding && result.worthDeciding.length > 0 ? (
              <section className="fc-truth-note" aria-label="Worth deciding">
                <h2 style={{ fontSize: 22, marginBottom: 10 }}>
                  Worth deciding
                </h2>
                <div style={{ display: 'grid', gap: 8 }}>
                  {result.worthDeciding.map((wd, idx) => (
                    <div
                      key={`${wd.question}-${idx}`}
                      style={{
                        padding: 12,
                        border: '1px solid var(--line)',
                        borderRadius: 12,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <strong>{wd.question}</strong> · Marginal cost{' '}
                      {formatSignedUsd(wd.marginalCostUsd)} · Net value{' '}
                      {formatSignedUsd(wd.marginalValueUsd)}
                      <div style={{ fontSize: 13, color: 'var(--mut)', marginTop: 2 }}>
                        Give-up: {wd.giveUp}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Pareto Frontier (top 3-4 ranked itineraries with Classic / Reveal tags) */}
            <section aria-label="Pareto frontier">
              <h2>Top Ranked Itineraries (Pareto Frontier)</h2>
              <hr className="motif" aria-hidden="true" />
              <div className="fc-grid">
                {result.paretoFrontier.slice(0, 4).map((cand) => (
                  <div className="fc-card" key={cand.id}>
                    <div className="fc-card-top">
                      <div className="fc-card-title">
                        <div className="fc-city-name">{cand.label}</div>
                        <div className="fc-city-sub">
                          {cand.stops
                            .map((s) => `${s.city} ${s.nights}n`)
                            .join(' → ')}
                        </div>
                      </div>
                      <div className="fc-price-col">
                        <div className="fc-price-big">
                          {formatUsd(cand.modeledTotalUsd)}
                        </div>
                        <div className="fc-price-sub">modeled estimate</div>
                      </div>
                    </div>
                    <p className="fc-sensory">
                      <strong>Give-up:</strong> {cand.giveUp}
                    </p>
                    <div className="fc-badges">
                      <span className="fc-badge aligned">
                        {cand.routeTag ?? 'Classic'}
                      </span>
                      <span className="fc-badge gap">
                        Quarantined · {cand.truthLabel}
                      </span>
                      <span className="fc-badge">
                        Marginal: {formatSignedUsd(cand.marginalUsd)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Extension Scout */}
            <section className="fc-truth-note" aria-label="Extension scout">
              <h2 style={{ fontSize: 22, marginBottom: 10 }}>
                Extension Scout (nearby &lt;2h flight / ≤3h rail)
              </h2>
              <div style={{ display: 'grid', gap: 10 }}>
                {result.extensionScout.map((ext) => (
                  <div
                    key={ext.id}
                    style={{
                      padding: 12,
                      border: '1px solid var(--line)',
                      borderRadius: 12,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <strong>{ext.city}</strong> · {ext.transitLabel}{' '}
                    <span className="fc-badge gap">{ext.truthLabel}</span>
                    <div
                      style={{
                        fontSize: 13,
                        color: 'var(--mut)',
                        marginTop: 4,
                      }}
                    >
                      <strong>Give-up:</strong> {ext.giveUp} ·{' '}
                      {ext.modeledMarginalUsd !== null
                        ? `Modeled marginal: +${formatUsd(ext.modeledMarginalUsd)} (excluded from verified totals)`
                        : 'Unpriced gap — verify live fares'}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
