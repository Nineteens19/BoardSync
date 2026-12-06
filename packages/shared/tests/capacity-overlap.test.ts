import { describe, expect, it } from 'vitest';
import { CapacityOverlapEngine, type WorkItemHierarchyNode } from '../src/index.js';

describe('CapacityOverlapEngine (Example-Based Tests)', () => {
  it('calculates member capacity C_i, workload L_i, and over-capacity (>100%)', () => {
    // 2026-06-01 (Mon) to 2026-06-05 (Fri) = 5 weekdays; 1 team day off + 1 personal day off = 3 working days
    const summary = CapacityOverlapEngine.calculateTeamCapacity(
      [
        {
          userId: 'user-a',
          sprintStartDate: '2026-06-01',
          sprintEndDate: '2026-06-05',
          teamOffDates: ['2026-06-03'],
          activities: [{ activity: 'Development', dailyHours: 8, memberOffDates: ['2026-06-04'] }],
        },
        {
          userId: 'user-b',
          sprintStartDate: '2026-06-01',
          sprintEndDate: '2026-06-05',
          teamOffDates: ['2026-06-03'],
          activities: [{ activity: 'Testing', dailyHours: 8, memberOffDates: [] }],
        },
      ],
      [
        {
          id: 't1',
          projectId: 'p1',
          iterationId: 's1',
          assigneeId: 'user-a',
          title: 'API work',
          activity: 'Development',
          remainingWork: 30,
          completedWork: 0,
          plannedStartDate: null,
          dueDate: null,
        },
        {
          id: 't2',
          projectId: 'p1',
          iterationId: 's1',
          assigneeId: 'user-b',
          title: 'QA work',
          activity: 'Testing',
          remainingWork: 16,
          completedWork: 0,
          plannedStartDate: null,
          dueDate: null,
        },
      ],
    );

    const userA = summary.members.find((m) => m.userId === 'user-a')!;
    const userB = summary.members.find((m) => m.userId === 'user-b')!;

    expect(userA.netCapacityHours).toBe(24);
    expect(userA.assignedWorkloadHours).toBe(30);
    expect(userA.utilizationPercent).toBe(125);
    expect(userA.isOverCapacity).toBe(true);

    expect(userB.netCapacityHours).toBe(32);
    expect(userB.assignedWorkloadHours).toBe(16);
    expect(userB.utilizationPercent).toBe(50);
    expect(userB.isOverCapacity).toBe(false);

    expect(summary.totalTeamCapacityHours).toBe(56);
    expect(summary.totalTeamWorkloadHours).toBe(46);
  });

  it('prevents double counting when a STORY_LEVEL bug is broken down into child TASKs', () => {
    const items: WorkItemHierarchyNode[] = [
      {
        id: 'bug-story',
        projectId: 'p1',
        parentId: null,
        iterationId: 's1',
        assigneeId: 'user-a',
        type: 'BUG',
        bugLevel: 'STORY_LEVEL',
        title: 'Checkout bug',
        state: 'ACTIVE',
        activity: 'Development',
        remainingWork: 12, // Should be ignored because child tasks exist
        completedWork: 0,
        originalEstimate: 12,
        plannedStartDate: null,
        dueDate: null,
        deletedAt: null,
      },
      {
        id: 'task-1',
        projectId: 'p1',
        parentId: 'bug-story',
        iterationId: 's1',
        assigneeId: 'user-a',
        type: 'TASK',
        bugLevel: null,
        title: 'Fix backend',
        state: 'ACTIVE',
        activity: 'Development',
        remainingWork: 3,
        completedWork: 0,
        originalEstimate: 3,
        plannedStartDate: null,
        dueDate: null,
        deletedAt: null,
      },
      {
        id: 'task-2',
        projectId: 'p1',
        parentId: 'bug-story',
        iterationId: 's1',
        assigneeId: 'user-a',
        type: 'TASK',
        bugLevel: null,
        title: 'Add test',
        state: 'ACTIVE',
        activity: 'Testing',
        remainingWork: 2,
        completedWork: 0,
        originalEstimate: 2,
        plannedStartDate: null,
        dueDate: null,
        deletedAt: null,
      },
    ];

    const leaves = CapacityOverlapEngine.filterLeafWorkloadTasks(items);
    expect(leaves.map((l) => l.id)).toEqual(['task-1', 'task-2']);
    expect(leaves.reduce((s, l) => s + l.remainingWork, 0)).toBe(5);
  });

  it('detects cross-project work overlap and overload intervals (US-25)', () => {
    // Mon Jun 8 .. Fri Jun 12
    const result = CapacityOverlapEngine.calculateCrossProjectOverlap({
      userId: 'user-a',
      defaultDailyHours: 8,
      rangeStartDate: '2026-06-08',
      rangeEndDate: '2026-06-12',
      teamOffDatesByProject: {},
      personalOffDates: [],
      tasks: [
        {
          id: 't1',
          projectId: 'proj-a',
          projectName: 'Project A',
          title: 'Web Feature',
          remainingWork: 20, // 5 days * 4h/day
          plannedStartDate: '2026-06-08',
          dueDate: '2026-06-12',
          sprintStartDate: null,
          sprintEndDate: null,
        },
        {
          id: 't2',
          projectId: 'proj-b',
          projectName: 'Project B',
          title: 'Mobile API',
          remainingWork: 15, // Wed-Fri (3 days * 5h/day) -> Wed-Fri total 9h/day > 8h/day
          plannedStartDate: '2026-06-10',
          dueDate: '2026-06-12',
          sprintStartDate: null,
          sprintEndDate: null,
        },
      ],
    });

    expect(result.totalRemainingHours).toBe(35);
    expect(result.multiProjectOverlapDaysCount).toBe(3);
    expect(result.overloadedDaysCount).toBe(3);
    expect(result.overlapIntervals).toEqual([
      {
        startDate: '2026-06-10',
        endDate: '2026-06-12',
        maxDailyHours: 9,
        projectIds: ['proj-a', 'proj-b'],
        hasMultiProjectOverlap: true,
        isOverloaded: true,
      },
    ]);
  });
});
