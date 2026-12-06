import fc from 'fast-check';
import {
  BASE62_ALPHABET,
  PERMISSION_KEYS,
  type BugLevel,
  type MemberCapacityInput,
  type OverlapTaskInput,
  type PermissionKey,
  type RoleAssignment,
  type SyncBoardItem,
  type VisibilityScope,
  type WorkItemHierarchyNode,
  type WorkItemState,
  type WorkItemType,
} from '../../src/index.js';

const BASE62_CHARS = Array.from(BASE62_ALPHABET);

export const arbBase62Char = fc.constantFrom(...BASE62_CHARS);

export const arbMajorDigits = fc
  .array(arbBase62Char, { minLength: 6, maxLength: 6 })
  .map((chars) => chars.join(''))
  .filter((s) => s !== '000000' && s !== 'zzzzzz');

export const arbMinorDigits = fc
  .array(arbBase62Char, { minLength: 0, maxLength: 6 })
  .map((chars) => chars.join(''));

export const arbBucket = fc.constantFrom<0 | 1 | 2>(0, 1, 2);

export const arbLexoRank = fc
  .tuple(arbBucket, arbMajorDigits, arbMinorDigits)
  .map(([bucket, major, minor]) => `${bucket}|${major}:${minor}`);

export const arbOrderedLexoRankPair = fc
  .tuple(arbLexoRank, arbLexoRank)
  .filter(([a, b]) => a !== b)
  .map(([a, b]): [string, string] => (a < b ? [a, b] : [b, a]));

export const arbIsoDate = fc
  .integer({ min: 0, max: 365 })
  .map((offsetDays) => {
    const dt = new Date(Date.UTC(2026, 0, 1 + offsetDays));
    return dt.toISOString().slice(0, 10);
  });

export const arbOrderedDateRange = fc
  .tuple(fc.integer({ min: 0, max: 180 }), fc.integer({ min: 0, max: 30 }))
  .map(([startOffset, durationDays]) => {
    const s = new Date(Date.UTC(2026, 0, 1 + startOffset));
    const e = new Date(Date.UTC(2026, 0, 1 + startOffset + durationDays));
    return {
      startDate: s.toISOString().slice(0, 10),
      endDate: e.toISOString().slice(0, 10),
    };
  });

export const arbUuid = fc.uuid();

export const arbHours = fc
  .integer({ min: 0, max: 400 })
  .map((quarterHours) => Math.round((quarterHours * 0.25 + Number.EPSILON) * 100) / 100);

export const arbDailyHours = fc
  .integer({ min: 0, max: 48 })
  .map((quarterHours) => Math.round((quarterHours * 0.25 + Number.EPSILON) * 100) / 100);

export const arbMemberCapacityInput = (
  sprintStartDate: string,
  sprintEndDate: string,
): fc.Arbitrary<MemberCapacityInput> =>
  fc.record({
    userId: arbUuid,
    sprintStartDate: fc.constant(sprintStartDate),
    sprintEndDate: fc.constant(sprintEndDate),
    teamOffDates: fc.array(arbIsoDate, { minLength: 0, maxLength: 3 }),
    activities: fc.array(
      fc.record({
        activity: fc.constantFrom('Development', 'Testing', 'Design', 'Deployment'),
        dailyHours: arbDailyHours,
        memberOffDates: fc.array(arbIsoDate, { minLength: 0, maxLength: 3 }),
      }),
      { minLength: 0, maxLength: 3 },
    ),
  });

