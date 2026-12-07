import {
  LexoRankEngine,
  PolicyEvaluator,
  isResourceInActiveOrg,
  sanitizePlainText,
  type PermissionKey,
} from '@boardsync/shared';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  boardColumns,
  projects,
  sprintIterations,
  swimlanes,
  users,
  workItemComments,
  workItemHistory,
  workItems,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthRequestContext } from '../rbac/rbac.guard.js';
import type { BroadcastWorkItemPayload, RealtimeEventBus } from '../realtime/event-bus.js';
import {
  computeFieldDiffs,
  detectCycle,
  validateParentRelation,
  type BugLevel,
  type TrackedWorkItemFields,
  type WorkItemType,
} from './hierarchy-rules.js';

export interface RequestMeta {
  correlationId: string;
  ipAddress: string;
}

export interface WorkItemDTO {
  id: string;
  projectId: string;
  parentId: string | null;
  iterationId: string | null;
  columnId: string | null;
  swimlaneId: string | null;
  assigneeId: string | null;
  type: WorkItemType;
  bugLevel: BugLevel;
  title: string;
  description: string;
  acceptanceCriteria: string;
  valueArea: string;
  priority: number;
  state: string;
  activity: string;
  storyPoints: number;
  originalEstimate: number;
  completedWork: number;
  remainingWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
  rankCode: string;
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AncestorContextDTO {
  id: string;
  parentId: string | null;
  type: string;
  title: string;
  state: string;
}

export interface CreateWorkItemInput {
  projectId: string;
  type: WorkItemType;
  bugLevel?: BugLevel | undefined;
  parentId?: string | null | undefined;
  iterationId?: string | null | undefined;
  columnId?: string | null | undefined;
  swimlaneId?: string | null | undefined;
  assigneeId?: string | null | undefined;
  title: string;
  description?: string | undefined;
  acceptanceCriteria?: string | undefined;
  valueArea?: string | undefined;
  priority?: number | undefined;
  activity?: string | undefined;
  storyPoints?: number | undefined;
  originalEstimate?: number | undefined;
  completedWork?: number | undefined;
  remainingWork?: number | undefined;
  plannedStartDate?: string | null | undefined;
  dueDate?: string | null | undefined;
}

export interface UpdateWorkItemInput {
  parentId?: string | null | undefined;
  iterationId?: string | null | undefined;
  columnId?: string | null | undefined;
  swimlaneId?: string | null | undefined;
  assigneeId?: string | null | undefined;
  bugLevel?: BugLevel | undefined;
  title?: string | undefined;
  description?: string | undefined;
  acceptanceCriteria?: string | undefined;
  valueArea?: string | undefined;
  priority?: number | undefined;
  state?: string | undefined;
  activity?: string | undefined;
  storyPoints?: number | undefined;
  originalEstimate?: number | undefined;
  completedWork?: number | undefined;
  remainingWork?: number | undefined;
  plannedStartDate?: string | null | undefined;
  dueDate?: string | null | undefined;
  version?: number | undefined;
}

export type OrphanCategory =
  | 'MISSING_PARENT'
  | 'UNLINKED_STORY_OR_BUG'
  | 'ITERATION_MISMATCH'
  | 'ZERO_REMAINING_OPEN_TASK';

export interface OrphanIssueDTO {
  category: OrphanCategory;
  workItemId: string;
  title: string;
  type: string;
  state: string;
  assigneeId: string | null;
  detail: string;
}

export function toWorkItemDTO(row: typeof workItems.$inferSelect): WorkItemDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    parentId: row.parentId,
    iterationId: row.iterationId,
    columnId: row.columnId,
    swimlaneId: row.swimlaneId,
    assigneeId: row.assigneeId,
    type: row.type as WorkItemType,
    bugLevel: (row.bugLevel as BugLevel) ?? null,
    title: row.title,
    description: row.description,
    acceptanceCriteria: row.acceptanceCriteria,
    valueArea: row.valueArea,
    priority: row.priority,
    state: row.state,
    activity: row.activity,
    storyPoints: Number(row.storyPoints),
    originalEstimate: Number(row.originalEstimate),
    completedWork: Number(row.completedWork),
    remainingWork: Number(row.remainingWork),
    plannedStartDate: row.plannedStartDate,
    dueDate: row.dueDate,
    rankCode: row.rankCode,
    version: row.version,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export function toBroadcastWorkItem(row: typeof workItems.$inferSelect): BroadcastWorkItemPayload {
  return {
    id: row.id,
    projectId: row.projectId,
    parentId: row.parentId,
    iterationId: row.iterationId,
    columnId: row.columnId,
    swimlaneId: row.swimlaneId,
    assigneeId: row.assigneeId,
    type: row.type,
    bugLevel: row.bugLevel,
    title: row.title,
    state: row.state,
    priority: row.priority,
    activity: row.activity,
    storyPoints: Number(row.storyPoints),
    originalEstimate: Number(row.originalEstimate),
    completedWork: Number(row.completedWork),
    remainingWork: Number(row.remainingWork),
    plannedStartDate: row.plannedStartDate,
    dueDate: row.dueDate,
    rankCode: row.rankCode,
    version: row.version,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export function extractTrackedFields(row: typeof workItems.$inferSelect): TrackedWorkItemFields {
  return {
    title: row.title,
    state: row.state,
    assigneeId: row.assigneeId,
    columnId: row.columnId,
    swimlaneId: row.swimlaneId,
    iterationId: row.iterationId,
    priority: row.priority,
    storyPoints: Number(row.storyPoints).toFixed(2),
    originalEstimate: Number(row.originalEstimate).toFixed(2),
    completedWork: Number(row.completedWork).toFixed(2),
    remainingWork: Number(row.remainingWork).toFixed(2),
    plannedStartDate: row.plannedStartDate,
    dueDate: row.dueDate,
    parentId: row.parentId,
  };
}

function formatNumeric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '0.00';
}

function requiredCreatePermission(type: WorkItemType, bugLevel: BugLevel): PermissionKey {
  if (type === 'TASK') return 'work_item.create_task';
  if (type === 'STORY') return 'work_item.create_story';
  if (type === 'BUG') {
    return bugLevel === 'STORY_LEVEL' ? 'work_item.create_story' : 'work_item.create_task';
  }
  return 'work_item.create_feature_epic';
}

export class WorkItemsService {
  constructor(
    private readonly db: Database,
    private readonly auditService: AuditService,
    private readonly eventBus: RealtimeEventBus,
  ) {}

  private async assertProjectInActiveOrg(
    projectId: string,
    actor: AuthRequestContext,
    meta?: RequestMeta,
  ): Promise<void> {
    const [proj] = await this.db
      .select({ id: projects.id, organizationId: projects.organizationId })
      .from(projects)
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      .limit(1);

    if (
      proj?.organizationId &&
      !isResourceInActiveOrg(actor.activeOrganizationId, proj.organizationId)
    ) {
      await this.auditService.record({
        actorId: actor.userId,
        organizationId: actor.activeOrganizationId,
        eventCategory: 'SECURITY',
        action: 'CROSS_TENANT_ACCESS_DENIED',
        resourceType: 'project',
        resourceId: projectId,
        correlationId: meta?.correlationId ?? 'tenant-check',
        ipAddress: meta?.ipAddress ?? '0.0.0.0',
        afterState: { targetOrganizationId: proj.organizationId },
        severity: 'ALERT',
      });
      throw forbidden('FORBIDDEN', 'Cross-tenant access denied.');
    }
  }

  private async assertIterationBelongsToProject(
    projectId: string,
    iterationId: string,
  ): Promise<void> {
    const [sprint] = await this.db
      .select({ id: sprintIterations.id, projectId: sprintIterations.projectId })
      .from(sprintIterations)
      .where(and(eq(sprintIterations.id, iterationId), eq(sprintIterations.projectId, projectId)))
      .limit(1);
    if (!sprint) {
      throw badRequest(
        'VALIDATION_ERROR',
        'Selected sprint does not belong to this project.',
      );
    }
  }

  async ensureDefaultBoardConfig(projectId: string): Promise<{
    columns: (typeof boardColumns.$inferSelect)[];
    lanes: (typeof swimlanes.$inferSelect)[];
  }> {
    let cols = await this.db
      .select()
      .from(boardColumns)
      .where(eq(boardColumns.projectId, projectId))
      .orderBy(asc(boardColumns.sortOrder));

    if (cols.length === 0) {
      cols = await this.db
        .insert(boardColumns)
        .values([
          { projectId, name: 'To Do', wipLimit: 0, sortOrder: 1, mappedState: 'NEW' },
          { projectId, name: 'In Progress', wipLimit: 5, sortOrder: 2, mappedState: 'ACTIVE' },
          { projectId, name: 'Review', wipLimit: 3, sortOrder: 3, mappedState: 'RESOLVED' },
          { projectId, name: 'Done', wipLimit: 0, sortOrder: 4, mappedState: 'CLOSED' },
        ])
        .returning();
    }

    let lanes = await this.db
      .select()
      .from(swimlanes)
      .where(eq(swimlanes.projectId, projectId))
      .orderBy(asc(swimlanes.sortOrder));

    if (lanes.length === 0) {
      lanes = await this.db
        .insert(swimlanes)
        .values([{ projectId, name: 'General', sortOrder: 0, isDefault: true }])
        .returning();
    }

    return { columns: cols, lanes };
  }

  async listProjectWorkItems(
    projectId: string,
    actor: AuthRequestContext,
    filters: {
      iterationId?: string | undefined;
      type?: WorkItemType | undefined;
      assigneeId?: string | undefined;
      search?: string | undefined;
    } = {},
  ): Promise<{
    items: WorkItemDTO[];
    ancestorContext: Record<string, AncestorContextDTO>;
  }> {
    await this.assertProjectInActiveOrg(projectId, actor);

    const visibility = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, projectId);
    if (visibility === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project.');
    }

    const rows = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), isNull(workItems.deletedAt)))
      .orderBy(sql`${workItems.rankCode} COLLATE "C" ASC`, asc(workItems.createdAt));

    const byId = new Map(rows.map((r) => [r.id, r]));
    let visibleRows = rows;

    const ancestorContext: Record<string, AncestorContextDTO> = {};
    if (visibility === 'OWN_ONLY') {
      visibleRows = rows.filter((r) => r.assigneeId === actor.userId);
      for (const item of visibleRows) {
        let parentId = item.parentId;
        let guard = 0;
        while (parentId && guard < 10) {
          guard += 1;
          const parent = byId.get(parentId);
          if (!parent) break;
          if (!ancestorContext[parent.id]) {
            ancestorContext[parent.id] = {
              id: parent.id,
              parentId: parent.parentId,
              type: parent.type,
              title: parent.title,
              state: parent.state,
            };
          }
          parentId = parent.parentId;
        }
      }
    }

    if (filters.iterationId) {
      visibleRows = visibleRows.filter((r) => r.iterationId === filters.iterationId);
    }
    if (filters.type) {
      visibleRows = visibleRows.filter((r) => r.type === filters.type);
    }
    if (filters.assigneeId) {
      visibleRows = visibleRows.filter((r) => r.assigneeId === filters.assigneeId);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      if (q.length > 0) {
        visibleRows = visibleRows.filter(
          (r) => r.title.toLowerCase().includes(q) || r.description.toLowerCase().includes(q),
        );
      }
    }

    return {
      items: visibleRows.map(toWorkItemDTO),
      ancestorContext,
    };
  }

  async getWorkItemById(workItemId: string, actor: AuthRequestContext): Promise<WorkItemDTO> {
    const [row] = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .limit(1);

    if (!row) {
      throw notFound('Work item not found.');
    }

    await this.assertProjectInActiveOrg(row.projectId, actor);

    const canView = PolicyEvaluator.canViewWorkItem(
      actor.policy,
      { id: row.id, projectId: row.projectId, assigneeId: row.assigneeId },
      actor.userId,
    );
    if (!canView) {
      throw forbidden('FORBIDDEN', 'You do not have permission to view this work item.');
    }

    return toWorkItemDTO(row);
  }

  async createWorkItem(
    input: CreateWorkItemInput,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<WorkItemDTO> {
    const [project] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.id, input.projectId), isNull(projects.deletedAt)))
      .limit(1);

    if (!project) {
      throw notFound('Project not found.');
    }

    if (
      project.organizationId &&
      !isResourceInActiveOrg(actor.activeOrganizationId, project.organizationId)
    ) {
      await this.auditService.record({
        actorId: actor.userId,
        organizationId: actor.activeOrganizationId,
        eventCategory: 'SECURITY',
        action: 'CROSS_TENANT_ACCESS_DENIED',
        resourceType: 'project',
        resourceId: input.projectId,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        afterState: { targetOrganizationId: project.organizationId },
        severity: 'ALERT',
      });
      throw forbidden('FORBIDDEN', 'Cross-tenant access denied.');
    }

    const effectiveBugLevel: BugLevel =
      input.type === 'BUG'
        ? (input.bugLevel ?? (project.defaultBugMode as BugLevel) ?? 'TASK_LEVEL')
        : null;

    const reqPerm = requiredCreatePermission(input.type, effectiveBugLevel);
    if (!PolicyEvaluator.hasPermission(actor.policy, reqPerm, input.projectId)) {
      throw forbidden('FORBIDDEN', `Missing permission: ${reqPerm}`);
    }

    // Reassign check: assigning to another user requires work_item.reassign
    if (
      input.assigneeId &&
      input.assigneeId !== actor.userId &&
      !PolicyEvaluator.hasPermission(actor.policy, 'work_item.reassign', input.projectId)
    ) {
      throw forbidden('FORBIDDEN', 'Missing permission to assign work to another user.');
    }

    // Validate Parent & Must-Link (US-08, BR-WI-01)
    let parentNode = null;
    if (input.parentId) {
      const [parentRow] = await this.db
        .select()
        .from(workItems)
        .where(eq(workItems.id, input.parentId))
        .limit(1);
      if (parentRow) {
        parentNode = {
          id: parentRow.id,
          projectId: parentRow.projectId,
          type: parentRow.type as WorkItemType,
          bugLevel: (parentRow.bugLevel as BugLevel) ?? null,
          parentId: parentRow.parentId,
          deletedAt: parentRow.deletedAt,
        };
      }
    }

    const parentCheck = validateParentRelation(
      {
        projectId: input.projectId,
        type: input.type,
        bugLevel: effectiveBugLevel,
      },
      parentNode,
    );
    if (!parentCheck.valid) {
      throw badRequest(parentCheck.code, parentCheck.message);
    }

    // Resolve board placement for board-eligible items (TASK, STORY, BUG)
    const isBoardEligible =
      input.type === 'TASK' || input.type === 'STORY' || input.type === 'BUG';
    let targetColumnId = input.columnId ?? null;
    let targetSwimlaneId = input.swimlaneId ?? null;
    let initialState = 'NEW';

    if (input.iterationId) {
      await this.assertIterationBelongsToProject(input.projectId, input.iterationId);
    }

    if (isBoardEligible) {
      const { columns, lanes } = await this.ensureDefaultBoardConfig(input.projectId);
      const chosenCol = targetColumnId
        ? columns.find((c) => c.id === targetColumnId)
        : columns[0];
      if (!chosenCol) {
        throw badRequest('VALIDATION_ERROR', 'Invalid columnId for this project.');
      }
      targetColumnId = chosenCol.id;
      initialState = chosenCol.mappedState;

      const chosenLane = targetSwimlaneId
        ? lanes.find((l) => l.id === targetSwimlaneId)
        : (lanes.find((l) => l.isDefault) ?? lanes[0]);
      targetSwimlaneId = chosenLane ? chosenLane.id : null;
    }

    // Compute O(1) LexoRank at tail of target column
    let rankCode = LexoRankEngine.firstRank(0);
    if (targetColumnId) {
      const [tail] = await this.db
        .select({ rankCode: workItems.rankCode })
        .from(workItems)
        .where(and(eq(workItems.columnId, targetColumnId), isNull(workItems.deletedAt)))
        .orderBy(sql`${workItems.rankCode} COLLATE "C" DESC`)
        .limit(1);
      if (tail) {
        rankCode = LexoRankEngine.rankAfter(tail.rankCode, true);
      }
    }

    const originalEst = input.originalEstimate ?? 0;
    const completed = input.completedWork ?? 0;
    const remaining =
      initialState === 'CLOSED'
        ? 0
        : (input.remainingWork !== undefined ? input.remainingWork : originalEst);

    const [created] = await this.db
      .insert(workItems)
      .values({
        projectId: input.projectId,
        parentId: input.parentId ?? null,
        iterationId: input.iterationId ?? null,
        columnId: targetColumnId,
        swimlaneId: targetSwimlaneId,
        assigneeId: input.assigneeId ?? null,
        type: input.type,
        bugLevel: effectiveBugLevel,
        title: input.title.trim(),
        description: sanitizePlainText(input.description ?? ''),
        acceptanceCriteria: sanitizePlainText(input.acceptanceCriteria ?? ''),
        valueArea: input.valueArea ?? 'BUSINESS',
        priority: input.priority ?? 2,
        state: initialState,
        activity: input.activity ?? 'Development',
        storyPoints: formatNumeric(input.storyPoints ?? 0),
        originalEstimate: formatNumeric(originalEst),
        completedWork: formatNumeric(completed),
        remainingWork: formatNumeric(remaining),
        plannedStartDate: input.plannedStartDate ?? null,
        dueDate: input.dueDate ?? null,
        rankCode,
        version: 1,
        createdBy: actor.userId,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to insert work item');
    }

    await this.db.insert(workItemHistory).values({
      workItemId: created.id,
      actorId: actor.userId,
      fieldName: 'state',
      oldValue: null,
      newValue: created.state,
    });

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'WORK_ITEM',
      action: 'WORK_ITEM_CREATED',
      resourceType: 'work_item',
      resourceId: created.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { type: created.type, title: created.title, parentId: created.parentId },
    });

    await this.eventBus.publish({
      type: 'ITEM_UPSERTED',
      projectId: created.projectId,
      item: toBroadcastWorkItem(created),
    });

    return toWorkItemDTO(created);
  }

  async updateWorkItem(
    workItemId: string,
    input: UpdateWorkItemInput,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<WorkItemDTO> {
    const [existing] = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Work item not found.');
    }

    await this.assertProjectInActiveOrg(existing.projectId, actor, meta);

    const canEdit = PolicyEvaluator.canPerform(
      actor.policy,
      'work_item.edit_team',
      {
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        ownPermission: 'work_item.edit_own',
        teamPermission: 'work_item.edit_team',
      },
      actor.userId,
    );
    if (!canEdit) {
      throw forbidden('FORBIDDEN', 'You do not have permission to edit this work item.');
    }

    if (
      input.assigneeId !== undefined &&
      input.assigneeId !== existing.assigneeId &&
      input.assigneeId !== actor.userId &&
      !PolicyEvaluator.hasPermission(actor.policy, 'work_item.reassign', existing.projectId)
    ) {
      throw forbidden('FORBIDDEN', 'You do not have permission to reassign this work item.');
    }

    const nextBugLevel: BugLevel =
      existing.type === 'BUG'
        ? (input.bugLevel !== undefined ? input.bugLevel : ((existing.bugLevel as BugLevel) ?? 'TASK_LEVEL'))
        : null;

    // Validate hierarchy & cycle if parentId or bugLevel changed
    const parentChanged = input.parentId !== undefined && input.parentId !== existing.parentId;
    if (parentChanged || (existing.type === 'BUG' && input.bugLevel !== undefined)) {
      const proposedParentId = input.parentId !== undefined ? input.parentId : existing.parentId;
      let parentNode = null;
      if (proposedParentId) {
        const projectRows = await this.db
          .select({
            id: workItems.id,
            projectId: workItems.projectId,
            type: workItems.type,
            bugLevel: workItems.bugLevel,
            parentId: workItems.parentId,
            deletedAt: workItems.deletedAt,
          })
          .from(workItems)
          .where(and(eq(workItems.projectId, existing.projectId), isNull(workItems.deletedAt)));

        const mapById = new Map(projectRows.map((r) => [r.id, r]));
        const hasCycle = detectCycle(
          existing.id,
          proposedParentId,
          (id) => mapById.get(id)?.parentId ?? null,
        );
        if (hasCycle) {
          throw badRequest('INVALID_HIERARCHY', 'Cycle detected in work item parent hierarchy.');
        }

        const p = mapById.get(proposedParentId);
        if (p) {
          parentNode = {
            id: p.id,
            projectId: p.projectId,
            type: p.type as WorkItemType,
            bugLevel: (p.bugLevel as BugLevel) ?? null,
            parentId: p.parentId,
            deletedAt: p.deletedAt,
          };
        }
      }

      const check = validateParentRelation(
        {
          projectId: existing.projectId,
          type: existing.type as WorkItemType,
          bugLevel: nextBugLevel,
        },
        parentNode,
      );
      if (!check.valid) {
        throw badRequest(check.code, check.message);
      }
    }

    if (input.iterationId) {
      await this.assertIterationBelongsToProject(existing.projectId, input.iterationId);
    }

    const expectedVersion = input.version ?? existing.version;
    const nextState = input.state ?? existing.state;
    const nextRemaining =
      nextState === 'CLOSED'
        ? '0.00'
        : input.remainingWork !== undefined
          ? formatNumeric(input.remainingWork)
          : existing.remainingWork;

    const [updated] = await this.db
      .update(workItems)
      .set({
        parentId: input.parentId !== undefined ? input.parentId : existing.parentId,
        iterationId: input.iterationId !== undefined ? input.iterationId : existing.iterationId,
        columnId: input.columnId !== undefined ? input.columnId : existing.columnId,
        swimlaneId: input.swimlaneId !== undefined ? input.swimlaneId : existing.swimlaneId,
        assigneeId: input.assigneeId !== undefined ? input.assigneeId : existing.assigneeId,
        bugLevel: nextBugLevel,
        title: input.title !== undefined ? input.title.trim() : existing.title,
        description:
          input.description !== undefined
            ? sanitizePlainText(input.description)
            : existing.description,
        acceptanceCriteria:
          input.acceptanceCriteria !== undefined
            ? sanitizePlainText(input.acceptanceCriteria)
            : existing.acceptanceCriteria,
        valueArea: input.valueArea !== undefined ? input.valueArea : existing.valueArea,
        priority: input.priority !== undefined ? input.priority : existing.priority,
        state: nextState,
        activity: input.activity !== undefined ? input.activity : existing.activity,
        storyPoints:
          input.storyPoints !== undefined
            ? formatNumeric(input.storyPoints)
            : existing.storyPoints,
        originalEstimate:
          input.originalEstimate !== undefined
            ? formatNumeric(input.originalEstimate)
            : existing.originalEstimate,
        completedWork:
          input.completedWork !== undefined
            ? formatNumeric(input.completedWork)
            : existing.completedWork,
        remainingWork: nextRemaining,
        plannedStartDate:
          input.plannedStartDate !== undefined
            ? input.plannedStartDate
            : existing.plannedStartDate,
        dueDate: input.dueDate !== undefined ? input.dueDate : existing.dueDate,
        version: sql`${workItems.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workItems.id, workItemId),
          eq(workItems.version, expectedVersion),
          isNull(workItems.deletedAt),
        ),
      )
      .returning();

    if (!updated) {
      throw conflict('VERSION_CONFLICT', 'Work item was modified concurrently. Please refresh.');
    }

    const diffs = computeFieldDiffs(extractTrackedFields(existing), extractTrackedFields(updated));
    if (diffs.length > 0) {
      await this.db.insert(workItemHistory).values(
        diffs.map((d) => ({
          workItemId: updated.id,
          actorId: actor.userId,
          fieldName: d.fieldName,
          oldValue: d.oldValue,
          newValue: d.newValue,
        })),
      );
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'WORK_ITEM',
      action: 'WORK_ITEM_UPDATED',
      resourceType: 'work_item',
      resourceId: updated.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { version: updated.version, changedFields: diffs.map((d) => d.fieldName) },
    });

    await this.eventBus.publish({
      type: 'ITEM_UPSERTED',
      projectId: updated.projectId,
      item: toBroadcastWorkItem(updated),
    });

    return toWorkItemDTO(updated);
  }

  async softDeleteWorkItem(
    workItemId: string,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ id: string; deletedAt: string }> {
    const [existing] = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Work item not found.');
    }

    await this.assertProjectInActiveOrg(existing.projectId, actor, meta);

    const canDelete = PolicyEvaluator.canPerform(
      actor.policy,
      'work_item.delete_team',
      {
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        ownPermission: 'work_item.delete_own',
        teamPermission: 'work_item.delete_team',
      },
      actor.userId,
    );
    if (!canDelete) {
      throw forbidden('FORBIDDEN', 'You do not have permission to delete this work item.');
    }

    const now = new Date();
    const [deleted] = await this.db
      .update(workItems)
      .set({
        deletedAt: now,
        version: sql`${workItems.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .returning();

    if (!deleted) {
      throw notFound('Work item not found.');
    }

    await this.db.insert(workItemHistory).values({
      workItemId: deleted.id,
      actorId: actor.userId,
      fieldName: 'deletedAt',
      oldValue: null,
      newValue: now.toISOString(),
    });

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'WORK_ITEM',
      action: 'WORK_ITEM_DELETED',
      resourceType: 'work_item',
      resourceId: deleted.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });

    await this.eventBus.publish({
      type: 'ITEM_DELETED',
      projectId: deleted.projectId,
      itemId: deleted.id,
      assigneeId: deleted.assigneeId,
      version: deleted.version,
    });

    return { id: deleted.id, deletedAt: now.toISOString() };
  }

  /**
   * 4-Category Orphan & Hygiene Check (US-11):
   * 1. MISSING_PARENT
   * 2. UNLINKED_STORY_OR_BUG
   * 3. ITERATION_MISMATCH
   * 4. ZERO_REMAINING_OPEN_TASK
   */
  async runOrphanCheck(projectId: string, actor: AuthRequestContext): Promise<OrphanIssueDTO[]> {
    await this.assertProjectInActiveOrg(projectId, actor);

    const visibility = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, projectId);
    if (visibility === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project.');
    }

    const rows = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), isNull(workItems.deletedAt)));

    const activeById = new Map(rows.map((r) => [r.id, r]));
    const scopedRows =
      visibility === 'OWN_ONLY' ? rows.filter((r) => r.assigneeId === actor.userId) : rows;

    const issues: OrphanIssueDTO[] = [];

    for (const item of scopedRows) {
      const parent = item.parentId ? activeById.get(item.parentId) : undefined;

      // 1. MISSING_PARENT: Task without active parent
      if (item.type === 'TASK' && (!item.parentId || !parent)) {
        issues.push({
          category: 'MISSING_PARENT',
          workItemId: item.id,
          title: item.title,
          type: item.type,
          state: item.state,
          assigneeId: item.assigneeId,
          detail: 'Task is missing an active parent Story.',
        });
      }

      // 2. UNLINKED_STORY_OR_BUG
      if ((item.type === 'STORY' || item.type === 'BUG') && (!item.parentId || !parent)) {
        issues.push({
          category: 'UNLINKED_STORY_OR_BUG',
          workItemId: item.id,
          title: item.title,
          type: item.type,
          state: item.state,
          assigneeId: item.assigneeId,
          detail:
            item.type === 'STORY'
              ? 'Story is not linked to a parent Feature.'
              : 'Bug is not linked to a parent Story or Feature.',
        });
      }

      // 3. ITERATION_MISMATCH: Task iteration differs from parent Story iteration
      if (item.type === 'TASK' && parent && item.iterationId !== parent.iterationId) {
        issues.push({
          category: 'ITERATION_MISMATCH',
          workItemId: item.id,
          title: item.title,
          type: item.type,
          state: item.state,
          assigneeId: item.assigneeId,
          detail: `Task sprint does not match parent "${parent.title}".`,
        });
      }

      // 4. ZERO_REMAINING_OPEN_TASK
      if (
        item.type === 'TASK' &&
        item.state !== 'CLOSED' &&
        Number(item.originalEstimate) > 0 &&
        Number(item.remainingWork) === 0
      ) {
        issues.push({
          category: 'ZERO_REMAINING_OPEN_TASK',
          workItemId: item.id,
          title: item.title,
          type: item.type,
          state: item.state,
          assigneeId: item.assigneeId,
          detail: 'Open task has remaining work of 0h despite having an original estimate.',
        });
      }
    }

    return issues;
  }

  async listComments(
    workItemId: string,
    actor: AuthRequestContext,
  ): Promise<
    Array<{
      id: string;
      workItemId: string;
      authorId: string;
      authorName: string;
      bodySanitized: string;
      createdAt: string;
    }>
  > {
    await this.getWorkItemById(workItemId, actor);

    const rows = await this.db
      .select({
        id: workItemComments.id,
        workItemId: workItemComments.workItemId,
        authorId: workItemComments.authorId,
        authorName: users.displayName,
        bodySanitized: workItemComments.bodySanitized,
        createdAt: workItemComments.createdAt,
      })
      .from(workItemComments)
      .innerJoin(users, eq(workItemComments.authorId, users.id))
      .where(and(eq(workItemComments.workItemId, workItemId), isNull(workItemComments.deletedAt)))
      .orderBy(asc(workItemComments.createdAt));

    return rows.map((r) => ({
      id: r.id,
      workItemId: r.workItemId,
      authorId: r.authorId,
      authorName: r.authorName,
      bodySanitized: r.bodySanitized,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async addComment(
    workItemId: string,
    rawBody: string,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{
    id: string;
    workItemId: string;
    authorId: string;
    authorName: string;
    bodySanitized: string;
    createdAt: string;
  }> {
    const item = await this.getWorkItemById(workItemId, actor);
    if (!PolicyEvaluator.hasPermission(actor.policy, 'work_item.comment', item.projectId)) {
      throw forbidden('FORBIDDEN', 'You do not have permission to comment on work items.');
    }

    // SECURITY-05 / BR-WI-06: Sanitize HTML/XSS before persistence
    const sanitized = sanitizePlainText(rawBody.trim());
    const [inserted] = await this.db
      .insert(workItemComments)
      .values({
        workItemId,
        authorId: actor.userId,
        bodySanitized: sanitized,
      })
      .returning();

    if (!inserted) {
      throw new Error('Failed to create comment');
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'WORK_ITEM',
      action: 'WORK_ITEM_COMMENT_ADDED',
      resourceType: 'work_item',
      resourceId: workItemId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });

    return {
      id: inserted.id,
      workItemId: inserted.workItemId,
      authorId: inserted.authorId,
      authorName: actor.user.displayName,
      bodySanitized: inserted.bodySanitized,
      createdAt: inserted.createdAt.toISOString(),
    };
  }

  async listHistory(
    workItemId: string,
    actor: AuthRequestContext,
  ): Promise<
    Array<{
      id: string;
      workItemId: string;
      actorId: string;
      actorName: string;
      fieldName: string;
      oldValue: unknown;
      newValue: unknown;
      oldDisplay: string | null;
      newDisplay: string | null;
      createdAt: string;
    }>
  > {
    await this.getWorkItemById(workItemId, actor);

    const rows = await this.db
      .select({
        id: workItemHistory.id,
        workItemId: workItemHistory.workItemId,
        actorId: workItemHistory.actorId,
        actorName: users.displayName,
        fieldName: workItemHistory.fieldName,
        oldValue: workItemHistory.oldValue,
        newValue: workItemHistory.newValue,
        createdAt: workItemHistory.createdAt,
      })
      .from(workItemHistory)
      .leftJoin(users, eq(workItemHistory.actorId, users.id))
      .where(eq(workItemHistory.workItemId, workItemId))
      .orderBy(desc(workItemHistory.createdAt));

    // Collect referenced UUIDs by entity type to resolve human-readable labels in batch
    const colIds = new Set<string>();
    const laneIds = new Set<string>();
    const sprintIds = new Set<string>();
    const userIds = new Set<string>();
    const parentIds = new Set<string>();

    const collectId = (set: Set<string>, val: unknown) => {
      if (typeof val === 'string' && val.length >= 32) {
        set.add(val);
      }
    };

    for (const r of rows) {
      if (r.fieldName === 'columnId') {
        collectId(colIds, r.oldValue);
        collectId(colIds, r.newValue);
      } else if (r.fieldName === 'swimlaneId') {
        collectId(laneIds, r.oldValue);
        collectId(laneIds, r.newValue);
      } else if (r.fieldName === 'iterationId') {
        collectId(sprintIds, r.oldValue);
        collectId(sprintIds, r.newValue);
      } else if (r.fieldName === 'assigneeId') {
        collectId(userIds, r.oldValue);
        collectId(userIds, r.newValue);
      } else if (r.fieldName === 'parentId') {
        collectId(parentIds, r.oldValue);
        collectId(parentIds, r.newValue);
      }
    }

    const [colRows, laneRows, sprintRows, userRows, parentRows] = await Promise.all([
      colIds.size > 0
        ? this.db
            .select({ id: boardColumns.id, name: boardColumns.name })
            .from(boardColumns)
            .where(inArray(boardColumns.id, Array.from(colIds)))
        : Promise.resolve([]),
      laneIds.size > 0
        ? this.db
            .select({ id: swimlanes.id, name: swimlanes.name })
            .from(swimlanes)
            .where(inArray(swimlanes.id, Array.from(laneIds)))
        : Promise.resolve([]),
      sprintIds.size > 0
        ? this.db
            .select({ id: sprintIterations.id, name: sprintIterations.name })
            .from(sprintIterations)
            .where(inArray(sprintIterations.id, Array.from(sprintIds)))
        : Promise.resolve([]),
      userIds.size > 0
        ? this.db
            .select({ id: users.id, displayName: users.displayName })
            .from(users)
            .where(inArray(users.id, Array.from(userIds)))
        : Promise.resolve([]),
      parentIds.size > 0
        ? this.db
            .select({ id: workItems.id, type: workItems.type, title: workItems.title })
            .from(workItems)
            .where(inArray(workItems.id, Array.from(parentIds)))
        : Promise.resolve([]),
    ]);

    const colMap = new Map(colRows.map((c) => [c.id, c.name]));
    const laneMap = new Map(laneRows.map((l) => [l.id, l.name]));
    const sprintMap = new Map(sprintRows.map((s) => [s.id, s.name]));
    const userMap = new Map(userRows.map((u) => [u.id, u.displayName]));
    const parentMap = new Map(parentRows.map((p) => [p.id, `[${p.type}] ${p.title}`]));

    const resolveDisplay = (fieldName: string, val: unknown): string | null => {
      if (val === null || val === undefined) return null;
      if (typeof val === 'string') {
        if (fieldName === 'columnId') return colMap.get(val) ?? val;
        if (fieldName === 'swimlaneId') return laneMap.get(val) ?? val;
        if (fieldName === 'iterationId') return sprintMap.get(val) ?? val;
        if (fieldName === 'assigneeId') return userMap.get(val) ?? val;
        if (fieldName === 'parentId') return parentMap.get(val) ?? val;
        return val;
      }
      if (typeof val === 'number' || typeof val === 'boolean') {
        return String(val);
      }
      return JSON.stringify(val);
    };

    return rows.map((r) => ({
      id: r.id,
      workItemId: r.workItemId,
      actorId: r.actorId,
      actorName: r.actorName ?? 'System',
      fieldName: r.fieldName,
      oldValue: r.oldValue,
      newValue: r.newValue,
      oldDisplay: resolveDisplay(r.fieldName, r.oldValue),
      newDisplay: resolveDisplay(r.fieldName, r.newValue),
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
