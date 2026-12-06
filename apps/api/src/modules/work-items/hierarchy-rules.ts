export type WorkItemType = 'EPIC' | 'FEATURE' | 'STORY' | 'TASK' | 'BUG';
export type BugLevel = 'TASK_LEVEL' | 'STORY_LEVEL' | null;

export interface HierarchyNode {
  id: string;
  projectId: string;
  type: WorkItemType;
  bugLevel: BugLevel;
  parentId: string | null;
  deletedAt: Date | null;
}

export type ParentValidationResult =
  | { valid: true }
  | { valid: false; code: 'MUST_LINK_REQUIRED' | 'INVALID_HIERARCHY'; message: string };

/**
 * Validates the 4-level Work Item hierarchy & Must-Link rule (US-08, US-10, PROP-HIER-01):
 * - EPIC: top-level only (parent must be null)
 * - FEATURE: optional parent EPIC
 * - STORY / STORY_LEVEL BUG: optional parent FEATURE
 * - TASK: MUST link to active STORY or STORY_LEVEL BUG in the same project (400 MUST_LINK_REQUIRED)
 * - TASK_LEVEL BUG: optional parent STORY or STORY_LEVEL BUG
 */
export function validateParentRelation(
  child: {
    projectId: string;
    type: WorkItemType;
    bugLevel?: BugLevel;
  },
  parent: HierarchyNode | null,
): ParentValidationResult {
  const effectiveBugLevel: BugLevel =
    child.type === 'BUG' ? (child.bugLevel ?? 'TASK_LEVEL') : null;

  if (child.type === 'TASK') {
    if (!parent || parent.deletedAt !== null) {
      return {
        valid: false,
        code: 'MUST_LINK_REQUIRED',
        message: 'A TASK must be linked to an active STORY or STORY_LEVEL BUG.',
      };
    }
    if (parent.projectId !== child.projectId) {
      return {
        valid: false,
        code: 'MUST_LINK_REQUIRED',
        message: 'Parent work item must belong to the same project.',
      };
    }
    const isStoryLike =
      parent.type === 'STORY' || (parent.type === 'BUG' && parent.bugLevel === 'STORY_LEVEL');
    if (!isStoryLike) {
      return {
        valid: false,
        code: 'MUST_LINK_REQUIRED',
        message: `TASK cannot link to ${parent.type}; parent must be a STORY or STORY_LEVEL BUG.`,
      };
    }
    return { valid: true };
  }

  if (parent === null) {
    return { valid: true };
  }

  if (parent.deletedAt !== null || parent.projectId !== child.projectId) {
    return {
      valid: false,
      code: 'INVALID_HIERARCHY',
      message: 'Parent work item must be active and in the same project.',
    };
  }

  if (child.type === 'EPIC') {
    return {
      valid: false,
      code: 'INVALID_HIERARCHY',
      message: 'EPIC is a top-level work item and cannot have a parent.',
    };
  }

  if (child.type === 'FEATURE') {
    if (parent.type !== 'EPIC') {
      return {
        valid: false,
        code: 'INVALID_HIERARCHY',
        message: 'FEATURE parent must be an EPIC.',
      };
    }
    return { valid: true };
  }

  if (child.type === 'STORY' || (child.type === 'BUG' && effectiveBugLevel === 'STORY_LEVEL')) {
    if (parent.type !== 'FEATURE') {
      return {
        valid: false,
        code: 'INVALID_HIERARCHY',
        message: 'STORY or STORY_LEVEL BUG parent must be a FEATURE.',
      };
    }
    return { valid: true };
  }

  // TASK_LEVEL BUG
  const isStoryLike =
    parent.type === 'STORY' || (parent.type === 'BUG' && parent.bugLevel === 'STORY_LEVEL');
  if (!isStoryLike) {
    return {
      valid: false,
      code: 'INVALID_HIERARCHY',
      message: 'TASK_LEVEL BUG parent must be a STORY or STORY_LEVEL BUG.',
    };
  }
  return { valid: true };
}

/**
 * Detects whether assigning `proposedParentId` to `nodeId` introduces a parent cycle
 * or exceeds max hierarchy traversal depth (US-08, PROP-HIER-01).
 */
export function detectCycle(
  nodeId: string,
  proposedParentId: string | null,
  parentLookup: (id: string) => string | null | undefined,
  maxDepth = 10,
): boolean {
  if (!proposedParentId) {
    return false;
  }
  const visited = new Set<string>([nodeId]);
  let current: string | null | undefined = proposedParentId;
  let depth = 0;

  while (current) {
    if (visited.has(current)) {
      return true;
    }
    visited.add(current);
    depth += 1;
    if (depth > maxDepth) {
      return true;
    }
    current = parentLookup(current);
  }

  return false;
}

export interface TrackedWorkItemFields {
  title: string;
  state: string;
  assigneeId: string | null;
  columnId: string | null;
  swimlaneId: string | null;
  iterationId: string | null;
  priority: number;
  storyPoints: string;
  originalEstimate: string;
  completedWork: string;
  remainingWork: string;
  plannedStartDate: string | null;
  dueDate: string | null;
  parentId?: string | null;
}

export interface WorkItemFieldDiff {
  fieldName: keyof TrackedWorkItemFields;
  oldValue: string | number | null;
  newValue: string | number | null;
}

const TRACKED_FIELD_KEYS: readonly (keyof TrackedWorkItemFields)[] = [
  'title',
  'state',
  'assigneeId',
  'columnId',
  'swimlaneId',
  'iterationId',
  'priority',
  'storyPoints',
  'originalEstimate',
  'completedWork',
  'remainingWork',
  'plannedStartDate',
  'dueDate',
  'parentId',
] as const;

function normalizeValue(val: string | number | null | undefined): string | number | null {
  return val === undefined ? null : val;
}

/**
 * Computes minimal immutable field-level diffs for `work_item_history` (US-11, PROP-HIST-01).
 * Guaranteed: `computeFieldDiffs(x, x)` === `[]` and every returned diff has `oldValue !== newValue`.
 */
export function computeFieldDiffs(
  before: TrackedWorkItemFields,
  after: TrackedWorkItemFields,
): WorkItemFieldDiff[] {
  const diffs: WorkItemFieldDiff[] = [];
  for (const fieldName of TRACKED_FIELD_KEYS) {
    const oldValue = normalizeValue(before[fieldName]);
    const newValue = normalizeValue(after[fieldName]);
    if (oldValue !== newValue) {
      diffs.push({ fieldName, oldValue, newValue });
    }
  }
  return diffs;
}
