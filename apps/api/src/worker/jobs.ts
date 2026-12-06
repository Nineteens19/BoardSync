import {
  CapacityOverlapEngine,
  LexoRankEngine,
  REBALANCE_MINOR_THRESHOLD,
  type WorkItemHierarchyNode,
} from '@boardsync/shared';
import { and, asc, eq, isNull, lt, lte, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import type { Database } from '../db/pool.js';
import {
  projectInvitations,
  sprintDailySnapshots,
  sprintIterations,
  userSessions,
  workItems,
} from '../db/schema.js';
import type { RealtimeEventBus } from '../modules/realtime/event-bus.js';

export const WORKER_ADVISORY_LOCKS = {
  LEXORANK_REBALANCER: 1001,
  SESSION_INVITE_CLEANUP: 1002,
  DAILY_BURNDOWN_SNAPSHOT: 1003,
} as const;

export async function withAdvisoryLock<T>(
  pool: Pick<Pool, 'connect'>,
  lockKey: number,
  fn: () => Promise<T>,
): Promise<{ skipped: true } | { skipped: false; result: T }> {
  const client = await pool.connect();
  let acquired = false;
  try {
    const res = await client.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS acquired',
      [lockKey],
    );
    acquired = Boolean(res.rows[0]?.acquired);
    if (!acquired) {
      return { skipped: true };
    }
    const result = await fn();
    return { skipped: false, result };
  } finally {
    if (acquired) {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [lockKey]);
      } catch {
        // Ignore unlock errors on disconnected client
      }
    }
    client.release();
  }
}

export interface RebalanceJobResult {
  columnsChecked: number;
  columnsRebalanced: number;
  cardsRebalanced: number;
}

/**
 * Finds columns where any active work item has LexoRank minor length > 24 (`US-18`),
 * locks the column rows `FOR UPDATE`, rotates bucket `(bucket + 1) % 3`, updates ranks
 * in a single transaction, and publishes `BOARD_REBALANCED`.
 */
