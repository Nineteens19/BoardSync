import { PolicyEvaluator } from '@boardsync/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { SESSION_COOKIE_NAME } from '../src/modules/auth/auth.service.js';
import {
  EXTERNAL_MASKED_PROJECT_ID,
  EXTERNAL_MASKED_PROJECT_NAME,
  buildBurndownSeries,
  classifyMemberWorkloadRisk,
  maskUnauthorizedOverlapTasks,
  sortTeamWorkloadByPriority,
} from '../src/modules/sprints-capacity/analytics-rules.js';
import { runDailyBurndownSnapshotJob } from '../src/worker/jobs.js';

const testEnv = loadEnv({
  NODE_ENV: 'test',
  APP_VERSION: '0.1.0',
  PORT: '3000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://boardsync_app:testpass@localhost:5432/boardsync',
  PG_SSL_MODE: 'disable',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
});

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const USER_A = '22222222-2222-4222-8222-222222222222';
const USER_B = '33333333-3333-4333-8333-333333333333';
const WORK_ITEM_ID = '77777777-7777-4777-8777-777777777777';

function createMockDb(overrides: Record<string, unknown> = {}): Database {
  return {
    insert: () => ({
      values: () => ({
        returning: async () => [],
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [],
          orderBy: async () => [],
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => [],
        }),
      }),
    }),
    ...overrides,
  } as unknown as Database;
}

