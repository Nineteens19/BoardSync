import {
  DuplicateRankError,
  LexoRankEngine,
  PolicyEvaluator,
  RankBoundsExhaustedError,
  compareRanksAscii,
  isResourceInActiveOrg,
} from '@boardsync/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  boardColumns,
  projectMembers,
  projects,
  swimlanes,
  users,
  workItemHistory,
  workItems,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthRequestContext } from '../rbac/rbac.guard.js';
import type { RealtimeEventBus } from '../realtime/event-bus.js';
import { computeFieldDiffs } from '../work-items/hierarchy-rules.js';
import {
  extractTrackedFields,
  toBroadcastWorkItem,
  toWorkItemDTO,
  type AncestorContextDTO,
  type RequestMeta,
  type WorkItemDTO,
  type WorkItemsService,
} from '../work-items/work-items.service.js';

export interface BoardColumnDTO {
  id: string;
  projectId: string;
  name: string;
  wipLimit: number;
  sortOrder: number;
  mappedState: string;
}

export interface SwimlaneDTO {
  id: string;
  projectId: string;
  name: string;
  sortOrder: number;
  isDefault: boolean;
}

export interface BoardMemberDTO {
  userId: string;
  displayName: string;
  email: string;
}

export interface BoardSnapshotResponse {
  projectId: string;
  snapshotVersion: number;
  columns: BoardColumnDTO[];
  swimlanes: SwimlaneDTO[];
  items: WorkItemDTO[];
  ancestorContext: Record<string, AncestorContextDTO>;
  members: BoardMemberDTO[];
}

export interface WipWarningDTO {
  exceeded: boolean;
  columnId: string;
  currentCount: number;
  wipLimit: number;
}

export interface MoveCardInput {
  columnId: string;
  swimlaneId: string | null;
  rankCode: string;
  version: number;
}

export interface ConfigureBoardInput {
  columns?:
    | Array<{
        id?: string | undefined;
        name: string;
        wipLimit: number;
        sortOrder: number;
        mappedState: 'NEW' | 'ACTIVE' | 'RESOLVED' | 'CLOSED';
      }>
    | undefined;
  swimlanes?:
    | Array<{
        id?: string | undefined;
        name: string;
        sortOrder: number;
        isDefault: boolean;
      }>
    | undefined;
}

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string; cause?: { code?: string } }).code;
  const causeCode = (err as { cause?: { code?: string } }).cause?.code;
  return code === '23505' || causeCode === '23505';
}

