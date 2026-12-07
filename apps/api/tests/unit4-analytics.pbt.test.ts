import { CapacityOverlapEngine, PolicyEvaluator, type OverlapTaskInput } from '@boardsync/shared';
import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  EXTERNAL_MASKED_PROJECT_ID,
  buildBurndownSeries,
  classifyMemberWorkloadRisk,
  maskUnauthorizedOverlapTasks,
  sortTeamWorkloadByPriority,
} from '../src/modules/sprints-capacity/analytics-rules.js';

function getPbtParams(): fc.Parameters<unknown> {
  const envRuns = Number(process.env.FC_NUM_RUNS);
  const numRuns =
    Number.isInteger(envRuns) && envRuns > 0 ? envRuns : process.env.CI === 'true' ? 250 : 100;
  const envSeed = process.env.FC_SEED !== undefined ? Number(process.env.FC_SEED) : undefined;
  const seed = Number.isInteger(envSeed) ? envSeed : Date.now() ^ (Math.random() * 0xffffffff);
  return {
    numRuns,
    seed,
    reporter: (details) => {
      if (details.failed) {
        console.error(
          `[PBT FAILURE] seed=${details.seed} numRuns=${details.numRuns} counterexample=${JSON.stringify(details.counterexample)}`,
        );
      }
    },
  };
}

