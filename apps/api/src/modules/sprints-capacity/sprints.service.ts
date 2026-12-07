import {
  CapacityOverlapEngine,
  PolicyEvaluator,
  isResourceInActiveOrg,
  type OverlapTaskInput,
  type OverlapTimelineResult,
  type TeamCapacitySummary,
  type WorkItemHierarchyNode,
} from '@boardsync/shared';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  memberDaysOff,
  projectMembers,
  projects,
  sprintDailySnapshots,
  sprintIterations,
  teamCapacities,
  teamDaysOff,
  users,
  workItemHistory,
  workItems,
} from '../../db/schema.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthRequestContext } from '../rbac/rbac.guard.js';
import type { RealtimeEventBus } from '../realtime/event-bus.js';
import {
  toBroadcastWorkItem,
  toWorkItemDTO,
  type RequestMeta,
  type WorkItemDTO,
} from '../work-items/work-items.service.js';
import {
  EXTERNAL_MASKED_PROJECT_ID,
  buildBurndownSeries,
  classifyMemberWorkloadRisk,
  maskUnauthorizedOverlapTasks,
  sortTeamWorkloadByPriority,
  type BurndownPointDTO,
  type TeamWorkloadAlertReason,
  type TeamWorkloadRiskLevel,
} from './analytics-rules.js';

export interface SprintIterationDTO {
  id: string;
  projectId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  createdAt: string;
  updatedAt: string;
}

export interface ExternalBusySummaryDTO {
  hasExternalOverlap: boolean;
  overloadedDaysCount: number;
  externalRemainingHours: number;
}

export interface SprintCapacityResponse {
  iteration: SprintIterationDTO;
  teamDaysOff: Array<{ id: string; offDate: string; description: string | null }>;
  entries: Array<{
    id: string;
    userId: string;
    displayName: string;
    dailyHours: number;
    activity: string;
    memberDaysOff: Array<{ id: string; offDate: string; description: string | null }>;
  }>;
  summary: TeamCapacitySummary;
  externalBusyByUserId: Record<string, ExternalBusySummaryDTO>;
  sprintItems: WorkItemDTO[];
}

export interface MyWorkProjectGroupDTO {
  projectId: string;
  projectKey: string;
  projectName: string;
  totalRemainingHours: number;
  items: WorkItemDTO[];
}

export interface MyWorkResponse {
  userId: string;
  defaultDailyHours: number;
  totalRemainingHours: number;
  groups: MyWorkProjectGroupDTO[];
}

export interface VelocityBarDTO {
  iterationId: string;
  iterationName: string;
  status: string;
  committedPoints: number;
  completedPoints: number;
  completedHours: number;
}

export interface PortfolioRollupNodeDTO {
  id: string;
  parentId: string | null;
  type: 'EPIC' | 'FEATURE' | 'STORY';
  title: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  totalLeafTasks: number;
  completedLeafTasks: number;
  totalRemainingHours: number;
  totalCompletedHours: number;
  progressPercent: number;
}

export interface TeamMemberProjectLoadDTO {
  projectId: string;
  projectKey: string;
  projectName: string;
  isRestricted: boolean;
  allocatedHoursInRange: number;
}

export interface TeamMemberWorkloadDTO {
  userId: string;
  displayName: string;
  email: string;
  defaultDailyHours: number;
  riskLevel: TeamWorkloadRiskLevel;
  alertReasons: TeamWorkloadAlertReason[];
  totalRemainingHours: number;
  overloadedDaysCount: number;
  multiProjectOverlapDaysCount: number;
  peakDayHours: number;
  peakDayDate: string | null;
  peakUtilizationPercent: number;
  avgUtilizationPercent: number;
  projects: TeamMemberProjectLoadDTO[];
  timeline: OverlapTimelineResult;
}

