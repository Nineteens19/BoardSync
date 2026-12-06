import fc from 'fast-check';
import { describe, it } from 'vitest';
import { CapacityOverlapEngine, type WorkItemHierarchyNode } from '../src/index.js';
import {
  arbMemberCapacityInput,
  arbOrderedDateRange,
  arbOverlapTask,
  arbUuid,
  arbWorkItemNode,
} from './generators/domain-arbitraries.js';
import { assertProperty } from './helpers/pbt-config.js';

describe('CapacityOverlapEngine (Property-Based Tests)', () => {
  it('PROP-CAP-01 & PROP-CAP-02: capacities and workloads are non-negative, NaN-free, and additive across permutations', () => {
    assertProperty(
      fc.property(
        arbOrderedDateRange.chain((range) =>
          fc.tuple(
            fc.constant(range),
            fc.array(arbMemberCapacityInput(range.startDate, range.endDate), {
              minLength: 1,
              maxLength: 5,
            }),
            fc.array(arbWorkItemNode, { minLength: 0, maxLength: 12 }),
          ),
        ),
        ([, members, rawNodes]) => {
          const leaves = CapacityOverlapEngine.filterLeafWorkloadTasks(rawNodes);
          const forward = CapacityOverlapEngine.calculateTeamCapacity(members, leaves);
          const reversed = CapacityOverlapEngine.calculateTeamCapacity(
            [...members].reverse(),
            [...leaves].reverse(),
          );

          const sumMembers = forward.members.reduce((acc, m) => acc + m.netCapacityHours, 0);
          const allValidNumbers = forward.members.every(
            (m) =>
              m.netCapacityHours >= 0 &&
              m.assignedWorkloadHours >= 0 &&
              Number.isFinite(m.utilizationPercent),
          );

          return (
            allValidNumbers &&
            Math.abs(forward.totalTeamCapacityHours - sumMembers) <= 0.02 &&
            Math.abs(forward.totalTeamCapacityHours - reversed.totalTeamCapacityHours) <= 0.02 &&
            Math.abs(forward.totalTeamWorkloadHours - reversed.totalTeamWorkloadHours) <= 0.02
          );
        },
      ),
    );
  });

  it('PROP-CAP-03: STORY_LEVEL bug with active child TASKs never double counts parent hours', () => {
    assertProperty(
      fc.property(
        arbUuid,
        arbUuid,
        fc.integer({ min: 1, max: 40 }),
        fc.array(fc.integer({ min: 1, max: 20 }), { minLength: 1, maxLength: 5 }),
        (bugId, projectId, bugHours, childTaskHours) => {
          const bugNode: WorkItemHierarchyNode = {
            id: bugId,
            projectId,
            parentId: null,
            iterationId: 's1',
            assigneeId: 'u1',
            type: 'BUG',
            bugLevel: 'STORY_LEVEL',
            title: 'Bug Parent',
            state: 'ACTIVE',
            activity: 'Development',
            remainingWork: bugHours,
            completedWork: 0,
            originalEstimate: bugHours,
            plannedStartDate: null,
            dueDate: null,
            deletedAt: null,
          };

          const childNodes: WorkItemHierarchyNode[] = childTaskHours.map((hrs, idx) => ({
            id: `${bugId}-child-${idx}`,
            projectId,
            parentId: bugId,
            iterationId: 's1',
            assigneeId: 'u1',
            type: 'TASK',
            bugLevel: null,
            title: `Child ${idx}`,
            state: 'ACTIVE',
            activity: 'Development',
            remainingWork: hrs,
            completedWork: 0,
            originalEstimate: hrs,
            plannedStartDate: null,
            dueDate: null,
            deletedAt: null,
          }));

          const leaves = CapacityOverlapEngine.filterLeafWorkloadTasks([bugNode, ...childNodes]);
          const expectedSum = childTaskHours.reduce((a, b) => a + b, 0);
          const actualSum = leaves.reduce((a, l) => a + l.remainingWork, 0);
          return !leaves.some((l) => l.id === bugId) && actualSum === expectedSum;
        },
      ),
    );
  });

  it('PROP-CAP-04 & PROP-CAP-05: overlap timeline conserves task hours and overload is monotonic', () => {
    assertProperty(
      fc.property(
        fc.array(arbOverlapTask('2026-06-08', '2026-06-19', ['p1', 'p2', 'p3']), {
          minLength: 1,
          maxLength: 6,
        }),
        fc.integer({ min: 1, max: 12 }),
        (tasks, extraHours) => {
          const baseResult = CapacityOverlapEngine.calculateCrossProjectOverlap({
            userId: 'u1',
            defaultDailyHours: 8,
            rangeStartDate: '2026-06-08',
            rangeEndDate: '2026-06-19',
            teamOffDatesByProject: {},
            personalOffDates: [],
            tasks,
          });

          const totalAllocated = baseResult.days.reduce((s, d) => s + d.totalAllocatedHours, 0);
          const conserved = Math.abs(totalAllocated - baseResult.totalRemainingHours) <= 0.05;

          const boostedTasks = tasks.map((t, i) =>
            i === 0 ? { ...t, remainingWork: t.remainingWork + extraHours } : t,
          );
          const boostedResult = CapacityOverlapEngine.calculateCrossProjectOverlap({
            userId: 'u1',
            defaultDailyHours: 8,
            rangeStartDate: '2026-06-08',
            rangeEndDate: '2026-06-19',
            teamOffDatesByProject: {},
            personalOffDates: [],
            tasks: boostedTasks,
          });

          const monotonic = baseResult.days.every((day, idx) => {
            if (!day.isOverloaded) return true;
            return boostedResult.days[idx]!.isOverloaded;
          });

          return conserved && monotonic;
        },
      ),
    );
  });
});
