import {
  CapacityOverlapEngine,
  PolicyEvaluator,
  type EffectivePolicy,
  type OverlapTaskInput,
} from '@boardsync/shared';

export const EXTERNAL_MASKED_PROJECT_ID = 'EXTERNAL_MASKED';
export const EXTERNAL_MASKED_PROJECT_NAME = 'External Project (Restricted)';
export const EXTERNAL_MASKED_TASK_TITLE = 'External Commitment';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Privacy-Preserving Cross-Project Overlap Masker (BR-OV-01, SECURITY-08, PROP-PRIV-01):
 * - When a user views their own timeline (`viewerUserId === targetUserId`), all tasks are visible.
 * - When a PM/Lead/Admin views another member's timeline, any task from a project where the
 *   viewer lacks `TEAM_ONLY` or `ALL_TEAMS` visibility is masked so confidential project/task
 *   metadata NEVER leaks, while exact hours and dates are preserved for overload detection.
 */
export function maskUnauthorizedOverlapTasks(
  tasks: readonly OverlapTaskInput[],
  viewerPolicy: EffectivePolicy,
  viewerUserId: string,
  targetUserId: string,
): OverlapTaskInput[] {
  if (viewerUserId === targetUserId) {
    return tasks.map((t) => ({ ...t }));
  }

  return tasks.map((task, idx) => {
    const scope = PolicyEvaluator.getEffectiveVisibilityForProject(viewerPolicy, task.projectId);
    if (scope === 'TEAM_ONLY' || scope === 'ALL_TEAMS') {
      return { ...task };
    }

    return {
      ...task,
      id: `external-masked-${idx + 1}`,
      projectId: EXTERNAL_MASKED_PROJECT_ID,
      projectName: EXTERNAL_MASKED_PROJECT_NAME,
      title: EXTERNAL_MASKED_TASK_TITLE,
    };
  });
}

export interface SprintSnapshotRecord {
  snapshotDate: string; // YYYY-MM-DD
  totalRemainingWork: number;
  totalCompletedWork: number;
  totalScopeWork: number;
}

export interface BurndownPointDTO {
  date: string;
  idealRemaining: number;
  actualRemaining: number | null;
  completedWork: number | null;
  scopeWork: number | null;
  isLiveProjection: boolean;
}

export interface BuildBurndownInput {
  sprintStartDate: string; // YYYY-MM-DD
  sprintEndDate: string; // YYYY-MM-DD
  teamOffDates: readonly string[];
  snapshots: readonly SprintSnapshotRecord[];
  livePoint?: SprintSnapshotRecord | undefined;
}

/**
 * Builds Sprint Burndown & Burnup series with strictly monotonic Ideal Trendline (`PROP-BURN-01`)
 * and optional real-time live projection when today's snapshot has not yet been recorded (Q2 = A).
 */
export function buildBurndownSeries(input: BuildBurndownInput): BurndownPointDTO[] {
  const workingDays = CapacityOverlapEngine.listWorkingDays(
    input.sprintStartDate,
    input.sprintEndDate,
    new Set(input.teamOffDates),
  );
  if (workingDays.length === 0) {
    return [];
  }

  const snapshotByDate = new Map<string, SprintSnapshotRecord>();
  for (const snap of input.snapshots) {
    snapshotByDate.set(snap.snapshotDate, snap);
  }

  const sortedSnaps = [...input.snapshots].sort((a, b) =>
    a.snapshotDate.localeCompare(b.snapshotDate),
  );
  const initialScope = Math.max(
    0,
    round2(sortedSnaps[0]?.totalScopeWork ?? input.livePoint?.totalScopeWork ?? 0),
  );

  const count = workingDays.length;
  const series: BurndownPointDTO[] = [];

  for (let i = 0; i < count; i++) {
    const date = workingDays[i]!;
    const idealRemaining =
      count === 1
        ? 0
        : i === count - 1
          ? 0
          : Math.max(0, round2(initialScope * (1 - i / (count - 1))));

    const snap = snapshotByDate.get(date);
    if (snap) {
      series.push({
        date,
        idealRemaining,
        actualRemaining: Math.max(0, round2(snap.totalRemainingWork)),
        completedWork: Math.max(0, round2(snap.totalCompletedWork)),
        scopeWork: Math.max(0, round2(snap.totalScopeWork)),
        isLiveProjection: false,
      });
    } else if (input.livePoint && input.livePoint.snapshotDate === date) {
      series.push({
        date,
        idealRemaining,
        actualRemaining: Math.max(0, round2(input.livePoint.totalRemainingWork)),
        completedWork: Math.max(0, round2(input.livePoint.totalCompletedWork)),
        scopeWork: Math.max(0, round2(input.livePoint.totalScopeWork)),
        isLiveProjection: true,
      });
    } else {
      series.push({
        date,
        idealRemaining,
        actualRemaining: null,
        completedWork: null,
        scopeWork: null,
        isLiveProjection: false,
      });
    }
  }

  // Q2 = A: If livePoint exists and didn't land on a sprint working day (e.g. pre-sprint or weekend),
  // project it onto the first open slot when no historical snapshots exist yet.
  if (input.livePoint && !series.some((p) => p.actualRemaining !== null)) {
    const first = series[0]!;
    series[0] = {
      ...first,
      actualRemaining: Math.max(0, round2(input.livePoint.totalRemainingWork)),
      completedWork: Math.max(0, round2(input.livePoint.totalCompletedWork)),
      scopeWork: Math.max(0, round2(input.livePoint.totalScopeWork)),
      isLiveProjection: true,
    };
  }

  return series;
}