describe('Unit 4 Privacy Overlap Masking & Burndown Trendline (Property-Based Tests)', () => {
  it('PROP-PRIV-01: unauthorized project metadata NEVER leaks while totalRemainingHours and overload days are 100% conserved', () => {
    const AUTHORIZED_PROJ = 'proj-authorized';
    const SECRET_PROJ = 'proj-secret-confidential';
    const SECRET_NAME = 'Top Secret M&A Integration';
    const SECRET_TITLE = 'Negotiate confidential acquisition terms';

    const pmPolicy = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'role-pm',
        roleName: 'PM',
        scopeType: 'PROJECT',
        projectId: AUTHORIZED_PROJ,
        visibilityScope: 'TEAM_ONLY',
        permissions: ['capacity.manage_team', 'analytics.view_team'],
      },
    ]);

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 4, max: 10 }),
        (authHours, secretHours, dailyCap) => {
          const rawTasks: OverlapTaskInput[] = [
            {
              id: 'task-auth-1',
              projectId: AUTHORIZED_PROJ,
              projectName: 'Core Payments',
              title: 'Build Checkout API',
              remainingWork: authHours,
              plannedStartDate: '2026-06-08',
              dueDate: '2026-06-12',
              sprintStartDate: '2026-06-08',
              sprintEndDate: '2026-06-12',
            },
            {
              id: 'task-secret-1',
              projectId: SECRET_PROJ,
              projectName: SECRET_NAME,
              title: SECRET_TITLE,
              remainingWork: secretHours,
              plannedStartDate: '2026-06-08',
              dueDate: '2026-06-12',
              sprintStartDate: '2026-06-08',
              sprintEndDate: '2026-06-12',
            },
          ];

          const maskedTasks = maskUnauthorizedOverlapTasks(
            rawTasks,
            pmPolicy,
            'pm-user-id',
            'member-user-id',
          );

          // Invariant 1: ZERO secret projectId / projectName / title in masked output
          const serialized = JSON.stringify(maskedTasks);
          if (
            serialized.includes(SECRET_PROJ) ||
            serialized.includes(SECRET_NAME) ||
            serialized.includes(SECRET_TITLE)
          ) {
            return false;
          }
          if (!maskedTasks.some((t) => t.projectId === EXTERNAL_MASKED_PROJECT_ID)) {
            return false;
          }

          // Invariant 2: Exact conservation of totalRemainingHours and overload days
          const rawTimeline = CapacityOverlapEngine.calculateCrossProjectOverlap({
            userId: 'member-user-id',
            defaultDailyHours: dailyCap,
            rangeStartDate: '2026-06-08',
            rangeEndDate: '2026-06-12',
            teamOffDatesByProject: {},
            personalOffDates: [],
            tasks: rawTasks,
          });
          const maskedTimeline = CapacityOverlapEngine.calculateCrossProjectOverlap({
            userId: 'member-user-id',
            defaultDailyHours: dailyCap,
            rangeStartDate: '2026-06-08',
            rangeEndDate: '2026-06-12',
            teamOffDatesByProject: {},
            personalOffDates: [],
            tasks: maskedTasks,
          });

          return (
            Math.abs(rawTimeline.totalRemainingHours - maskedTimeline.totalRemainingHours) < 0.01 &&
            rawTimeline.overloadedDaysCount === maskedTimeline.overloadedDaysCount &&
            rawTimeline.multiProjectOverlapDaysCount === maskedTimeline.multiProjectOverlapDaysCount
          );
        },
      ),
      getPbtParams(),
    );
  });

  it('PROP-BURN-01: Ideal Burndown trendline is monotonically non-increasing, non-negative, and ends at 0', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 1, max: 20 }),
        (scope, durationDays) => {
          const start = '2026-06-01'; // Monday
          const endDt = new Date('2026-06-01T00:00:00.000Z');
          endDt.setUTCDate(endDt.getUTCDate() + durationDays);
          const end = endDt.toISOString().slice(0, 10);

          const series = buildBurndownSeries({
            sprintStartDate: start,
            sprintEndDate: end,
            teamOffDates: [],
            snapshots: [
              {
                snapshotDate: start,
                totalRemainingWork: scope,
                totalCompletedWork: 0,
                totalScopeWork: scope,
              },
            ],
          });

          if (series.length === 0) return false;
          if (series[series.length - 1]!.idealRemaining !== 0) return false;
          if (series.length >= 2 && series[0]!.idealRemaining !== scope) return false;

          for (let i = 0; i < series.length; i++) {
            const val = series[i]!.idealRemaining;
            if (val < 0) return false;
            if (i > 0 && val > series[i - 1]!.idealRemaining) return false;
          }

          return true;
        },
      ),
      getPbtParams(),
    );
  });

  it('PROP-PM-RADAR-01: sortTeamWorkloadByPriority ALWAYS ranks CRITICAL before WARNING before HEALTHY without losing entries', () => {
    const riskRank = { CRITICAL: 0, WARNING: 1, HEALTHY: 2 } as const;
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            displayName: fc.string({ minLength: 1, maxLength: 16 }),
            overloadedDaysCount: fc.integer({ min: 0, max: 14 }),
            multiProjectOverlapDaysCount: fc.integer({ min: 0, max: 14 }),
            peakUtilizationPercent: fc.integer({ min: 0, max: 250 }),
            avgUtilizationPercent: fc.integer({ min: 0, max: 200 }),
            totalRemainingHours: fc.integer({ min: 0, max: 200 }),
            hasRestrictedExternalWork: fc.boolean(),
          }),
          { minLength: 0, maxLength: 20 },
        ),
        (items) => {
          const classified = items.map((m) => ({
            ...m,
            riskLevel: classifyMemberWorkloadRisk(m).riskLevel,
          }));
          const sorted = sortTeamWorkloadByPriority(classified);
          if (sorted.length !== classified.length) return false;

          for (let i = 1; i < sorted.length; i++) {
            const prev = sorted[i - 1]!;
            const curr = sorted[i]!;
            if (riskRank[prev.riskLevel] > riskRank[curr.riskLevel]) return false;
            if (
              prev.riskLevel === 'CRITICAL' &&
              curr.riskLevel === 'CRITICAL' &&
              prev.overloadedDaysCount < curr.overloadedDaysCount
            ) {
              return false;
            }
          }
          return true;
        },
      ),
      getPbtParams(),
    );
  });
});
