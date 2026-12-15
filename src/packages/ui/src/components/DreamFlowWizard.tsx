'use client';

import React, { useMemo, useState } from 'react';
import type {
  DreamElicitationAnswers,
  DreamRewardInput,
} from '../types.js';
import { formatUsd } from '../exporters/csv-export.js';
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
}: DreamFlowWizardProps): React.JSX.Element {
  // Blank-slate entry: NO default destination, NO personal balances
  const [dreamPrompt, setDreamPrompt] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('2027-06-03');
  const [endDate, setEndDate] = useState<string>('2027-06-15');
  const [nights, setNights] = useState<number>(12);
  const [travelers, setTravelers] = useState<number>(2);
  const [checkedBags, setCheckedBags] = useState<number>(1);
  const [sitTogether, setSitTogether] = useState<boolean>(true);
  const [timeValuePerHourUsd, setTimeValuePerHourUsd] = useState<number>(34);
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
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [result, setResult] = useState<SolveResponseView | null>(null);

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

  async function runSolve(overrideStart?: string, overrideEnd?: string): Promise<void> {
    if (!dreamPrompt.trim()) {
      setErrorMsg(
        'Tell us where you want to go or the vibe you are dreaming of first.'
      );
      return;
    }
    setErrorMsg('');
    setLoading(true);

    const payload: DreamElicitationAnswers = {
      dreamPrompt: dreamPrompt.trim(),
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
    setTimeValuePerHourUsd(p.timeValuePerHourUsd ?? 34);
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
    setPlanCodeStatus('Restored Dream Flow inputs losslessly.');
  }

  return (
    <div className="fc-shell">
      <main className="fc-wrap">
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
            <label style={{ display: 'grid', gap: 6 }}>
              <strong>Describe your dream trip</strong>
              <textarea
                rows={3}
                value={dreamPrompt}
                onChange={(e) => setDreamPrompt(e.target.value)}
                placeholder="e.g. 12 days in early summer — great food, walkable old towns, coastal scenery, open to two or three cities..."
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1.5px solid var(--line)',
                  background: 'var(--bg)',
                  color: 'var(--ink)',
                  font: 'inherit',
                }}
              />
            </label>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
              }}
            >
              <label style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Date range start</strong>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  style={{
                    minHeight: 44,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                    font: 'inherit',
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Date range end</strong>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  style={{
                    minHeight: 44,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                    font: 'inherit',
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Nights</strong>
                <input
                  type="number"
                  min={3}
                  max={28}
                  value={nights}
                  onChange={(e) => setNights(Number(e.target.value) || 7)}
                  style={{
                    minHeight: 44,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                    font: 'inherit',
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Travelers</strong>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={travelers}
                  onChange={(e) => setTravelers(Number(e.target.value) || 1)}
                  style={{
                    minHeight: 44,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                    font: 'inherit',
                  }}
                />
              </label>
              <div style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Checked bags</strong>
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
              <label style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                <strong>Time value ($/hr)</strong>
                <input
                  type="number"
                  min={0}
                  max={250}
                  value={timeValuePerHourUsd}
                  onChange={(e) =>
                    setTimeValuePerHourUsd(Math.max(0, Number(e.target.value) || 0))
                  }
                  style={{
                    minHeight: 44,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                    font: 'inherit',
                  }}
                />
              </label>
            </div>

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
                <span>Sit together on flights (include seat-selection terms when checking fares)</span>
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
                Your rewards ({rewards.length} added) {rewardsOpen ? '▲' : '▼'}
              </button>
              {rewardsOpen ? (
                <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--mut)' }}>
                    Optional: pick generic programs you plan to use. Nothing is
                    linked to personal accounts or stored externally.
                  </p>
                  <input
                    type="search"
                    className="fc-search"
                    placeholder="Filter reward programs..."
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
                      value={selectedProgramId}
                      onChange={(e) => setSelectedProgramId(e.target.value)}
                      style={{
                        minHeight: 44,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: '1.5px solid var(--line)',
                        background: 'var(--bg)',
                        color: 'var(--ink)',
                        font: 'inherit',
                      }}
                    >
                      {filteredPrograms.map((p) => (
                        <option key={p.programId} value={p.programId}>
                          {p.programName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Amount / credit (e.g. 60,000 pts)"
                      value={rewardAmountLabel}
                      onChange={(e) => setRewardAmountLabel(e.target.value)}
                      style={{
                        minHeight: 44,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: '1.5px solid var(--line)',
                        background: 'var(--bg)',
                        color: 'var(--ink)',
                        font: 'inherit',
                      }}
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
              <div className="fc-chips" style={{ marginTop: 6 }}>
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
              <div className="fc-chips" style={{ marginTop: 6 }}>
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
              <div className="fc-chips" style={{ marginTop: 6 }}>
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
              <div className="fc-chips" style={{ marginTop: 6 }}>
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
              <div className="fc-chips" style={{ marginTop: 6 }}>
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
          <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((o) => !o)}
            >
              Advanced Mode (utility λ / μ / B){' '}
              {advancedOpen ? '▲' : '▼'}
            </button>
            {advancedOpen ? (
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={advancedEnabled}
                    onChange={(e) => setAdvancedEnabled(e.target.checked)}
                  />
                  <span>Override plain-English mapping with custom λ / μ / B</span>
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                  <span>Quality scale λ = {lambdaVal} ($/utility unit)</span>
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
                  <span>Satiation decay μ = {muVal.toFixed(2)}</span>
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
                  <span>Hop friction penalty B = ${bVal}</span>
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
              aria-pressed="true"
              disabled={loading}
              onClick={() => void runSolve()}
              style={{ minHeight: 48, padding: '12px 24px', fontSize: 15 }}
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
              aria-label="Dream Flow Plan Code"
              placeholder="Paste TBP1 Plan Code to reload saved Dream Flow inputs..."
              value={planCodeInput}
              onChange={(e) => setPlanCodeInput(e.target.value)}
              style={{
                flex: '1 1 220px',
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1.5px solid var(--line)',
                background: 'var(--bg)',
                color: 'var(--ink)',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 13,
              }}
            />
            <button type="button" onClick={handleLoadDreamPlanCode}>
              Load Plan Code
            </button>
          </div>
          {planCodeStatus ? (
            <p style={{ fontSize: 13, color: 'var(--mut)', marginTop: 6 }}>
              {planCodeStatus}
            </p>
          ) : null}
          {errorMsg ? (
            <p style={{ color: 'var(--warn)', marginTop: 8 }}>{errorMsg}</p>
          ) : null}
        </section>

        {/* Results: Top 5 Date Ranges + Pareto Frontier + Extension Scout */}
        {result ? (
          <div style={{ display: 'grid', gap: 20, marginTop: 20 }}>
            <section className="fc-extrap-banner" role="status">
              <strong>Quarantined Modeled Output:</strong>{' '}
              {result.truthDisclaimer}
            </section>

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
                    {dr.label} ({dr.modeledDeltaUsd >= 0 ? '+' : ''}
                    {formatUsd(dr.modeledDeltaUsd)} modeled · {dr.weekdayNote})
                  </button>
                ))}
              </div>
            </section>

            {/* Worth Deciding */}
            {result.worthDeciding && result.worthDeciding.length > 0 ? (
              <section className="fc-truth-note" aria-label="Worth deciding">
                <h2 style={{ fontSize: 22, marginBottom: 10 }}>Worth deciding</h2>
                <div style={{ display: 'grid', gap: 8 }}>
                  {result.worthDeciding.map((wd, idx) => (
                    <div
                      key={`${wd.question}-${idx}`}
                      style={{
                        padding: 10,
                        border: '1px solid var(--line)',
                        borderRadius: 12,
                      }}
                    >
                      <strong>{wd.question}</strong> · Marginal cost{' '}
                      {wd.marginalCostUsd >= 0 ? '+' : ''}
                      {formatUsd(wd.marginalCostUsd)} · Net value{' '}
                      {wd.marginalValueUsd >= 0 ? '+' : ''}
                      {formatUsd(wd.marginalValueUsd)}
                      <div style={{ fontSize: 13, color: 'var(--mut)' }}>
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
                        Marginal: {cand.marginalUsd >= 0 ? '+' : ''}
                        {formatUsd(cand.marginalUsd)}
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
                    }}
                  >
                    <strong>{ext.city}</strong> · {ext.transitLabel}{' '}
                    <span className="fc-badge gap">{ext.truthLabel}</span>
                    <div style={{ fontSize: 13, color: 'var(--mut)', marginTop: 4 }}>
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