export type TeamWorkloadRiskLevel = 'CRITICAL' | 'WARNING' | 'HEALTHY';

export type TeamWorkloadAlertReason =
  | 'OVERLOADED_DAYS'
  | 'MULTI_PROJECT_OVERLAP'
  | 'HIGH_DAILY_LOAD'
  | 'HAS_RESTRICTED_EXTERNAL_WORK';

export interface MemberWorkloadRiskMetrics {
  overloadedDaysCount: number;
  multiProjectOverlapDaysCount: number;
  peakUtilizationPercent: number;
  avgUtilizationPercent: number;
  hasRestrictedExternalWork: boolean;
}

export interface SortableTeamWorkloadEntry {
  displayName: string;
  riskLevel: TeamWorkloadRiskLevel;
  overloadedDaysCount: number;
  peakUtilizationPercent: number;
  multiProjectOverlapDaysCount: number;
  avgUtilizationPercent: number;
  totalRemainingHours: number;
}

const RISK_WEIGHT: Record<TeamWorkloadRiskLevel, number> = {
  CRITICAL: 0,
  WARNING: 1,
  HEALTHY: 2,
};

/**
 * Classifies a team member's workload risk level & alert reasons for PM prioritization:
 * - CRITICAL: one or more days exceed the member's daily personal capacity (`overloadedDaysCount > 0`)
 * - WARNING: no overloaded days yet, but member has cross-project overlap OR high load (>= 85%)
 * - HEALTHY: balanced workload with available headroom
 */
export function classifyMemberWorkloadRisk(metrics: MemberWorkloadRiskMetrics): {
  riskLevel: TeamWorkloadRiskLevel;
  alertReasons: TeamWorkloadAlertReason[];
} {
  const alertReasons: TeamWorkloadAlertReason[] = [];

  if (metrics.overloadedDaysCount > 0) {
    alertReasons.push('OVERLOADED_DAYS');
  }
  if (metrics.multiProjectOverlapDaysCount > 0) {
    alertReasons.push('MULTI_PROJECT_OVERLAP');
  }
  if (metrics.peakUtilizationPercent >= 85 || metrics.avgUtilizationPercent >= 85) {
    alertReasons.push('HIGH_DAILY_LOAD');
  }
  if (metrics.hasRestrictedExternalWork) {
    alertReasons.push('HAS_RESTRICTED_EXTERNAL_WORK');
  }

  let riskLevel: TeamWorkloadRiskLevel = 'HEALTHY';
  if (metrics.overloadedDaysCount > 0) {
    riskLevel = 'CRITICAL';
  } else if (
    metrics.multiProjectOverlapDaysCount > 0 ||
    metrics.peakUtilizationPercent >= 85 ||
    metrics.avgUtilizationPercent >= 85
  ) {
    riskLevel = 'WARNING';
  }

  return { riskLevel, alertReasons };
}

/**
 * Deterministic priority sort so PMs immediately see overloaded & heavily-loaded members first.
 */
export function sortTeamWorkloadByPriority<T extends SortableTeamWorkloadEntry>(
  entries: readonly T[],
): T[] {
  return [...entries].sort((a, b) => {
    const riskDiff = RISK_WEIGHT[a.riskLevel] - RISK_WEIGHT[b.riskLevel];
    if (riskDiff !== 0) return riskDiff;

    if (b.overloadedDaysCount !== a.overloadedDaysCount) {
      return b.overloadedDaysCount - a.overloadedDaysCount;
    }
    if (b.peakUtilizationPercent !== a.peakUtilizationPercent) {
      return b.peakUtilizationPercent - a.peakUtilizationPercent;
    }
    if (b.multiProjectOverlapDaysCount !== a.multiProjectOverlapDaysCount) {
      return b.multiProjectOverlapDaysCount - a.multiProjectOverlapDaysCount;
    }
    if (b.avgUtilizationPercent !== a.avgUtilizationPercent) {
      return b.avgUtilizationPercent - a.avgUtilizationPercent;
    }
    if (b.totalRemainingHours !== a.totalRemainingHours) {
      return b.totalRemainingHours - a.totalRemainingHours;
    }
    return a.displayName.localeCompare(b.displayName);
  });
}
