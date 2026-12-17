/**
 * Gemini API Tier 1 Budget & Free-Grounding Guardrail.
 *
 * Protects the one-time $5 AI Studio Prepay deposit and $10/mo rolling Google AI Pro
 * developer credit by enforcing:
 *   1. Soft monthly token/media spend ceiling (`LLM_MONTHLY_SOFT_BUDGET_CENTS`, default 850 = $8.50/mo)
 *   2. Priority-tiered shedding:
 *      - Priority 1 (Reserved $2.50/mo floor): live_intent_parse
 *      - Priority 2 (Capped $3.00/mo): offline_enrichment / batch_scoring
 *      - Priority 3 (Capped $3.00/mo): narrative_explanation / artwork
 *   3. Free-tier grounding caps (default 4,500/mo each for Search and Maps, leaving 500-call buffer under 5,000/mo)
 */

export type LlmTaskPriority = 1 | 2 | 3;

export type LlmBudgetTask =
  | 'live_intent_parse'
  | 'offline_enrichment'
  | 'batch_scoring'
  | 'narrative_explanation';

export type GroundingKind = 'none' | 'search' | 'maps';

export interface LlmBudgetGuardOptions {
  readonly softBudgetCents?: number | undefined;
  readonly priority1ReserveCents?: number | undefined;
  readonly priority2CapCents?: number | undefined;
  readonly priority3CapCents?: number | undefined;
  readonly searchGroundingMonthlyCap?: number | undefined;
  readonly mapsGroundingMonthlyCap?: number | undefined;
  readonly monthKey?: string | undefined;
}

export interface LlmBudgetDecision {
  readonly allowed: boolean;
  readonly reason: string | null;
  readonly priority: LlmTaskPriority;
  readonly remainingMonthlyCents: number;
}

export interface LlmUsageRecord {
  readonly task: LlmBudgetTask;
  readonly estimatedCents: number;
  readonly grounding?: GroundingKind | undefined;
  readonly promptTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
}

export interface LlmBudgetSnapshot {
  readonly monthKey: string;
  readonly softBudgetCents: number;
  readonly spentTotalCents: number;
  readonly spentByPriorityCents: Readonly<Record<LlmTaskPriority, number>>;
  readonly searchGroundingCalls: number;
  readonly searchGroundingCap: number;
  readonly mapsGroundingCalls: number;
  readonly mapsGroundingCap: number;
  readonly priority2Shed: boolean;
  readonly priority3Shed: boolean;
}

export const DEFAULT_SOFT_BUDGET_CENTS = 850;
export const DEFAULT_PRIORITY1_RESERVE_CENTS = 250;
export const DEFAULT_PRIORITY2_CAP_CENTS = 300;
export const DEFAULT_PRIORITY3_CAP_CENTS = 300;
export const DEFAULT_SEARCH_GROUNDING_CAP = 4_500;
export const DEFAULT_MAPS_GROUNDING_CAP = 4_500;

export function currentUtcMonthKey(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function resolveTaskPriority(task: LlmBudgetTask): LlmTaskPriority {
  switch (task) {
    case 'live_intent_parse':
      return 1;
    case 'offline_enrichment':
    case 'batch_scoring':
      return 2;
    case 'narrative_explanation':
      return 3;
  }
}

function parsePositiveIntEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(max, parsed);
}

export function estimateGeminiFlashLiteCostCents(
  promptTokens: number,
  outputTokens: number,
  isBatchApi: boolean = false,
): number {
  // Conservative upper-bound Flash-Lite Tier 1 estimate (~$0.10/1M in, ~$0.40/1M out; 50% off Batch)
  const rawUsd =
    (Math.max(0, promptTokens) / 1_000_000) * 0.10 +
    (Math.max(0, outputTokens) / 1_000_000) * 0.40;
  const discountedUsd = isBatchApi ? rawUsd * 0.5 : rawUsd;
  return Math.max(0, Number((discountedUsd * 100).toFixed(4)));
}

export class LlmBudgetGuard {
  readonly softBudgetCents: number;
  readonly priority1ReserveCents: number;
  readonly priority2CapCents: number;
  readonly priority3CapCents: number;
  readonly searchGroundingCap: number;
  readonly mapsGroundingCap: number;

  private monthKey: string;
  private spentTotalCents = 0;
  private spentByPriority: Record<LlmTaskPriority, number> = { 1: 0, 2: 0, 3: 0 };
  private searchCalls = 0;
  private mapsCalls = 0;

  constructor(options: LlmBudgetGuardOptions = {}) {
    this.softBudgetCents =
      options.softBudgetCents ??
      parsePositiveIntEnv('LLM_MONTHLY_SOFT_BUDGET_CENTS', DEFAULT_SOFT_BUDGET_CENTS, 10_000);
    this.priority1ReserveCents = Math.min(
      this.softBudgetCents,
      options.priority1ReserveCents ?? DEFAULT_PRIORITY1_RESERVE_CENTS,
    );
    this.priority2CapCents = options.priority2CapCents ?? DEFAULT_PRIORITY2_CAP_CENTS;
    this.priority3CapCents = options.priority3CapCents ?? DEFAULT_PRIORITY3_CAP_CENTS;
    this.searchGroundingCap =
      options.searchGroundingMonthlyCap ??
      parsePositiveIntEnv('LLM_SEARCH_GROUNDING_MONTHLY_CAP', DEFAULT_SEARCH_GROUNDING_CAP, 5_000);
    this.mapsGroundingCap =
      options.mapsGroundingMonthlyCap ??
      parsePositiveIntEnv('LLM_MAPS_GROUNDING_MONTHLY_CAP', DEFAULT_MAPS_GROUNDING_CAP, 5_000);
    this.monthKey = options.monthKey ?? currentUtcMonthKey();
  }

