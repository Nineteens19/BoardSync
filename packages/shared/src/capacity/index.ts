export type WorkItemType = 'EPIC' | 'FEATURE' | 'STORY' | 'TASK' | 'BUG';
export type BugLevel = 'TASK_LEVEL' | 'STORY_LEVEL';
export type WorkItemState = 'NEW' | 'ACTIVE' | 'RESOLVED' | 'CLOSED';

export interface WorkItemHierarchyNode {
  id: string;
  projectId: string;
  parentId: string | null;
  iterationId: string | null;
  assigneeId: string | null;
  type: WorkItemType;
  bugLevel: BugLevel | null;
  title: string;
  state: WorkItemState;
  activity: string;
  remainingWork: number;
  completedWork: number;
  originalEstimate: number;
  plannedStartDate: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD
  deletedAt: string | null;
}

export interface LeafTaskSnapshot {
  id: string;
  projectId: string;
  iterationId: string | null;
  assigneeId: string | null;
  title: string;
  activity: string;
  remainingWork: number;
  completedWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
}

export interface MemberCapacityActivityInput {
  activity: string;
  dailyHours: number;
  memberOffDates: string[]; // YYYY-MM-DD
}

export interface MemberCapacityInput {
  userId: string;
  sprintStartDate: string; // YYYY-MM-DD
  sprintEndDate: string; // YYYY-MM-DD
  teamOffDates: string[]; // YYYY-MM-DD
  activities: MemberCapacityActivityInput[];
}

export interface MemberActivityCapacityResult {
  activity: string;
  workingDays: number;
  dailyHours: number;
  netCapacityHours: number;
}

export interface MemberCapacityResult {
  userId: string;
  netCapacityHours: number; // C_i
  assignedWorkloadHours: number; // L_i
  utilizationPercent: number; // U_i (999 when C_i === 0 && L_i > 0)
  isOverCapacity: boolean;
  byActivity: MemberActivityCapacityResult[];
}

export interface TeamCapacitySummary {
  totalTeamCapacityHours: number; // C_team
  totalTeamWorkloadHours: number;
  teamUtilizationPercent: number;
  isTeamOverCapacity: boolean;
  members: MemberCapacityResult[];
}

export interface OverlapTaskInput {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  remainingWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
  sprintStartDate: string | null;
  sprintEndDate: string | null;
}

export interface CrossProjectOverlapInput {
  userId: string;
  defaultDailyHours: number;
  rangeStartDate: string; // YYYY-MM-DD
  rangeEndDate: string; // YYYY-MM-DD
  teamOffDatesByProject: Record<string, string[]>;
  personalOffDates: string[];
  tasks: OverlapTaskInput[];
}

export interface DailyTaskAllocation {
  taskId: string;
  projectId: string;
  projectName: string;
  title: string;
  allocatedHours: number;
  dateSource: 'TASK' | 'SPRINT_FALLBACK';
  noWorkingDaysInWindow: boolean;
}

export interface OverlapDayEntry {
  date: string;
  isWorkingDay: boolean;
  personalCapacityHours: number;
  totalAllocatedHours: number;
  projectIds: string[];
  hasMultiProjectOverlap: boolean;
  hasConcurrentTaskOverlap: boolean;
  isOverloaded: boolean;
  allocations: DailyTaskAllocation[];
}

export interface OverlapInterval {
  startDate: string;
  endDate: string;
  maxDailyHours: number;
  projectIds: string[];
  hasMultiProjectOverlap: boolean;
  isOverloaded: boolean;
}