export interface TeamWorkloadRadarResponse {
  rangeStartDate: string;
  rangeEndDate: string;
  days: number;
  accessibleProjects: Array<{ id: string; projectKey: string; name: string }>;
  summary: {
    totalMembers: number;
    criticalCount: number;
    warningCount: number;
    healthyCount: number;
    totalTeamRemainingHours: number;
  };
  members: TeamMemberWorkloadDTO[];
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addUtcDays(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function toSprintDTO(row: typeof sprintIterations.$inferSelect): SprintIterationDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    status: row.status as SprintIterationDTO['status'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toHierarchyNode(row: typeof workItems.$inferSelect): WorkItemHierarchyNode {
  return {
    id: row.id,
    projectId: row.projectId,
    parentId: row.parentId,
    iterationId: row.iterationId,
    assigneeId: row.assigneeId,
    type: row.type as WorkItemHierarchyNode['type'],
    bugLevel: (row.bugLevel as WorkItemHierarchyNode['bugLevel']) ?? null,
    title: row.title,
    state: row.state as WorkItemHierarchyNode['state'],
    activity: row.activity,
    remainingWork: Number(row.remainingWork),
    completedWork: Number(row.completedWork),
    originalEstimate: Number(row.originalEstimate),
    plannedStartDate: row.plannedStartDate,
    dueDate: row.dueDate,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export class SprintsService {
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

  async listProjectSprints(
    projectId: string,
    actor: AuthRequestContext,
  ): Promise<SprintIterationDTO[]> {
    await this.assertProjectInActiveOrg(projectId, actor);

    const scope = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, projectId);
    if (scope === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project.');
    }

    const rows = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.projectId, projectId))
      .orderBy(desc(sprintIterations.startDate));

    return rows.map(toSprintDTO);
  }

  async createSprint(
    projectId: string,
    input: {
      name: string;
      startDate: string;
      endDate: string;
      status?: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | undefined;
    },
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<SprintIterationDTO> {
    await this.assertProjectInActiveOrg(projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'sprint.manage', projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: sprint.manage');
    }
    if (input.endDate < input.startDate) {
      throw badRequest('VALIDATION_ERROR', 'Sprint endDate must be on or after startDate.');
    }

    const [created] = await this.db
      .insert(sprintIterations)
      .values({
        projectId,
        name: input.name.trim(),
        startDate: new Date(`${input.startDate}T00:00:00.000Z`),
        endDate: new Date(`${input.endDate}T23:59:59.000Z`),
        status: input.status ?? 'PLANNED',
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create sprint iteration');
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'SPRINT_CREATED',
      resourceType: 'sprint_iteration',
      resourceId: created.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { name: created.name, startDate: input.startDate, endDate: input.endDate },
    });

    return toSprintDTO(created);
  }

  async updateSprint(
    sprintId: string,
    input: {
      name?: string | undefined;
      startDate?: string | undefined;
      endDate?: string | undefined;
      status?: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | undefined;
    },
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<SprintIterationDTO> {
    const [existing] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, sprintId))
      .limit(1);
    if (!existing) {
      throw notFound('Sprint iteration not found.');
    }

    await this.assertProjectInActiveOrg(existing.projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'sprint.manage', existing.projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: sprint.manage');
    }

    const nextStart = input.startDate ?? toIsoDate(existing.startDate);
    const nextEnd = input.endDate ?? toIsoDate(existing.endDate);
    if (nextEnd < nextStart) {
      throw badRequest('VALIDATION_ERROR', 'Sprint endDate must be on or after startDate.');
    }

    const [updated] = await this.db
      .update(sprintIterations)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        startDate: new Date(`${nextStart}T00:00:00.000Z`),
        endDate: new Date(`${nextEnd}T23:59:59.000Z`),
        status: input.status ?? existing.status,
        updatedAt: new Date(),
      })
      .where(eq(sprintIterations.id, sprintId))
      .returning();

    if (!updated) {
      throw notFound('Sprint iteration not found.');
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'SPRINT_UPDATED',
      resourceType: 'sprint_iteration',
      resourceId: updated.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { status: updated.status, startDate: nextStart, endDate: nextEnd },
    });