export class BoardService {
  constructor(
    private readonly db: Database,
    private readonly workItemsService: WorkItemsService,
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

  async getBoardSnapshot(
    projectId: string,
    actor: AuthRequestContext,
    filters: { iterationId?: string | undefined } = {},
  ): Promise<BoardSnapshotResponse> {
    await this.assertProjectInActiveOrg(projectId, actor);

    const visibility = PolicyEvaluator.getEffectiveVisibilityForProject(actor.policy, projectId);
    if (visibility === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project board.');
    }

    const { columns, lanes } = await this.workItemsService.ensureDefaultBoardConfig(projectId);

    const rows = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), isNull(workItems.deletedAt)))
      .orderBy(sql`${workItems.rankCode} COLLATE "C" ASC`, asc(workItems.id));

    let snapshotVersion = 0;
    for (const r of rows) {
      if (r.version > snapshotVersion) snapshotVersion = r.version;
    }

    const byId = new Map(rows.map((r) => [r.id, r]));
    const ancestorContext: Record<string, AncestorContextDTO> = {};
    let visibleRows = rows;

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

    const memberRows = await this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
      })
      .from(projectMembers)
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .where(and(eq(projectMembers.projectId, projectId), isNull(users.deletedAt)))
      .orderBy(asc(users.displayName));

    return {
      projectId,
      snapshotVersion,
      columns,
      swimlanes: lanes,
      items: visibleRows.map(toWorkItemDTO),
      ancestorContext,
      members: memberRows,
    };
  }

  async configureBoard(
    projectId: string,
    input: ConfigureBoardInput,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ columns: BoardColumnDTO[]; swimlanes: SwimlaneDTO[] }> {
    await this.assertProjectInActiveOrg(projectId, actor, meta);

    if (!PolicyEvaluator.hasPermission(actor.policy, 'board.configure', projectId)) {
      throw forbidden('FORBIDDEN', 'Missing permission: board.configure');
    }

    await this.workItemsService.ensureDefaultBoardConfig(projectId);

    if (input.columns && input.columns.length > 0) {
      for (const col of input.columns) {
        if (col.id) {
          await this.db
            .update(boardColumns)
            .set({
              name: col.name.trim(),
              wipLimit: col.wipLimit,
              sortOrder: col.sortOrder,
              mappedState: col.mappedState,
            })
            .where(and(eq(boardColumns.id, col.id), eq(boardColumns.projectId, projectId)));
        } else {
          await this.db.insert(boardColumns).values({
            projectId,
            name: col.name.trim(),
            wipLimit: col.wipLimit,
            sortOrder: col.sortOrder,
            mappedState: col.mappedState,
          });
        }
      }
    }

    if (input.swimlanes && input.swimlanes.length > 0) {
      for (const lane of input.swimlanes) {
        if (lane.id) {
          await this.db
            .update(swimlanes)
            .set({
              name: lane.name.trim(),
              sortOrder: lane.sortOrder,
              isDefault: lane.isDefault,
            })
            .where(and(eq(swimlanes.id, lane.id), eq(swimlanes.projectId, projectId)));
        } else {
          await this.db.insert(swimlanes).values({
            projectId,
            name: lane.name.trim(),
            sortOrder: lane.sortOrder,
            isDefault: lane.isDefault,
          });
        }
      }
    }

    const updated = await this.workItemsService.ensureDefaultBoardConfig(projectId);

    await this.auditService.record({
      actorId: actor.userId,
      organizationId: actor.activeOrganizationId,
      eventCategory: 'PROJECT',
      action: 'BOARD_CONFIGURED',
      resourceType: 'project',
      resourceId: projectId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });

    await this.eventBus.publish({
      type: 'BOARD_CONFIG_UPDATED',
      projectId,
      updatedAt: new Date().toISOString(),
    });

    return { columns: updated.columns, swimlanes: updated.lanes };
  }

  /**
   * Rebalances all active cards inside a column using bucket rotation `(bucket + 1) % 3`
   * so the unique partial index `(column_id, rank_code)` never collides mid-transaction.
   */
  async rebalanceColumn(columnId: string, projectId: string): Promise<number> {
    const count = await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: workItems.id, rankCode: workItems.rankCode })
        .from(workItems)
        .where(and(eq(workItems.columnId, columnId), isNull(workItems.deletedAt)))
        .orderBy(sql`${workItems.rankCode} COLLATE "C" ASC`, asc(workItems.id))
        .for('update');

      if (rows.length === 0) return 0;

      const currentBucket = LexoRankEngine.parseRank(rows[0]!.rankCode).bucket;
      const nextBucket = ((currentBucket + 1) % 3) as 0 | 1 | 2;
      const newRanks = LexoRankEngine.generateRebalancedRanks(rows.length, nextBucket);

      for (let i = 0; i < rows.length; i++) {
        await tx
          .update(workItems)
          .set({ rankCode: newRanks[i]!, updatedAt: new Date() })
          .where(eq(workItems.id, rows[i]!.id));
      }

      return rows.length;
    });

    if (count > 0) {
      await this.eventBus.publish({
        type: 'BOARD_REBALANCED',
        projectId,
        columnId,
        rebalancedAt: new Date().toISOString(),
      });
    }

    return count;
  }

  /**
   * O(1) Card Move with Optimistic Locking (`version`), Auto-sync `state` & zero `remaining_work`
   * on `CLOSED` column (BR-WI-02), Bounded 3-Retry Rank Collision (US-20), and Soft WIP Warning (BR-WI-04).
   */
  async moveCard(
    workItemId: string,
    input: MoveCardInput,
    actor: AuthRequestContext,
    meta: RequestMeta,
  ): Promise<{ item: WorkItemDTO; wipWarning: WipWarningDTO }> {
    const [existing] = await this.db
      .select()
      .from(workItems)
      .where(and(eq(workItems.id, workItemId), isNull(workItems.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Work item not found.');
    }

    await this.assertProjectInActiveOrg(existing.projectId, actor, meta);

    // BR-WI-03 / SECURITY-08: Own vs Team move authorization
    const canMove = PolicyEvaluator.canPerform(
      actor.policy,
      'work_item.move_team',
      {
        projectId: existing.projectId,
        assigneeId: existing.assigneeId,
        ownPermission: 'work_item.move_own',
        teamPermission: 'work_item.move_team',
      },
      actor.userId,
    );
    if (!canMove) {
      await this.auditService.record({
        actorId: actor.userId,
        organizationId: actor.activeOrganizationId,
        eventCategory: 'SECURITY',
        action: 'WORK_ITEM_MOVE_DENIED',
        resourceType: 'work_item',
        resourceId: existing.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        severity: 'WARN',
      });
      throw forbidden('FORBIDDEN', 'You do not have permission to move this work item.');
    }

    // Verify target column & optional swimlane belong to the same project
    const [targetCol] = await this.db
      .select()
      .from(boardColumns)
      .where(and(eq(boardColumns.id, input.columnId), eq(boardColumns.projectId, existing.projectId)))
      .limit(1);
    if (!targetCol) {
      throw badRequest('VALIDATION_ERROR', 'Target column does not belong to this project.');
    }

    if (input.swimlaneId) {
      const [targetLane] = await this.db
        .select()
        .from(swimlanes)
        .where(and(eq(swimlanes.id, input.swimlaneId), eq(swimlanes.projectId, existing.projectId)))
        .limit(1);
      if (!targetLane) {
        throw badRequest('VALIDATION_ERROR', 'Target swimlane does not belong to this project.');
      }
    }

    // BR-WI-02: Auto-sync state & zero remaining_work when entering CLOSED column
    const nextState = targetCol.mappedState;
    const nextRemainingWork = nextState === 'CLOSED' ? '0.00' : existing.remainingWork;

    // Bounded 3-Retry loop on PostgreSQL 23505 rank collision (US-20)
    let candidateRank = input.rankCode;
    let updated: typeof workItems.$inferSelect | undefined;
    const MAX_RETRIES = 3;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const [row] = await this.db
          .update(workItems)
          .set({
            columnId: targetCol.id,
            swimlaneId: input.swimlaneId,
            rankCode: candidateRank,
            state: nextState,
            remainingWork: nextRemainingWork,
            version: sql`${workItems.version} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(workItems.id, existing.id),
              eq(workItems.version, input.version),
              isNull(workItems.deletedAt),
            ),
          )
          .returning();

        if (!row) {
          throw conflict(
            'VERSION_CONFLICT',
            'Card was updated by another user. Board state will resynchronize.',
          );
        }
        updated = row;
        break;
      } catch (err) {
        if (!isPgUniqueViolation(err)) {
          throw err;
        }
        if (attempt === MAX_RETRIES) {
          throw conflict(
            'RANK_COLLISION',
            'Concurrent rank collision persisted after retries. Please retry.',
          );
        }

        // Recalculate rank with 4-char entropy between current column neighbors
        candidateRank = await this.computeCollisionFallbackRank(
          targetCol.id,
          existing.projectId,
          existing.id,
          candidateRank,
        );
      }
    }

    if (!updated) {
      throw conflict('RANK_COLLISION', 'Unable to move card due to concurrent contention.');
    }

    // Soft WIP limit evaluation (BR-WI-04: warning only, never blocks move)
    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(workItems)
      .where(and(eq(workItems.columnId, targetCol.id), isNull(workItems.deletedAt)));
    const currentCount = Number(countRow?.count ?? 0);
    const wipWarning: WipWarningDTO = {
      exceeded: targetCol.wipLimit > 0 && currentCount > targetCol.wipLimit,
      columnId: targetCol.id,
      currentCount,
      wipLimit: targetCol.wipLimit,
    };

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
      action: 'WORK_ITEM_MOVED',
      resourceType: 'work_item',
      resourceId: updated.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: {
        columnId: updated.columnId,
        swimlaneId: updated.swimlaneId,
        rankCode: updated.rankCode,
        version: updated.version,
        wipExceeded: wipWarning.exceeded,
      },
    });

    await this.eventBus.publish({
      type: 'ITEM_UPSERTED',
      projectId: updated.projectId,
      item: toBroadcastWorkItem(updated),
    });

    return {
      item: toWorkItemDTO(updated),
      wipWarning,
    };
  }

  private async computeCollisionFallbackRank(
    columnId: string,
    projectId: string,
    movingItemId: string,
    collidedRank: string,
  ): Promise<string> {
    const colRows = await this.db
      .select({ id: workItems.id, rankCode: workItems.rankCode })
      .from(workItems)
      .where(and(eq(workItems.columnId, columnId), isNull(workItems.deletedAt)))
      .orderBy(sql`${workItems.rankCode} COLLATE "C" ASC`, asc(workItems.id));

    const others = colRows.filter((r) => r.id !== movingItemId);
    if (others.length === 0) {
      return LexoRankEngine.firstRank(0);
    }

    const idx = others.findIndex((r) => compareRanksAscii(r.rankCode, collidedRank) >= 0);
    const prev = idx === -1 ? others[others.length - 1]!.rankCode : idx > 0 ? others[idx - 1]!.rankCode : null;
    const next = idx === -1 ? null : others[idx]!.rankCode;

    try {
      return LexoRankEngine.rankBetween(prev, next, true);
    } catch (err) {
      if (err instanceof DuplicateRankError || err instanceof RankBoundsExhaustedError) {
        await this.rebalanceColumn(columnId, projectId);
        const refreshed = await this.db
          .select({ rankCode: workItems.rankCode })
          .from(workItems)
          .where(and(eq(workItems.columnId, columnId), isNull(workItems.deletedAt)))
          .orderBy(sql`${workItems.rankCode} COLLATE "C" DESC`)
          .limit(1);
        return refreshed[0]
          ? LexoRankEngine.rankAfter(refreshed[0].rankCode, true)
          : LexoRankEngine.firstRank(0);
      }
      throw err;
    }
  }
}