export interface OverlapTimelineResult {
  userId: string;
  rangeStartDate: string;
  rangeEndDate: string;
  totalRemainingHours: number;
  overloadedDaysCount: number;
  multiProjectOverlapDaysCount: number;
  days: OverlapDayEntry[];
  overlapIntervals: OverlapInterval[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDateUtc(dateStr: string): Date {
  if (!DATE_RE.test(dateStr)) {
    throw new RangeError(`Invalid ISO date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function enumerateCalendarDates(startDate: string, endDate: string): string[] {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);
  if (end < start) {
    return [];
  }
  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    dates.push(formatIsoDateUtc(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function isWeekdayUtc(dateStr: string): boolean {
  const day = parseIsoDateUtc(dateStr).getUTCDay();
  return day >= 1 && day <= 5;
}

export function listWorkingDays(
  startDate: string,
  endDate: string,
  excludedDates: ReadonlySet<string>,
): string[] {
  return enumerateCalendarDates(startDate, endDate).filter(
    (d) => isWeekdayUtc(d) && !excludedDates.has(d),
  );
}

export function countWorkingDays(
  startDate: string,
  endDate: string,
  excludedDates: ReadonlySet<string>,
): number {
  return listWorkingDays(startDate, endDate, excludedDates).length;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Leaf-level workload filter preventing double counting:
 * - Excludes soft-deleted or CLOSED items.
 * - Counts TASKs and TASK_LEVEL BUGs.
 * - Counts STORY_LEVEL BUGs ONLY if they have NO active child TASKs.
 */
export function filterLeafWorkloadTasks(items: readonly WorkItemHierarchyNode[]): LeafTaskSnapshot[] {
  const activeItems = items.filter((item) => item.deletedAt === null && item.state !== 'CLOSED');
  const parentIdsWithActiveTasks = new Set<string>();

  for (const item of activeItems) {
    if (item.parentId !== null && (item.type === 'TASK' || (item.type === 'BUG' && item.bugLevel === 'TASK_LEVEL'))) {
      parentIdsWithActiveTasks.add(item.parentId);
    }
  }

  const leaves: LeafTaskSnapshot[] = [];
  for (const item of activeItems) {
    const isTask = item.type === 'TASK';
    const isTaskBug = item.type === 'BUG' && item.bugLevel === 'TASK_LEVEL';
    const isUnbrokenStoryBug =
      item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL' && !parentIdsWithActiveTasks.has(item.id);

    if (isTask || isTaskBug || isUnbrokenStoryBug) {
      leaves.push({
        id: item.id,
        projectId: item.projectId,
        iterationId: item.iterationId,
        assigneeId: item.assigneeId,
        title: item.title,
        activity: item.activity,
        remainingWork: Math.max(0, item.remainingWork),
        completedWork: Math.max(0, item.completedWork),
        plannedStartDate: item.plannedStartDate,
        dueDate: item.dueDate,
      });
    }
  }

  return leaves;
}

export function calculateMemberCapacity(
  input: MemberCapacityInput,
  assignedTasks: readonly LeafTaskSnapshot[],
): MemberCapacityResult {
  const teamOffSet = new Set(input.teamOffDates);
  const byActivity: MemberActivityCapacityResult[] = [];
  let netCapacityHours = 0;

  for (const act of input.activities) {
    const excluded = new Set(teamOffSet);
    for (const off of act.memberOffDates) {
      excluded.add(off);
    }
    const workingDays = countWorkingDays(input.sprintStartDate, input.sprintEndDate, excluded);
    const dailyHours = Math.max(0, act.dailyHours);
    const activityCap = round2(workingDays * dailyHours);
    netCapacityHours = round2(netCapacityHours + activityCap);
    byActivity.push({
      activity: act.activity,
      workingDays,
      dailyHours,
      netCapacityHours: activityCap,
    });
  }

  let assignedWorkloadHours = 0;
  for (const task of assignedTasks) {
    if (task.assigneeId === input.userId) {
      assignedWorkloadHours = round2(assignedWorkloadHours + Math.max(0, task.remainingWork));
    }
  }

  let utilizationPercent = 0;
  let isOverCapacity = false;
  if (netCapacityHours > 0) {
    utilizationPercent = round2((assignedWorkloadHours / netCapacityHours) * 100);
    isOverCapacity = assignedWorkloadHours > netCapacityHours;
  } else if (assignedWorkloadHours > 0) {
    utilizationPercent = 999;
    isOverCapacity = true;
  }

  return {
    userId: input.userId,
    netCapacityHours,
    assignedWorkloadHours,
    utilizationPercent,
    isOverCapacity,
    byActivity,
  };
}

export function calculateTeamCapacity(
  members: readonly MemberCapacityInput[],
  tasks: readonly LeafTaskSnapshot[],
): TeamCapacitySummary {
  const memberResults = members.map((m) => calculateMemberCapacity(m, tasks));
  const totalTeamCapacityHours = round2(
    memberResults.reduce((sum, m) => sum + m.netCapacityHours, 0),
  );
  const totalTeamWorkloadHours = round2(
    memberResults.reduce((sum, m) => sum + m.assignedWorkloadHours, 0),
  );

  let teamUtilizationPercent = 0;
  let isTeamOverCapacity = false;
  if (totalTeamCapacityHours > 0) {
    teamUtilizationPercent = round2((totalTeamWorkloadHours / totalTeamCapacityHours) * 100);
    isTeamOverCapacity = totalTeamWorkloadHours > totalTeamCapacityHours;
  } else if (totalTeamWorkloadHours > 0) {
    teamUtilizationPercent = 999;
    isTeamOverCapacity = true;
  }

  return {
    totalTeamCapacityHours,
    totalTeamWorkloadHours,
    teamUtilizationPercent,
    isTeamOverCapacity,
    members: memberResults,
  };
}

export function calculateCrossProjectOverlap(input: CrossProjectOverlapInput): OverlapTimelineResult {
  const personalOffSet = new Set(input.personalOffDates);
  const rangeDates = enumerateCalendarDates(input.rangeStartDate, input.rangeEndDate);
  const dailyMap = new Map<string, DailyTaskAllocation[]>();

  for (const d of rangeDates) {
    dailyMap.set(d, []);
  }

  let totalRemainingHours = 0;

  for (const task of input.tasks) {
    const remaining = Math.max(0, task.remainingWork);
    if (remaining === 0) continue;

    const hasExplicitDates = task.plannedStartDate !== null && task.dueDate !== null;
    const rawStart = hasExplicitDates
      ? task.plannedStartDate!
      : task.plannedStartDate ?? task.sprintStartDate ?? task.dueDate;
    const rawEnd = hasExplicitDates
      ? task.dueDate!
      : task.dueDate ?? task.sprintEndDate ?? task.plannedStartDate;

    if (!rawStart || !rawEnd) continue;
    const effectiveStart = rawStart <= rawEnd ? rawStart : rawEnd;
    const effectiveEnd = rawEnd >= rawStart ? rawEnd : rawStart;
    const dateSource: 'TASK' | 'SPRINT_FALLBACK' = hasExplicitDates ? 'TASK' : 'SPRINT_FALLBACK';

    const excluded = new Set(personalOffSet);
    const projectOffDates = input.teamOffDatesByProject[task.projectId] ?? [];
    for (const off of projectOffDates) {
      excluded.add(off);
    }

    const taskWorkingDays = listWorkingDays(effectiveStart, effectiveEnd, excluded);
    totalRemainingHours = round2(totalRemainingHours + remaining);

    if (taskWorkingDays.length === 0) {
      // No working days in task window -> attach full remaining load on effectiveEnd if inside range
      const targetList = dailyMap.get(effectiveEnd);
      if (targetList) {
        targetList.push({
          taskId: task.id,
          projectId: task.projectId,
          projectName: task.projectName,
          title: task.title,
          allocatedHours: round2(remaining),
          dateSource,
          noWorkingDaysInWindow: true,
        });
      }
      continue;
    }

    const perDayRaw = remaining / taskWorkingDays.length;
    let allocatedSoFar = 0;
    for (let idx = 0; idx < taskWorkingDays.length; idx++) {
      const day = taskWorkingDays[idx]!;
      const isLast = idx === taskWorkingDays.length - 1;
      const dayHours = isLast ? round2(remaining - allocatedSoFar) : round2(perDayRaw);
      allocatedSoFar = round2(allocatedSoFar + dayHours);

      const targetList = dailyMap.get(day);
      if (targetList) {
        targetList.push({
          taskId: task.id,
          projectId: task.projectId,
          projectName: task.projectName,
          title: task.title,
          allocatedHours: dayHours,
          dateSource,
          noWorkingDaysInWindow: false,
        });
      }
    }
  }

  let overloadedDaysCount = 0;
  let multiProjectOverlapDaysCount = 0;
  const days: OverlapDayEntry[] = [];

  for (const date of rangeDates) {
    const allocations = dailyMap.get(date) ?? [];
    const isWorkingDay = isWeekdayUtc(date) && !personalOffSet.has(date);
    const personalCapacityHours = isWorkingDay ? Math.max(0, input.defaultDailyHours) : 0;
    const totalAllocatedHours = round2(
      allocations.reduce((sum, a) => sum + a.allocatedHours, 0),
    );
    const projectIds = Array.from(new Set(allocations.map((a) => a.projectId)));
    const hasMultiProjectOverlap = projectIds.length >= 2;
    const hasConcurrentTaskOverlap = allocations.length >= 2;
    const isOverloaded = totalAllocatedHours > personalCapacityHours;

    if (isOverloaded) overloadedDaysCount++;
    if (hasMultiProjectOverlap) multiProjectOverlapDaysCount++;

    days.push({
      date,
      isWorkingDay,
      personalCapacityHours,
      totalAllocatedHours,
      projectIds,
      hasMultiProjectOverlap,
      hasConcurrentTaskOverlap,
      isOverloaded,
      allocations,
    });
  }

  // Group contiguous overlapping or overloaded days into highlight intervals
  const overlapIntervals: OverlapInterval[] = [];
  let currentInterval: OverlapInterval | null = null;

  for (const day of days) {
    const activeConflict = day.hasMultiProjectOverlap || day.isOverloaded;
    if (!activeConflict) {
      if (currentInterval) {
        overlapIntervals.push(currentInterval);
        currentInterval = null;
      }
      continue;
    }

    if (!currentInterval) {
      currentInterval = {
        startDate: day.date,
        endDate: day.date,
        maxDailyHours: day.totalAllocatedHours,
        projectIds: [...day.projectIds],
        hasMultiProjectOverlap: day.hasMultiProjectOverlap,
        isOverloaded: day.isOverloaded,
      };
    } else {
      currentInterval.endDate = day.date;
      currentInterval.maxDailyHours = Math.max(currentInterval.maxDailyHours, day.totalAllocatedHours);
      currentInterval.projectIds = Array.from(
        new Set([...currentInterval.projectIds, ...day.projectIds]),
      );
      currentInterval.hasMultiProjectOverlap =
        currentInterval.hasMultiProjectOverlap || day.hasMultiProjectOverlap;
      currentInterval.isOverloaded = currentInterval.isOverloaded || day.isOverloaded;
    }
  }
  if (currentInterval) {
    overlapIntervals.push(currentInterval);
  }

  return {
    userId: input.userId,
    rangeStartDate: input.rangeStartDate,
    rangeEndDate: input.rangeEndDate,
    totalRemainingHours,
    overloadedDaysCount,
    multiProjectOverlapDaysCount,
    days,
    overlapIntervals,
  };
}

export const CapacityOverlapEngine = {
  enumerateCalendarDates,
  isWeekdayUtc,
  listWorkingDays,
  countWorkingDays,
  filterLeafWorkloadTasks,
  calculateMemberCapacity,
  calculateTeamCapacity,
  calculateCrossProjectOverlap,
};
