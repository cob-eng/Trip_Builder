/**
 * Pure Neon Free Tier Quota Threshold Evaluator (1 GB storage, 100 CU-hrs, 5 GB egress).
 * Alerts at 70% capacity and enables modeled-row shedding / hydration pause at 85%.
 */
export const NEON_WARN_STORAGE_MB = 700;
export const NEON_CRITICAL_STORAGE_MB = 850;
export const NEON_WARN_CU_HRS = 70;
export const NEON_CRITICAL_CU_HRS = 85;
export const NEON_WARN_EGRESS_GB = 3.5;
export const NEON_CRITICAL_EGRESS_GB = 4.25;

export interface NeonQuotaMetricsInput {
  readonly storageMb: number;
  readonly computeCuHours: number;
  readonly egressGb: number;
}

export interface NeonQuotaAssessment {
  readonly storageWarning: boolean;
  readonly storageCritical: boolean;
  readonly shouldShedModeledRows: boolean;
  readonly shouldPauseHydration: boolean;
  readonly warnings: readonly string[];
  readonly criticals: readonly string[];
}

export function evaluateNeonQuotaThresholds(
  metrics: NeonQuotaMetricsInput,
): NeonQuotaAssessment {
  const warnings: string[] = [];
  const criticals: string[] = [];
  const storageMb = Number(metrics.storageMb ?? 0);
  const computeCuHours = Number(metrics.computeCuHours ?? 0);
  const egressGb = Number(metrics.egressGb ?? 0);

  if (storageMb >= NEON_CRITICAL_STORAGE_MB) {
    criticals.push(
      `storage ${storageMb} MB >= ${NEON_CRITICAL_STORAGE_MB} MB (85% Neon cap)`,
    );
  } else if (storageMb >= NEON_WARN_STORAGE_MB) {
    warnings.push(
      `storage ${storageMb} MB >= ${NEON_WARN_STORAGE_MB} MB (70% Neon cap)`,
    );
  }

  if (computeCuHours >= NEON_CRITICAL_CU_HRS) {
    criticals.push(
      `compute ${computeCuHours} CU-hrs >= ${NEON_CRITICAL_CU_HRS} CU-hrs (85% Neon cap)`,
    );
  } else if (computeCuHours >= NEON_WARN_CU_HRS) {
    warnings.push(
      `compute ${computeCuHours} CU-hrs >= ${NEON_WARN_CU_HRS} CU-hrs (70% Neon cap)`,
    );
  }

  if (egressGb >= NEON_CRITICAL_EGRESS_GB) {
    criticals.push(
      `egress ${egressGb} GB >= ${NEON_CRITICAL_EGRESS_GB} GB (85% Neon cap)`,
    );
  } else if (egressGb >= NEON_WARN_EGRESS_GB) {
    warnings.push(
      `egress ${egressGb} GB >= ${NEON_WARN_EGRESS_GB} GB (70% Neon cap)`,
    );
  }

  return {
    storageWarning: storageMb >= NEON_WARN_STORAGE_MB,
    storageCritical: storageMb >= NEON_CRITICAL_STORAGE_MB,
    shouldShedModeledRows: storageMb >= NEON_CRITICAL_STORAGE_MB,
    shouldPauseHydration:
      computeCuHours >= NEON_CRITICAL_CU_HRS || egressGb >= NEON_CRITICAL_EGRESS_GB,
    warnings,
    criticals,
  };
}