    return toSprintDTO(updated);
  }

  async deleteSprint(
    sprintId: string,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ movedToBacklogCount: number }> {
    const [existing] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, sprintId))
      .limit(1);
    if (!existing) {
      throw notFound('Sprint iteration not found.');
    }

    await this.assertProjectInActiveOrg(existing.projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'sprint.manage', existing.projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: sprint.manage');
    }

    const movedToBacklogCount = await this.db.transaction(async (tx) => {
      // Safely move any work items in this sprint back to Backlog before removing the sprint
      const moved = await tx
        .update(workItems)
        .set({ iterationId: null, updatedAt: new Date() })
        .where(and(eq(workItems.iterationId, sprintId), isNull(workItems.deletedAt)))
        .returning({ id: workItems.id });

      await tx.delete(sprintIterations).where(eq(sprintIterations.id, sprintId));
      return moved.length;
    });

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'SPRINT_DELETED',
      resourceType: 'sprint_iteration',
      resourceId: sprintId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      beforeState: {
        name: existing.name,
        startDate: toIsoDate(existing.startDate),
        endDate: toIsoDate(existing.endDate),
        status: existing.status,
      },
      afterState: { movedToBacklogCount },
      severity: 'WARN',
    });

    return { movedToBacklogCount };
  }

  async getSprintCapacity(
    sprintId: string,
    actor: AuthRequestContext,
  ): Promise<SprintCapacityResponse> {
    const [sprint] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, sprintId))
      .limit(1);
    if (!sprint) {
      throw notFound('Sprint iteration not found.');
    }

    await this.assertProjectInActiveOrg(sprint.projectId, actor);

    const scope = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, sprint.projectId);
    if (scope === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this sprint.');
    }

    const sprintStart = toIsoDate(sprint.startDate);
    const sprintEnd = toIsoDate(sprint.endDate);

    const tDaysOff = await this.db
      .select()
      .from(teamDaysOff)
      .where(eq(teamDaysOff.iterationId, sprintId))
      .orderBy(asc(teamDaysOff.offDate));

    const capRows = await this.db
      .select({
        id: teamCapacities.id,
        userId: teamCapacities.userId,
        displayName: users.displayName,
        dailyHours: teamCapacities.dailyHours,
        activity: teamCapacities.activity,
      })
      .from(teamCapacities)
      .innerJoin(users, eq(teamCapacities.userId, users.id))
      .where(eq(teamCapacities.iterationId, sprintId))
      .orderBy(asc(users.displayName));

    const capIds = capRows.map((c) => c.id);
    const mDaysOffRows =
      capIds.length > 0
        ? await this.db
            .select()
            .from(memberDaysOff)
            .where(inArray(memberDaysOff.capacityId, capIds))
            .orderBy(asc(memberDaysOff.offDate))
        : [];

    const offByCapId = new Map<
      string,
      Array<{ id: string; offDate: string; description: string | null }>
    >();
    for (const row of mDaysOffRows) {
      const list = offByCapId.get(row.capacityId) ?? [];
      list.push({ id: row.id, offDate: row.offDate, description: row.description });
      offByCapId.set(row.capacityId, list);
    }

    const sprintWorkItemRows = await this.db
      .select()
      .from(workItems)
      .where(
        and(
          eq(workItems.projectId, sprint.projectId),
          eq(workItems.iterationId, sprintId),
          isNull(workItems.deletedAt),
        ),
      )
      .orderBy(sql`${workItems.rankCode} COLLATE "C" ASC`);

    const scopedItems =
      scope === 'OWN_ONLY'
        ? sprintWorkItemRows.filter((r) => r.assigneeId === actor.userId)
        : sprintWorkItemRows;

    const leafTasks = CapacityOverlapEngine.filterLeafWorkloadTasks(
      scopedItems.map(toHierarchyNode),
    );

    const teamOffDates = tDaysOff.map((d) => d.offDate);
    const memberInputsByUser = new Map<
      string,
      {
        userId: string;
        sprintStartDate: string;
        sprintEndDate: string;
        teamOffDates: string[];
        activities: Array<{ activity: string; dailyHours: number; memberOffDates: string[] }>;
      }
    >();

    for (const c of capRows) {
      if (scope === 'OWN_ONLY' && c.userId !== actor.userId) continue;
      const existing = memberInputsByUser.get(c.userId) ?? {
        userId: c.userId,
        sprintStartDate: sprintStart,
        sprintEndDate: sprintEnd,
        teamOffDates,
        activities: [],
      };
      existing.activities.push({
        activity: c.activity,
        dailyHours: Number(c.dailyHours),
        memberOffDates: (offByCapId.get(c.id) ?? []).map((d) => d.offDate),
      });
      memberInputsByUser.set(c.userId, existing);
    }

    const summary = CapacityOverlapEngine.calculateTeamCapacity(
      Array.from(memberInputsByUser.values()),
      leafTasks,
    );

    // Privacy-preserving external busy indicator for each visible member (US-25, BR-OV-01)
    const externalBusyByUserId: Record<string, ExternalBusySummaryDTO> = {};
    for (const userId of memberInputsByUser.keys()) {
      const timeline = await this.computeOverlapForUser(userId, actor, sprintStart, sprintEnd);
      const hasExternalOverlap = timeline.days.some(
        (d) =>
          d.hasMultiProjectOverlap ||
          d.allocations.some((a) => a.projectId === EXTERNAL_MASKED_PROJECT_ID),
      );
      let externalRemainingHours = 0;
      for (const day of timeline.days) {
        for (const alloc of day.allocations) {
          if (alloc.projectId !== sprint.projectId) {
            externalRemainingHours += alloc.allocatedHours;
          }
        }
      }
      externalBusyByUserId[userId] = {
        hasExternalOverlap: hasExternalOverlap || externalRemainingHours > 0,
        overloadedDaysCount: timeline.overloadedDaysCount,
        externalRemainingHours: Math.round(externalRemainingHours * 100) / 100,
      };
    }

    return {
      iteration: toSprintDTO(sprint),
      teamDaysOff: tDaysOff.map((d) => ({
        id: d.id,
        offDate: d.offDate,
        description: d.description,
      })),
      entries: capRows
        .filter((c) => scope !== 'OWN_ONLY' || c.userId === actor.userId)
        .map((c) => ({
          id: c.id,
          userId: c.userId,
          displayName: c.displayName,
          dailyHours: Number(c.dailyHours),
          activity: c.activity,
          memberDaysOff: offByCapId.get(c.id) ?? [],
        })),
      summary,
      externalBusyByUserId,
      sprintItems: scopedItems.map(toWorkItemDTO),
    };
  }

  async upsertMemberCapacity(
    sprintId: string,
    input: {
      userId: string;
      dailyHours: number;
      activity: string;
      memberOffDates?: Array<{ offDate: string; description?: string | undefined }> | undefined;
    },
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ id: string }> {
    const [sprint] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, sprintId))
      .limit(1);
    if (!sprint) {
      throw notFound('Sprint iteration not found.');
    }

    await this.assertProjectInActiveOrg(sprint.projectId, actor, meta);

    const canManageTeam = PolicyEvaluator.hasPermission(
      actor.policy,
      'capacity.manage_team',
      sprint.projectId,
    );
    const canManageOwn =
      input.userId === actor.userId &&
      PolicyEvaluator.hasPermission(
        actor.policy,
        'capacity.manage_own_days_off',
        sprint.projectId,
      );

    if (!canManageTeam && !canManageOwn) {
      throw forbidden('FORBIDDEN', 'You do not have permission to update this capacity.');
    }

    const [existing] = await this.db
      .select()
      .from(teamCapacities)
      .where(
        and(
          eq(teamCapacities.iterationId, sprintId),
          eq(teamCapacities.userId, input.userId),
          eq(teamCapacities.activity, input.activity),
        ),
      )
      .limit(1);

    let capacityId: string;
    if (existing) {
      if (canManageTeam) {
        await this.db
          .update(teamCapacities)
          .set({ dailyHours: input.dailyHours.toFixed(2) })
          .where(eq(teamCapacities.id, existing.id));
      }
      capacityId = existing.id;
    } else {
      if (!canManageTeam) {
        throw forbidden('FORBIDDEN', 'Only team leads can create new capacity rows.');
      }
      const [inserted] = await this.db
        .insert(teamCapacities)
        .values({
          iterationId: sprintId,
          userId: input.userId,
          dailyHours: input.dailyHours.toFixed(2),
          activity: input.activity,
        })
        .returning({ id: teamCapacities.id });
      if (!inserted) {
        throw new Error('Failed to insert capacity');
      }
      capacityId = inserted.id;
    }

    if (input.memberOffDates !== undefined) {
      await this.db.delete(memberDaysOff).where(eq(memberDaysOff.capacityId, capacityId));
      if (input.memberOffDates.length > 0) {
        await this.db.insert(memberDaysOff).values(
          input.memberOffDates.map((d) => ({
            capacityId,
            offDate: d.offDate,
            description: d.description ?? null,
          })),
        );
      }
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'CAPACITY_UPDATED',
      resourceType: 'team_capacity',
      resourceId: capacityId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });

    return { id: capacityId };
  }

  async addTeamDayOff(
    sprintId: string,
    input: { offDate: string; description?: string | undefined },
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ id: string; offDate: string; description: string | null }> {
    const [sprint] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, sprintId))
      .limit(1);
    if (!sprint) {
      throw notFound('Sprint iteration not found.');
    }

    await this.assertProjectInActiveOrg(sprint.projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'capacity.manage_team', sprint.projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: capacity.manage_team');
    }

    const [created] = await this.db
      .insert(teamDaysOff)
      .values({
        iterationId: sprintId,
        offDate: input.offDate,
        description: input.description ?? null,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to add team day off');
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'TEAM_DAY_OFF_ADDED',
      resourceType: 'sprint_iteration',
      resourceId: sprintId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { offDate: input.offDate },
    });

    return { id: created.id, offDate: created.offDate, description: created.description };
  }

  /**
   * Copy Capacity from a previous Sprint in the same project (US-13).
   */
  async copyCapacityFromSprint(
    targetSprintId: string,
    sourceSprintId: string,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ copiedCount: number }> {
    const [target] = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.id, targetSprintId))
      .limit(1);
    if (!target) {
      throw notFound('Target sprint not found.');
    }

    await this.assertProjectInActiveOrg(target.projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'capacity.manage_team', target.projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: capacity.manage_team');
    }

    const [source] = await this.db
      .select()
      .from(sprintIterations)
      .where(
        and(
          eq(sprintIterations.id, sourceSprintId),
          eq(sprintIterations.projectId, target.projectId),
        ),
      )
      .limit(1);
    if (!source) {
      throw notFound('Source sprint not found in this project.');
    }

    const copiedCount = await this.db.transaction(async (tx) => {
      const sourceRows = await tx
        .select()
        .from(teamCapacities)
        .where(eq(teamCapacities.iterationId, sourceSprintId));

      if (sourceRows.length === 0) return 0;

      const existingTargetRows = await tx
        .select()
        .from(teamCapacities)
        .where(eq(teamCapacities.iterationId, targetSprintId));
      const existingKeys = new Set(
        existingTargetRows.map((r) => `${r.userId}:${r.activity}`),
      );

      let inserted = 0;
      for (const row of sourceRows) {
        const key = `${row.userId}:${row.activity}`;
        if (existingKeys.has(key)) {
          await tx
            .update(teamCapacities)
            .set({ dailyHours: row.dailyHours })
            .where(
              and(
                eq(teamCapacities.iterationId, targetSprintId),
                eq(teamCapacities.userId, row.userId),
                eq(teamCapacities.activity, row.activity),
              ),
            );
        } else {
          await tx.insert(teamCapacities).values({
            iterationId: targetSprintId,
            userId: row.userId,
            dailyHours: row.dailyHours,
            activity: row.activity,
          });
        }
        inserted += 1;
      }
      return inserted;
    });

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'CAPACITY_COPIED',
      resourceType: 'sprint_iteration',
      resourceId: targetSprintId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { sourceSprintId, copiedCount },
    });

    return { copiedCount };
  }

  /**
   * Atomic Story + Child Tasks Sprint Move (US-14, BR-SP-02).
   */
  async moveStoryToSprint(
    storyId: string,
    targetIterationId: string | null,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ movedCount: number; items: WorkItemDTO[] }> {
    const [story] = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.id, storyId), isNull(workItems.deletedAt)))
      .limit(1);
    if (!story) {
      throw notFound('Work item not found.');
    }

    await this.assertProjectInActiveOrg(story.projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'sprint.manage', story.projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: sprint.manage');
    }

    if (targetIterationId) {
      const [sprint] = await this.db
        .select()
        .from(sprintIterations)
        .where(
          and(
            eq(sprintIterations.id, targetIterationId),
            eq(sprintIterations.projectId, story.projectId),
          ),
        )
        .limit(1);
      if (!sprint) {
        throw badRequest('VALIDATION_ERROR', 'Target sprint does not belong to this project.');
      }
    }

    const updatedRows = await this.db.transaction(async (tx) => {
      const children = await tx
        .select()
        .from(workItems)
        .where(
          and(
            eq(workItems.projectId, story.projectId),
            eq(workItems.parentId, story.id),
            isNull(workItems.deletedAt),
          ),
        );

      const allToMove = [story, ...children];
      const ids = allToMove.map((r) => r.id);

      const updated = await tx
        .update(workItems)
        .set({
          iterationId: targetIterationId,
          version: sql`${workItems.version} + 1`,
          updatedAt: new Date(),
        })
        .where(and(inArray(workItems.id, ids), isNull(workItems.deletedAt)))
        .returning();

      for (const prev of allToMove) {
        if (prev.iterationId !== targetIterationId) {
          await tx.insert(workItemHistory).values({
            workItemId: prev.id,
            actorId: actor.userId,
            fieldName: 'iterationId',
            oldValue: prev.iterationId,
            newValue: targetIterationId,
          });
        }
      }

      return updated;
    });

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'SPRINT',
      action: 'STORY_ATOMIC_SPRINT_MOVED',
      resourceType: 'work_item',
      resourceId: story.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { targetIterationId, movedCount: updatedRows.length },
    });

    for (const row of updatedRows) {
      await this.eventBus.publish({
        type: 'ITEM_UPSERTED',
        projectId: row.projectId,
        item: toBroadcastWorkItem(row),
      });
    }

    return {
      movedCount: updatedRows.length,
      items: updatedRows.map(toWorkItemDTO),
    };
  }

  /**
   * Drag-to-Reassign endpoint used on Capacity Bar (US-14).
   */
  async reassignWorkItem(
    workItemId: string,
    assigneeId: string | null,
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

    if (!PolicyEvaluator.hasPermission(actor.policy, 'work_item.reassign', existing.projectId)) {
      await this.auditService.record({
        actorId: actor.userId,
        organizationId: actor.activeOrganizationId,
        eventCategory: 'SECURITY',
        action: 'WORK_ITEM_REASSIGN_DENIED',
        resourceType: 'work_item',
        resourceId: existing.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        severity: 'WARN',
      });
      throw forbidden('FORBIDDEN', 'Missing permission: work_item.reassign');
    }

    const [updated] = await this.db
      .update(workItems)
      .set({
        assigneeId,
        version: sql`${workItems.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .returning();

    if (!updated) {
      throw notFound('Work item not found.');
    }

    if (existing.assigneeId !== assigneeId) {
      await this.db.insert(workItemHistory).values({
        workItemId: updated.id,
        actorId: actor.userId,
        fieldName: 'assigneeId',
        oldValue: existing.assigneeId,
        newValue: assigneeId,
      });
    }

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'WORK_ITEM',
      action: 'WORK_ITEM_REASSIGNED',
      resourceType: 'work_item',
      resourceId: updated.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { oldAssigneeId: existing.assigneeId, newAssigneeId: assigneeId },
    });

    await this.eventBus.publish({
      type: 'ITEM_UPSERTED',
      projectId: updated.projectId,
      item: toBroadcastWorkItem(updated),
    });

    return toWorkItemDTO(updated);
  }

  /**
   * Personal "My Work" Grouped by Project (US-24).
   */
  async getMyWorkGroupedByProject(actor: AuthRequestContext): Promise<MyWorkResponse> {
    const rows = await this.db
      .select({
        item: workItems,
        projectKey: projects.projectKey,
        projectName: projects.name,
      })
      .from(workItems)
      .innerJoin(projects, eq(workItems.projectId, projects.id))
      .where(
        and(
          eq(projects.organizationId, actor.activeOrganizationId),
          eq(workItems.assigneeId, actor.userId),
          isNull(workItems.deletedAt),
          isNull(projects.deletedAt),
          ne(workItems.state, 'CLOSED'),
        ),
      )
      .orderBy(asc(projects.name), sql`${workItems.rankCode} COLLATE "C" ASC`);

    const groupMap = new Map<string, MyWorkProjectGroupDTO>();
    let totalRemainingHours = 0;

    for (const row of rows) {
      const dto = toWorkItemDTO(row.item);
      let group = groupMap.get(dto.projectId);
      if (!group) {
        group = {
          projectId: dto.projectId,
          projectKey: row.projectKey,
          projectName: row.projectName,
          totalRemainingHours: 0,
          items: [],
        };
        groupMap.set(dto.projectId, group);
      }
      group.items.push(dto);
      group.totalRemainingHours = Math.round((group.totalRemainingHours + dto.remainingWork) * 100) / 100;
      totalRemainingHours = Math.round((totalRemainingHours + dto.remainingWork) * 100) / 100;
    }

    return {
      userId: actor.userId,
      defaultDailyHours: actor.user.defaultDailyHours,
      totalRemainingHours,
      groups: Array.from(groupMap.values()),
    };
  }

  /**
   * Cross-Project Work Overlap Timeline & Overload Detection (US-25, Q1 = A default 14 days).
   * Applies Privacy-Preserving Masking when a PM/Admin inspects another member (`BR-OV-01`).
   */
  async getOverlapTimeline(
    targetUserId: string,
    actor: AuthRequestContext,
    options: {
      startDate?: string | undefined;
      endDate?: string | undefined;
      days?: number | undefined;
    } = {},
  ): Promise<OverlapTimelineResult> {
    if (targetUserId !== actor.userId && !actor.policy.isGlobalAdmin && !actor.policy.isOrgAdmin) {
      // Viewer must share at least one project within the active organization with targetUserId
      const targetMemberships = await this.db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .innerJoin(projects, eq(projectMembers.projectId, projects.id))
        .where(
          and(
            eq(projectMembers.userId, targetUserId),
            eq(projects.organizationId, actor.activeOrganizationId),
            isNull(projects.deletedAt),
          ),
        );

      const hasSharedAuthority = targetMemberships.some(
        (m) =>
          PolicyEvaluator.hasPermission(actor.policy, 'capacity.manage_team', m.projectId) ||
          PolicyEvaluator.hasPermission(actor.policy, 'analytics.view_team', m.projectId),
      );
      if (!hasSharedAuthority) {
        throw forbidden(
          'FORBIDDEN',
          'You do not have permission to view this user overlap timeline.',
        );
      }
    }

    const today = toIsoDate(new Date());
    const rangeDays = options.days ?? 14; // Q1 = A default 14 days
    const startDate = options.startDate ?? today;
    const endDate = options.endDate ?? addUtcDays(startDate, Math.max(1, rangeDays) - 1);

    return this.computeOverlapForUser(targetUserId, actor, startDate, endDate);
  }

  private async computeOverlapForUser(
    targetUserId: string,
    viewer: AuthRequestContext,
    startDate: string,
    endDate: string,
  ): Promise<OverlapTimelineResult> {
    const [targetUser] = await this.db
      .select({ defaultDailyHours: users.defaultDailyHours })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    const defaultDailyHours = targetUser ? Number(targetUser.defaultDailyHours) : 8;

    const assignedRows = await this.db
      .select({
        item: workItems,
        projectName: projects.name,
        sprintStartDate: sprintIterations.startDate,
        sprintEndDate: sprintIterations.endDate,
      })
      .from(workItems)
      .innerJoin(projects, eq(workItems.projectId, projects.id))
      .leftJoin(sprintIterations, eq(workItems.iterationId, sprintIterations.id))
      .where(
        and(
          eq(projects.organizationId, viewer.activeOrganizationId),
          eq(workItems.assigneeId, targetUserId),
          isNull(workItems.deletedAt),
          isNull(projects.deletedAt),
          ne(workItems.state, 'CLOSED'),
        ),
      );

    // Leaf-level filter to prevent double counting (BR-SP-01)
    const leafIds = new Set(
      CapacityOverlapEngine.filterLeafWorkloadTasks(
        assignedRows.map((r) => toHierarchyNode(r.item)),
      ).map((l) => l.id),
    );

    const rawTasks: OverlapTaskInput[] = assignedRows
      .filter((r) => leafIds.has(r.item.id))
      .map((r) => ({
        id: r.item.id,
        projectId: r.item.projectId,
        projectName: r.projectName,
        title: r.item.title,
        remainingWork: Number(r.item.remainingWork),
        plannedStartDate: r.item.plannedStartDate,
        dueDate: r.item.dueDate,
        sprintStartDate: r.sprintStartDate ? toIsoDate(r.sprintStartDate) : null,
        sprintEndDate: r.sprintEndDate ? toIsoDate(r.sprintEndDate) : null,
      }));

    // Privacy-preserving masking for unauthorized projects (BR-OV-01, PROP-PRIV-01)
    const maskedTasks = maskUnauthorizedOverlapTasks(
      rawTasks,
      viewer.policy,
      viewer.userId,
      targetUserId,
    );

    // Personal days off across all active capacities of targetUserId
    const personalCaps = await this.db
      .select({ id: teamCapacities.id })
      .from(teamCapacities)
      .where(eq(teamCapacities.userId, targetUserId));
    const capIds = personalCaps.map((c) => c.id);
    const personalOffRows =
      capIds.length > 0
        ? await this.db
            .select({ offDate: memberDaysOff.offDate })
            .from(memberDaysOff)
            .where(inArray(memberDaysOff.capacityId, capIds))
        : [];

    return CapacityOverlapEngine.calculateCrossProjectOverlap({
      userId: targetUserId,
      defaultDailyHours,
      rangeStartDate: startDate,
      rangeEndDate: endDate,
      teamOffDatesByProject: {},
      personalOffDates: personalOffRows.map((r) => r.offDate),
      tasks: maskedTasks,
    });
  }

  /**
   * Sprint Burndown/Burnup (with Q2 = A live projection) + Team Velocity (US-15).
   */
  async getSprintAnalytics(
    projectId: string,
    sprintId: string | undefined,
    actor: AuthRequestContext,
  ): Promise<{
    selectedSprintId: string | null;
    burndown: BurndownPointDTO[];
    velocity: VelocityBarDTO[];
  }> {
    await this.assertProjectInActiveOrg(projectId, actor);

    const scope = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, projectId);
    if (scope === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project.');
    }

    const sprints = await this.db
      .select()
      .from(sprintIterations)
      .where(eq(sprintIterations.projectId, projectId))
      .orderBy(asc(sprintIterations.startDate));

    const projectItems = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), isNull(workItems.deletedAt)));

    // Velocity per sprint
    const velocity: VelocityBarDTO[] = sprints.map((sp) => {
      const spItems = projectItems.filter((i) => i.iterationId === sp.id);
      let committedPoints = 0;
      let completedPoints = 0;
      let completedHours = 0;
      for (const item of spItems) {
        if (item.type === 'STORY' || (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL')) {
          const pts = Number(item.storyPoints);
          committedPoints += pts;
          if (item.state === 'CLOSED') completedPoints += pts;
        }
        if (item.type === 'TASK' || (item.type === 'BUG' && item.bugLevel === 'TASK_LEVEL')) {
          completedHours += Number(item.completedWork);
        }
      }
      return {
        iterationId: sp.id,
        iterationName: sp.name,
        status: sp.status,
        committedPoints: Math.round(committedPoints * 100) / 100,
        completedPoints: Math.round(completedPoints * 100) / 100,
        completedHours: Math.round(completedHours * 100) / 100,
      };
    });

    const selectedSprint =
      (sprintId ? sprints.find((s) => s.id === sprintId) : undefined) ??
      sprints.find((s) => s.status === 'ACTIVE') ??
      sprints[sprints.length - 1] ??
      null;

    if (!selectedSprint) {
      return { selectedSprintId: null, burndown: [], velocity };
    }

    const snaps = await this.db
      .select()
      .from(sprintDailySnapshots)
      .where(eq(sprintDailySnapshots.iterationId, selectedSprint.id))
      .orderBy(asc(sprintDailySnapshots.snapshotDate));

    const tOff = await this.db
      .select({ offDate: teamDaysOff.offDate })
      .from(teamDaysOff)
      .where(eq(teamDaysOff.iterationId, selectedSprint.id));

    // Q2 = A: Compute live real-time leaf-level point for today
    const spItems = projectItems.filter((i) => i.iterationId === selectedSprint.id);
    const activeLeaves = CapacityOverlapEngine.filterLeafWorkloadTasks(
      spItems.map(toHierarchyNode),
    );
    const liveRemaining = activeLeaves.reduce((sum, l) => sum + l.remainingWork, 0);
    const liveCompleted = spItems
      .filter((i) => i.type === 'TASK' || (i.type === 'BUG' && i.bugLevel === 'TASK_LEVEL'))
      .reduce((sum, i) => sum + Number(i.completedWork), 0);
    const liveScope = liveRemaining + liveCompleted;

    const burndown = buildBurndownSeries({
      sprintStartDate: toIsoDate(selectedSprint.startDate),
      sprintEndDate: toIsoDate(selectedSprint.endDate),
      teamOffDates: tOff.map((d) => d.offDate),
      snapshots: snaps.map((s) => ({
        snapshotDate: s.snapshotDate,
        totalRemainingWork: Number(s.totalRemainingWork),
        totalCompletedWork: Number(s.totalCompletedWork),
        totalScopeWork: Number(s.totalScopeWork),
      })),
      livePoint: {
        snapshotDate: toIsoDate(new Date()),
        totalRemainingWork: liveRemaining,
        totalCompletedWork: liveCompleted,
        totalScopeWork: liveScope,
      },
    });

    return {
      selectedSprintId: selectedSprint.id,
      burndown,
      velocity,
    };
  }

  /**
   * Cross-Project Portfolio Rollup (`EPIC` -> `FEATURE` -> `STORY`) for Executive / Admin (US-15).
   */
  async getPortfolioRollup(actor: AuthRequestContext): Promise<PortfolioRollupNodeDTO[]> {
    if (!PolicyEvaluator.hasPermission(actor.policy, 'analytics.view_portfolio')) {
      throw forbidden('FORBIDDEN', 'Missing permission: analytics.view_portfolio');
    }

    const allProjects = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.organizationId, actor.activeOrganizationId), isNull(projects.deletedAt)))
      .orderBy(asc(projects.name));

    const accessibleProjects = allProjects.filter(
      (p) => PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, p.id) !== 'NONE',
    );
    if (accessibleProjects.length === 0) return [];

    const projIds = accessibleProjects.map((p) => p.id);
    const projMap = new Map(accessibleProjects.map((p) => [p.id, p]));

    const allItems = await this.db
      .select()
      .from(workItems)
      .where(and(inArray(workItems.projectId, projIds), isNull(workItems.deletedAt)));

    const parentMap = new Map(allItems.map((i) => [i.id, i.parentId]));
    const statsByNodeId = new Map<
      string,
      { totalTasks: number; closedTasks: number; remaining: number; completed: number }
    >();

    // Attribute every leaf TASK / TASK_LEVEL BUG up its ancestor chain (STORY -> FEATURE -> EPIC)
    for (const item of allItems) {
      const isLeaf = item.type === 'TASK' || (item.type === 'BUG' && item.bugLevel === 'TASK_LEVEL');
      if (!isLeaf) continue;

      let cursor: string | null | undefined = item.parentId;
      let depth = 0;
      while (cursor && depth < 10) {
        depth += 1;
        const agg = statsByNodeId.get(cursor) ?? {
          totalTasks: 0,
          closedTasks: 0,
          remaining: 0,
          completed: 0,
        };
        agg.totalTasks += 1;
        if (item.state === 'CLOSED') agg.closedTasks += 1;
        agg.remaining += Number(item.remainingWork);
        agg.completed += Number(item.completedWork);
        statsByNodeId.set(cursor, agg);
        cursor = parentMap.get(cursor);
      }
    }

    return allItems
      .filter((i) => i.type === 'EPIC' || i.type === 'FEATURE' || i.type === 'STORY')
      .map((i) => {
        const proj = projMap.get(i.projectId)!;
        const agg = statsByNodeId.get(i.id) ?? {
          totalTasks: 0,
          closedTasks: 0,
          remaining: 0,
          completed: 0,
        };
        const progressPercent =
          agg.totalTasks > 0
            ? Math.round((agg.closedTasks / agg.totalTasks) * 100)
            : i.state === 'CLOSED'
              ? 100
              : 0;
        return {
          id: i.id,
          parentId: i.parentId,
          type: i.type as 'EPIC' | 'FEATURE' | 'STORY',
          title: i.title,
          projectId: i.projectId,
          projectKey: proj.projectKey,
          projectName: proj.name,
          totalLeafTasks: agg.totalTasks,
          completedLeafTasks: agg.closedTasks,
          totalRemainingHours: Math.round(agg.remaining * 100) / 100,
          totalCompletedHours: Math.round(agg.completed * 100) / 100,
          progressPercent,
        };
      });
  }

  /**
   * PM / Lead Team Workload Radar — aggregates cross-project overload & overlap timelines
   * for all members within the PM's authorized projects, ranked automatically by priority risk
   * (Overloaded -> Multi-Project Overlap / High Load -> Healthy), with privacy-preserving masking.
   */
  async getTeamWorkloadRadar(
    actor: AuthRequestContext,
    options: {
      startDate?: string | undefined;
      endDate?: string | undefined;
      days?: number | undefined;
      projectId?: string | undefined;
    } = {},
  ): Promise<TeamWorkloadRadarResponse> {
    const allProjects = await this.db
      .select({
        id: projects.id,
        projectKey: projects.projectKey,
        name: projects.name,
      })
      .from(projects)
      .where(and(eq(projects.organizationId, actor.activeOrganizationId), isNull(projects.deletedAt)))
      .orderBy(asc(projects.name));

    const hasGlobalTeamAccess =
      actor.policy.isGlobalAdmin ||
      actor.policy.isOrgAdmin ||
      actor.policy.globalVisibilityScope === 'ALL_TEAMS';

    const authorizedProjects = allProjects.filter(
      (p) =>
        hasGlobalTeamAccess ||
        PolicyEvaluator.hasPermission(actor.policy, 'capacity.manage_team', p.id) ||
        PolicyEvaluator.hasPermission(actor.policy, 'analytics.view_team', p.id),
    );

    if (authorizedProjects.length === 0 && !hasGlobalTeamAccess) {
      throw forbidden(
        'FORBIDDEN',
        'You do not have permission to view team workload radar.',
      );
    }

    const authorizedProjectIds = new Set(authorizedProjects.map((p) => p.id));
    if (options.projectId && !authorizedProjectIds.has(options.projectId)) {
      throw forbidden(
        'FORBIDDEN',
        'You do not have permission to view team workload for this project.',
      );
    }

    const scopedProjectIds = options.projectId
      ? [options.projectId]
      : authorizedProjects.map((p) => p.id);

    const projectById = new Map(allProjects.map((p) => [p.id, p]));

    const memberIds = new Set<string>();
    if (scopedProjectIds.length > 0) {
      const pmRows = await this.db
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(inArray(projectMembers.projectId, scopedProjectIds));
      for (const r of pmRows) {
        memberIds.add(r.userId);
      }
    }

    if (hasGlobalTeamAccess && !options.projectId) {
      const assignedUsers = await this.db
        .select({ assigneeId: workItems.assigneeId })
        .from(workItems)
        .innerJoin(projects, eq(workItems.projectId, projects.id))
        .where(
          and(
            eq(projects.organizationId, actor.activeOrganizationId),
            isNull(projects.deletedAt),
            isNull(workItems.deletedAt),
            ne(workItems.state, 'CLOSED'),
          ),
        );
      for (const row of assignedUsers) {
        if (row.assigneeId) memberIds.add(row.assigneeId);
      }
    }

    const today = toIsoDate(new Date());
    const rangeDays = options.days ?? 14;
    const startDate = options.startDate ?? today;
    const endDate = options.endDate ?? addUtcDays(startDate, Math.max(1, rangeDays) - 1);

    const memberUsers =
      memberIds.size > 0
        ? await this.db
            .select({
              id: users.id,
              displayName: users.displayName,
              email: users.email,
              defaultDailyHours: users.defaultDailyHours,
            })
            .from(users)
            .where(and(inArray(users.id, Array.from(memberIds)), eq(users.isActive, true)))
            .orderBy(asc(users.displayName))
        : [];

    const rawEntries: TeamMemberWorkloadDTO[] = [];

    for (const member of memberUsers) {
      const timeline = await this.computeOverlapForUser(member.id, actor, startDate, endDate);

      let peakDayHours = 0;
      let peakDayDate: string | null = null;
      let peakUtilizationPercent = 0;
      let totalAllocatedInRange = 0;
      let totalCapacityInRange = 0;
      const projectLoadMap = new Map<string, TeamMemberProjectLoadDTO>();

      for (const day of timeline.days) {
        totalAllocatedInRange += day.totalAllocatedHours;
        totalCapacityInRange += day.personalCapacityHours;

        if (day.totalAllocatedHours > peakDayHours) {
          peakDayHours = day.totalAllocatedHours;
          peakDayDate = day.date;
        }

        const dayUtil =
          day.personalCapacityHours > 0
            ? Math.round((day.totalAllocatedHours / day.personalCapacityHours) * 10000) / 100
            : day.totalAllocatedHours > 0
              ? 999
              : 0;
        if (dayUtil > peakUtilizationPercent) {
          peakUtilizationPercent = dayUtil;
        }

        for (const alloc of day.allocations) {
          const isRestricted = alloc.projectId === EXTERNAL_MASKED_PROJECT_ID;
          const projMeta = projectById.get(alloc.projectId);
          const existing = projectLoadMap.get(alloc.projectId) ?? {
            projectId: alloc.projectId,
            projectKey: isRestricted ? 'EXT' : (projMeta?.projectKey ?? 'PRJ'),
            projectName: isRestricted
              ? alloc.projectName
              : (projMeta?.name ?? alloc.projectName),
            isRestricted,
            allocatedHoursInRange: 0,
          };
          existing.allocatedHoursInRange =
            Math.round((existing.allocatedHoursInRange + alloc.allocatedHours) * 100) / 100;
          projectLoadMap.set(alloc.projectId, existing);
        }
      }

      const avgUtilizationPercent =
        totalCapacityInRange > 0
          ? Math.round((totalAllocatedInRange / totalCapacityInRange) * 10000) / 100
          : totalAllocatedInRange > 0
            ? 999
            : 0;

      const projectsInvolved = Array.from(projectLoadMap.values()).sort(
        (a, b) => b.allocatedHoursInRange - a.allocatedHoursInRange,
      );

      const { riskLevel, alertReasons } = classifyMemberWorkloadRisk({
        overloadedDaysCount: timeline.overloadedDaysCount,
        multiProjectOverlapDaysCount: timeline.multiProjectOverlapDaysCount,
        peakUtilizationPercent,
        avgUtilizationPercent,
        hasRestrictedExternalWork: projectsInvolved.some((p) => p.isRestricted),
      });

      rawEntries.push({
        userId: member.id,
        displayName: member.displayName,
        email: member.email,
        defaultDailyHours: Number(member.defaultDailyHours),
        riskLevel,
        alertReasons,
        totalRemainingHours: timeline.totalRemainingHours,
        overloadedDaysCount: timeline.overloadedDaysCount,
        multiProjectOverlapDaysCount: timeline.multiProjectOverlapDaysCount,
        peakDayHours: Math.round(peakDayHours * 100) / 100,
        peakDayDate,
        peakUtilizationPercent: Math.round(peakUtilizationPercent),
        avgUtilizationPercent: Math.round(avgUtilizationPercent),
        projects: projectsInvolved,
        timeline,
      });
    }

    const sortedMembers = sortTeamWorkloadByPriority(rawEntries);

    const summary = {
      totalMembers: sortedMembers.length,
      criticalCount: sortedMembers.filter((m) => m.riskLevel === 'CRITICAL').length,
      warningCount: sortedMembers.filter((m) => m.riskLevel === 'WARNING').length,
      healthyCount: sortedMembers.filter((m) => m.riskLevel === 'HEALTHY').length,
      totalTeamRemainingHours:
        Math.round(sortedMembers.reduce((sum, m) => sum + m.totalRemainingHours, 0) * 100) / 100,
    };

    return {
      rangeStartDate: startDate,
      rangeEndDate: endDate,
      days: rangeDays,
      accessibleProjects: authorizedProjects,
      summary,
      members: sortedMembers,
    };
  }
}