export async function runLexoRankRebalancerJob(
  pool: Pick<Pool, 'connect'>,
  db: Database,
  eventBus: RealtimeEventBus,
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>,
): Promise<{ skipped: boolean; result?: RebalanceJobResult }> {
  const locked = await withAdvisoryLock(pool, WORKER_ADVISORY_LOCKS.LEXORANK_REBALANCER, async () => {
    const candidates = await db
      .selectDistinct({
        columnId: workItems.columnId,
        projectId: workItems.projectId,
      })
      .from(workItems)
      .where(
        and(
          isNull(workItems.deletedAt),
          sql`${workItems.columnId} IS NOT NULL`,
          sql`length(split_part(${workItems.rankCode}, ':', 2)) > ${REBALANCE_MINOR_THRESHOLD}`,
        ),
      );

    let columnsRebalanced = 0;
    let cardsRebalanced = 0;

    for (const candidate of candidates) {
      if (!candidate.columnId) continue;

      const updatedCount = await db.transaction(async (tx) => {
        const rows = await tx
          .select({ id: workItems.id, rankCode: workItems.rankCode })
          .from(workItems)
          .where(and(eq(workItems.columnId, candidate.columnId!), isNull(workItems.deletedAt)))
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

      if (updatedCount > 0) {
        columnsRebalanced += 1;
        cardsRebalanced += updatedCount;
        await eventBus.publish({
          type: 'BOARD_REBALANCED',
          projectId: candidate.projectId,
          columnId: candidate.columnId,
          rebalancedAt: new Date().toISOString(),
        });
      }
    }

    const summary: RebalanceJobResult = {
      columnsChecked: candidates.length,
      columnsRebalanced,
      cardsRebalanced,
    };
    if (columnsRebalanced > 0) {
      logger?.info(summary, 'LexoRank column rebalance completed');
    }
    return summary;
  });

  if (locked.skipped) {
    return { skipped: true };
  }
  return { skipped: false, result: locked.result };
}

export interface CleanupJobResult {
  expiredInvitations: number;
  prunedSessions: number;
}

/**
 * Expires stale PENDING project invitations and prunes sessions expired for > 7 days.
 */
export async function runSessionInviteCleanupJob(
  pool: Pick<Pool, 'connect'>,
  db: Database,
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>,
): Promise<{ skipped: boolean; result?: CleanupJobResult }> {
  const locked = await withAdvisoryLock(
    pool,
    WORKER_ADVISORY_LOCKS.SESSION_INVITE_CLEANUP,
    async () => {
      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const expiredInvites = await db
        .update(projectInvitations)
        .set({ status: 'EXPIRED', respondedAt: now })
        .where(
          and(
            eq(projectInvitations.status, 'PENDING'),
            lte(projectInvitations.expiresAt, now),
          ),
        )
        .returning({ id: projectInvitations.id });

      const prunedSessions = await db
        .delete(userSessions)
        .where(lt(userSessions.expiresAt, sevenDaysAgo))
        .returning({ id: userSessions.id });

      const summary: CleanupJobResult = {
        expiredInvitations: expiredInvites.length,
        prunedSessions: prunedSessions.length,
      };
      if (summary.expiredInvitations > 0 || summary.prunedSessions > 0) {
        logger?.info(summary, 'Session and invitation cleanup completed');
      }
      return summary;
    },
  );

  if (locked.skipped) {
    return { skipped: true };
  }
  return { skipped: false, result: locked.result };
}

export interface BurndownSnapshotJobResult {
  activeSprintsProcessed: number;
  snapshotDate: string;
}

/**
 * Daily Burndown Snapshot Worker Job guarded by PG Advisory Lock `1003` (US-15, RESILIENCY-08).
 * Idempotently upserts today's leaf-level remaining, completed, and scope hours for all ACTIVE sprints.
 */
export async function runDailyBurndownSnapshotJob(
  pool: Pick<Pool, 'connect'>,
  db: Database,
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>,
  snapshotDate = new Date().toISOString().slice(0, 10),
): Promise<{ skipped: boolean; result?: BurndownSnapshotJobResult }> {
  const locked = await withAdvisoryLock(
    pool,
    WORKER_ADVISORY_LOCKS.DAILY_BURNDOWN_SNAPSHOT,
    async () => {
      const activeSprints = await db
        .select({ id: sprintIterations.id, projectId: sprintIterations.projectId })
        .from(sprintIterations)
        .where(eq(sprintIterations.status, 'ACTIVE'));

      let processed = 0;

      for (const sprint of activeSprints) {
        const items = await db
          .select()
          .from(workItems)
          .where(
            and(
              eq(workItems.projectId, sprint.projectId),
              eq(workItems.iterationId, sprint.id),
              isNull(workItems.deletedAt),
            ),
          );

        const nodes: WorkItemHierarchyNode[] = items.map((row) => ({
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
        }));

        const leaves = CapacityOverlapEngine.filterLeafWorkloadTasks(nodes);
        const totalRemaining = leaves.reduce((sum, l) => sum + l.remainingWork, 0);
        const totalCompleted = items
          .filter((i) => i.type === 'TASK' || (i.type === 'BUG' && i.bugLevel === 'TASK_LEVEL'))
          .reduce((sum, i) => sum + Number(i.completedWork), 0);
        const totalScope = totalRemaining + totalCompleted;

        const [existingSnap] = await db
          .select({ id: sprintDailySnapshots.id })
          .from(sprintDailySnapshots)
          .where(
            and(
              eq(sprintDailySnapshots.iterationId, sprint.id),
              eq(sprintDailySnapshots.snapshotDate, snapshotDate),
            ),
          )
          .limit(1);

        if (existingSnap) {
          await db
            .update(sprintDailySnapshots)
            .set({
              totalRemainingWork: totalRemaining.toFixed(2),
              totalCompletedWork: totalCompleted.toFixed(2),
              totalScopeWork: totalScope.toFixed(2),
            })
            .where(eq(sprintDailySnapshots.id, existingSnap.id));
        } else {
          await db.insert(sprintDailySnapshots).values({
            iterationId: sprint.id,
            snapshotDate,
            totalRemainingWork: totalRemaining.toFixed(2),
            totalCompletedWork: totalCompleted.toFixed(2),
            totalScopeWork: totalScope.toFixed(2),
          });
        }
        processed += 1;
      }

      const summary: BurndownSnapshotJobResult = {
        activeSprintsProcessed: processed,
        snapshotDate,
      };
      if (processed > 0) {
        logger?.info(summary, 'Daily burndown snapshots recorded');
      }
      return summary;
    },
  );

  if (locked.skipped) {
    return { skipped: true };
  }
  return { skipped: false, result: locked.result };
}