  private rolloverIfNeeded(now: Date = new Date()): void {
    const current = currentUtcMonthKey(now);
    if (current !== this.monthKey) {
      this.monthKey = current;
      this.spentTotalCents = 0;
      this.spentByPriority = { 1: 0, 2: 0, 3: 0 };
      this.searchCalls = 0;
      this.mapsCalls = 0;
    }
  }

  canExecute(
    task: LlmBudgetTask,
    estimatedCents: number = 0.25,
    grounding: GroundingKind = 'none',
    now: Date = new Date(),
  ): LlmBudgetDecision {
    this.rolloverIfNeeded(now);
    const priority = resolveTaskPriority(task);
    const est = Math.max(0, estimatedCents);
    const remaining = Math.max(0, this.softBudgetCents - this.spentTotalCents);

    if (grounding === 'search' && this.searchCalls + 1 > this.searchGroundingCap) {
      return {
        allowed: false,
        reason: `Monthly Search grounding safety cap reached (${this.searchCalls}/${this.searchGroundingCap}).`,
        priority,
        remainingMonthlyCents: remaining,
      };
    }

    if (grounding === 'maps' && this.mapsCalls + 1 > this.mapsGroundingCap) {
      return {
        allowed: false,
        reason: `Monthly Maps grounding safety cap reached (${this.mapsCalls}/${this.mapsGroundingCap}).`,
        priority,
        remainingMonthlyCents: remaining,
      };
    }

    if (this.spentTotalCents + est > this.softBudgetCents) {
      return {
        allowed: false,
        reason: `Monthly LLM soft budget ceiling reached ($${(this.softBudgetCents / 100).toFixed(2)}).`,
        priority,
        remainingMonthlyCents: remaining,
      };
    }

    // Reserve Priority 1 headroom so background P2/P3 tasks never starve live intent parsing
    if (priority > 1) {
      const reserveNeeded = Math.max(0, this.priority1ReserveCents - this.spentByPriority[1]);
      const availableForNonCritical = this.softBudgetCents - this.spentTotalCents - reserveNeeded;
      if (est > availableForNonCritical) {
        return {
          allowed: false,
          reason: `Shedding Priority ${priority} (${task}) to protect Priority 1 intent-parse reserve.`,
          priority,
          remainingMonthlyCents: remaining,
        };
      }
      if (priority === 2 && this.spentByPriority[2] + est > this.priority2CapCents) {
        return {
          allowed: false,
          reason: `Priority 2 monthly cap reached ($${(this.priority2CapCents / 100).toFixed(2)}).`,
          priority,
          remainingMonthlyCents: remaining,
        };
      }
      if (priority === 3 && this.spentByPriority[3] + est > this.priority3CapCents) {
        return {
          allowed: false,
          reason: `Priority 3 monthly cap reached ($${(this.priority3CapCents / 100).toFixed(2)}).`,
          priority,
          remainingMonthlyCents: remaining,
        };
      }
    }

    return {
      allowed: true,
      reason: null,
      priority,
      remainingMonthlyCents: remaining,
    };
  }

  recordUsage(usage: LlmUsageRecord, now: Date = new Date()): LlmBudgetSnapshot {
    this.rolloverIfNeeded(now);
    const priority = resolveTaskPriority(usage.task);
    const cents = Math.max(0, usage.estimatedCents);
    this.spentTotalCents = Number((this.spentTotalCents + cents).toFixed(4));
    this.spentByPriority[priority] = Number((this.spentByPriority[priority] + cents).toFixed(4));

    if (usage.grounding === 'search') {
      this.searchCalls += 1;
    } else if (usage.grounding === 'maps') {
      this.mapsCalls += 1;
    }

    return this.getSnapshot();
  }

  getSnapshot(): LlmBudgetSnapshot {
    const reserveNeeded = Math.max(0, this.priority1ReserveCents - this.spentByPriority[1]);
    const nonCriticalRemaining = Math.max(
      0,
      this.softBudgetCents - this.spentTotalCents - reserveNeeded,
    );
    return {
      monthKey: this.monthKey,
      softBudgetCents: this.softBudgetCents,
      spentTotalCents: this.spentTotalCents,
      spentByPriorityCents: { ...this.spentByPriority },
      searchGroundingCalls: this.searchCalls,
      searchGroundingCap: this.searchGroundingCap,
      mapsGroundingCalls: this.mapsCalls,
      mapsGroundingCap: this.mapsGroundingCap,
      priority2Shed:
        nonCriticalRemaining <= 0 || this.spentByPriority[2] >= this.priority2CapCents,
      priority3Shed:
        nonCriticalRemaining <= 0 || this.spentByPriority[3] >= this.priority3CapCents,
    };
  }
}

let sharedLlmBudgetGuard: LlmBudgetGuard | null = null;

export function getSharedLlmBudgetGuard(): LlmBudgetGuard {
  if (!sharedLlmBudgetGuard) {
    sharedLlmBudgetGuard = new LlmBudgetGuard();
  }
  return sharedLlmBudgetGuard;
}

export function resetSharedLlmBudgetGuardForTests(): void {
  sharedLlmBudgetGuard = null;
}