export const arbWorkItemNode: fc.Arbitrary<WorkItemHierarchyNode> = fc
  .record({
    id: arbUuid,
    projectId: arbUuid,
    parentId: fc.option(arbUuid, { nil: null }),
    iterationId: fc.option(arbUuid, { nil: null }),
    assigneeId: fc.option(arbUuid, { nil: null }),
    type: fc.constantFrom<WorkItemType>('EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG'),
    bugLevelRaw: fc.constantFrom<BugLevel>('TASK_LEVEL', 'STORY_LEVEL'),
    title: fc.string({ minLength: 1, maxLength: 40 }),
    state: fc.constantFrom<WorkItemState>('NEW', 'ACTIVE', 'RESOLVED', 'CLOSED'),
    activity: fc.constantFrom('Development', 'Testing'),
    remainingWork: arbHours,
    completedWork: arbHours,
    originalEstimate: arbHours,
    deletedAt: fc.option(fc.constant('2026-06-01T00:00:00Z'), { nil: null }),
  })
  .map((item) => ({
    id: item.id,
    projectId: item.projectId,
    parentId: item.parentId,
    iterationId: item.iterationId,
    assigneeId: item.assigneeId,
    type: item.type,
    bugLevel: item.type === 'BUG' ? item.bugLevelRaw : null,
    title: item.title,
    state: item.state,
    activity: item.activity,
    remainingWork: item.remainingWork,
    completedWork: item.completedWork,
    originalEstimate: item.originalEstimate,
    plannedStartDate: null,
    dueDate: null,
    deletedAt: item.deletedAt,
  }));

export const arbOverlapTask = (
  rangeStart: string,
  rangeEnd: string,
  projectPool: readonly string[],
): fc.Arbitrary<OverlapTaskInput> =>
  fc
    .tuple(
      arbUuid,
      fc.constantFrom(...projectPool),
      fc.string({ minLength: 1, maxLength: 24 }),
      fc.integer({ min: 1, max: 160 }).map((q) => Math.round(q * 0.25 * 100) / 100),
      fc.integer({ min: 0, max: 10 }),
      fc.integer({ min: 0, max: 10 }),
    )
    .map(([id, projectId, title, remainingWork, offsetA, offsetB]) => {
      const base = new Date(`${rangeStart}T00:00:00Z`).getTime();
      const maxTime = new Date(`${rangeEnd}T00:00:00Z`).getTime();
      const clampDate = (days: number): string => {
        const dt = new Date(Math.min(maxTime, base + days * 86_400_000));
        return dt.toISOString().slice(0, 10);
      };
      const d1 = clampDate(Math.min(offsetA, offsetB));
      const d2 = clampDate(Math.max(offsetA, offsetB));
      return {
        id,
        projectId,
        projectName: `Project-${projectId.slice(0, 4)}`,
        title,
        remainingWork,
        plannedStartDate: d1,
        dueDate: d2,
        sprintStartDate: rangeStart,
        sprintEndDate: rangeEnd,
      };
    });

export const arbPermissionSubset: fc.Arbitrary<PermissionKey[]> = fc.subarray([...PERMISSION_KEYS], {
  minLength: 0,
  maxLength: 10,
});

export const arbVisibilityScope: fc.Arbitrary<Exclude<VisibilityScope, 'NONE'>> = fc.constantFrom(
  'OWN_ONLY',
  'TEAM_ONLY',
  'ALL_TEAMS',
);

export const arbRoleAssignment = (projectId: string): fc.Arbitrary<RoleAssignment> =>
  fc.record({
    roleId: arbUuid,
    roleName: fc.string({ minLength: 3, maxLength: 20 }).filter((s) => s !== 'Admin'),
    scopeType: fc.constant<'PROJECT'>('PROJECT'),
    projectId: fc.constant(projectId),
    visibilityScope: arbVisibilityScope,
    permissions: arbPermissionSubset,
  });

export const arbSyncBoardItem = (id: string, version = 1): fc.Arbitrary<SyncBoardItem> =>
  fc.record({
    id: fc.constant(id),
    columnId: fc.constantFrom('col-todo', 'col-doing', 'col-done'),
    swimlaneId: fc.constantFrom('lane-std', 'lane-exp'),
    assigneeId: fc.option(arbUuid, { nil: null }),
    rankCode: arbLexoRank,
    version: fc.constant(version),
    title: fc.string({ minLength: 1, maxLength: 30 }),
    remainingWork: arbHours,
    deletedAt: fc.constant(null),
  });