describe('Unit 4 Sprints, Capacity, Cross-Project Privacy & Analytics (Example Tests)', () => {
  it('masks unauthorized project names when PM views another user overlap timeline, while keeping full visibility for self (US-25, BR-OV-01)', () => {
    const pmPolicy = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'r-pm',
        roleName: 'PM',
        scopeType: 'PROJECT',
        projectId: PROJECT_ID,
        visibilityScope: 'TEAM_ONLY',
        permissions: ['capacity.manage_team'],
      },
    ]);

    const tasks = [
      {
        id: 't1',
        projectId: PROJECT_ID,
        projectName: 'Public Payments',
        title: 'Build Checkout',
        remainingWork: 16,
        plannedStartDate: '2026-06-08',
        dueDate: '2026-06-11',
        sprintStartDate: null,
        sprintEndDate: null,
      },
      {
        id: 't2',
        projectId: '99999999-9999-4999-8999-999999999999',
        projectName: 'Classified Security Audit',
        title: 'Pentest Remediation',
        remainingWork: 20,
        plannedStartDate: '2026-06-08',
        dueDate: '2026-06-11',
        sprintStartDate: null,
        sprintEndDate: null,
      },
    ];

    // Self view sees real project name
    const selfMasked = maskUnauthorizedOverlapTasks(tasks, pmPolicy, USER_B, USER_B);
    expect(selfMasked[1]!.projectName).toBe('Classified Security Audit');

    // PM viewing USER_B gets masked external project
    const pmMasked = maskUnauthorizedOverlapTasks(tasks, pmPolicy, USER_A, USER_B);
    expect(pmMasked[0]!.projectName).toBe('Public Payments');
    expect(pmMasked[1]!.projectId).toBe(EXTERNAL_MASKED_PROJECT_ID);
    expect(pmMasked[1]!.projectName).toBe(EXTERNAL_MASKED_PROJECT_NAME);
    expect(pmMasked[1]!.remainingWork).toBe(20);
  });

  it('projects live real-time burndown point when sprint has no daily snapshots yet (US-15, Q2 = A)', () => {
    const series = buildBurndownSeries({
      sprintStartDate: '2026-06-01',
      sprintEndDate: '2026-06-05',
      teamOffDates: [],
      snapshots: [],
      livePoint: {
        snapshotDate: '2026-06-02',
        totalRemainingWork: 30,
        totalCompletedWork: 10,
        totalScopeWork: 40,
      },
    });

    expect(series).toHaveLength(5);
    expect(series[0]!.idealRemaining).toBe(40);
    expect(series[4]!.idealRemaining).toBe(0);
    const liveDay = series.find((p) => p.date === '2026-06-02')!;
    expect(liveDay.isLiveProjection).toBe(true);
    expect(liveDay.actualRemaining).toBe(30);
    expect(liveDay.completedWork).toBe(10);
  });

  it('rejects work item reassignment with 403 FORBIDDEN when actor lacks work_item.reassign (US-14, SECURITY-08)', async () => {
    const db = createMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: WORK_ITEM_ID,
                projectId: PROJECT_ID,
                assigneeId: USER_A,
                deletedAt: null,
              },
            ],
          }),
        }),
      }),
    });

    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: '00000000-0000-4000-8000-000000000020',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'member@boardsync.local',
        displayName: 'Member A',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: false,
        isActive: true,
        assignments: [
          {
            roleId: 'r-member',
            roleName: 'Member',
            scopeType: 'PROJECT',
            projectId: PROJECT_ID,
            visibilityScope: 'TEAM_ONLY',
            permissions: ['work_item.read', 'work_item.edit_own'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/work-items/${WORK_ITEM_ID}/reassign`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: { assigneeId: USER_B },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });

  it('rejects /api/v1/analytics/portfolio with 403 when actor lacks analytics.view_portfolio (US-15, SECURITY-08)', async () => {
    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createMockDb(),
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: '00000000-0000-4000-8000-000000000021',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'member@boardsync.local',
        displayName: 'Member A',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: false,
        isActive: true,
        assignments: [
          {
            roleId: 'r-member',
            roleName: 'Member',
            scopeType: 'PROJECT',
            projectId: PROJECT_ID,
            visibilityScope: 'TEAM_ONLY',
            permissions: ['work_item.read'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/portfolio',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });

  it('skips Daily Burndown Snapshot worker job cleanly when PG advisory lock 1003 is held (RESILIENCY-08)', async () => {
    const release = vi.fn();
    const mockPool = {
      connect: async () => ({
        query: async () => ({ rows: [{ acquired: false }] }),
        release,
      }),
    };
    const res = await runDailyBurndownSnapshotJob(mockPool as never, createMockDb());
    expect(res.skipped).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('classifies and priority-sorts team workload radar members (CRITICAL > WARNING > HEALTHY)', () => {
    const healthyClass = classifyMemberWorkloadRisk({
      overloadedDaysCount: 0,
      multiProjectOverlapDaysCount: 0,
      peakUtilizationPercent: 60,
      avgUtilizationPercent: 50,
      hasRestrictedExternalWork: false,
    });
    expect(healthyClass.riskLevel).toBe('HEALTHY');
    expect(healthyClass.alertReasons).toEqual([]);

    const warningClass = classifyMemberWorkloadRisk({
      overloadedDaysCount: 0,
      multiProjectOverlapDaysCount: 2,
      peakUtilizationPercent: 90,
      avgUtilizationPercent: 75,
      hasRestrictedExternalWork: true,
    });
    expect(warningClass.riskLevel).toBe('WARNING');
    expect(warningClass.alertReasons).toEqual([
      'MULTI_PROJECT_OVERLAP',
      'HIGH_DAILY_LOAD',
      'HAS_RESTRICTED_EXTERNAL_WORK',
    ]);

    const criticalClass = classifyMemberWorkloadRisk({
      overloadedDaysCount: 3,
      multiProjectOverlapDaysCount: 1,
      peakUtilizationPercent: 145,
      avgUtilizationPercent: 110,
      hasRestrictedExternalWork: false,
    });
    expect(criticalClass.riskLevel).toBe('CRITICAL');
    expect(criticalClass.alertReasons).toContain('OVERLOADED_DAYS');

    const sorted = sortTeamWorkloadByPriority([
      {
        displayName: 'Bob Healthy',
        riskLevel: 'HEALTHY',
        overloadedDaysCount: 0,
        multiProjectOverlapDaysCount: 0,
        peakUtilizationPercent: 50,
        avgUtilizationPercent: 40,
        totalRemainingHours: 16,
      },
      {
        displayName: 'Carol Warning',
        riskLevel: 'WARNING',
        overloadedDaysCount: 0,
        multiProjectOverlapDaysCount: 3,
        peakUtilizationPercent: 92,
        avgUtilizationPercent: 80,
        totalRemainingHours: 40,
      },
      {
        displayName: 'Alice Critical 1d',
        riskLevel: 'CRITICAL',
        overloadedDaysCount: 1,
        multiProjectOverlapDaysCount: 1,
        peakUtilizationPercent: 120,
        avgUtilizationPercent: 88,
        totalRemainingHours: 36,
      },
      {
        displayName: 'Dave Critical 4d',
        riskLevel: 'CRITICAL',
        overloadedDaysCount: 4,
        multiProjectOverlapDaysCount: 2,
        peakUtilizationPercent: 150,
        avgUtilizationPercent: 115,
        totalRemainingHours: 64,
      },
    ]);

    expect(sorted.map((m) => m.displayName)).toEqual([
      'Dave Critical 4d',
      'Alice Critical 1d',
      'Carol Warning',
      'Bob Healthy',
    ]);
  });

  it('rejects GET /api/v1/team-workload/radar with 403 FORBIDDEN when actor lacks team capacity/analytics permission', async () => {
    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createMockDb(),
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: '00000000-0000-4000-8000-000000000022',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'member@boardsync.local',
        displayName: 'Member A',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: false,
        isActive: true,
        assignments: [
          {
            roleId: 'r-member',
            roleName: 'Member',
            scopeType: 'PROJECT',
            projectId: PROJECT_ID,
            visibilityScope: 'OWN_ONLY',
            permissions: ['work_item.read', 'work_item.edit_own'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/team-workload/radar?days=14',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });
});
