import { LexoRankEngine, PolicyEvaluator, sanitizePlainText } from '@boardsync/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { SESSION_COOKIE_NAME } from '../src/modules/auth/auth.service.js';
import { InMemoryEventBus } from '../src/modules/realtime/event-bus.js';
import { RealtimeGateway, type MinimalWebSocket } from '../src/modules/realtime/realtime.gateway.js';
import { runLexoRankRebalancerJob } from '../src/worker/jobs.js';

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
const USER_C = '44444444-4444-4444-8444-444444444444';
const COL_TODO = '55555555-5555-4555-8555-555555555555';
const COL_DONE = '66666666-6666-4666-8666-666666666666';
const WORK_ITEM_ID = '77777777-7777-4777-8777-777777777777';

function createBaseMockDb(overrides: Record<string, unknown> = {}): Database {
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

describe('Unit 3 Work Items, LexoRank Board, Security & Permission-Filtered WS (Example Tests)', () => {
  it('enforces Must-Link rule: creating TASK without parentId returns 400 MUST_LINK_REQUIRED (US-08, BR-WI-01)', async () => {
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              { id: PROJECT_ID, defaultBugMode: 'TASK_LEVEL', deletedAt: null },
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
      sessionId: '00000000-0000-4000-8000-000000000010',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'dev@boardsync.local',
        displayName: 'Dev A',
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
            permissions: ['work_item.create_task', 'work_item.read'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${PROJECT_ID}/work-items`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: {
        type: 'TASK',
        title: 'Orphan Task Without Story',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('MUST_LINK_REQUIRED');
    await app.close();
  });

  it('sanitizes XSS payloads in work item comments before storage (SECURITY-05, BR-WI-06)', async () => {
    let persistedBody = '';
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: WORK_ITEM_ID,
                projectId: PROJECT_ID,
                parentId: null,
                iterationId: null,
                columnId: COL_TODO,
                swimlaneId: null,
                assigneeId: USER_A,
                type: 'TASK',
                bugLevel: null,
                title: 'Implement Auth',
                description: '',
                acceptanceCriteria: '',
                valueArea: 'BUSINESS',
                priority: 2,
                state: 'NEW',
                activity: 'Development',
                storyPoints: '0.00',
                originalEstimate: '4.00',
                completedWork: '0.00',
                remainingWork: '4.00',
                plannedStartDate: null,
                dueDate: null,
                rankCode: LexoRankEngine.firstRank(0),
                version: 1,
                createdBy: USER_A,
                createdAt: new Date(),
                updatedAt: new Date(),
                deletedAt: null,
              },
            ],
          }),
        }),
      }),
      insert: () => ({
        values: (val: Record<string, unknown>) => {
          if (typeof val.bodySanitized === 'string') {
            persistedBody = val.bodySanitized;
          }
          return {
            returning: async () => [
              {
                id: '88888888-8888-4888-8888-888888888888',
                workItemId: WORK_ITEM_ID,
                authorId: USER_A,
                bodySanitized: persistedBody,
                createdAt: new Date(),
              },
            ],
          };
        },
      }),
    });

    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: '00000000-0000-4000-8000-000000000011',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'dev@boardsync.local',
        displayName: 'Dev A',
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
            permissions: ['work_item.read', 'work_item.comment'],
          },
        ],
      },
    });

    const malicious = '<script>alert("xss")</script> <b>Review</b>';
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/work-items/${WORK_ITEM_ID}/comments`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: { body: malicious },
    });

    expect(res.statusCode).toBe(201);
    expect(persistedBody).toBe(sanitizePlainText(malicious));
    expect(persistedBody).not.toContain('<script>');
    expect(res.json().comment.bodySanitized).toContain('&lt;script&gt;');
    await app.close();
  });

  it('rejects move of teammate card with 403 FORBIDDEN when actor only has work_item.move_own (BR-WI-03, SECURITY-08)', async () => {
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: WORK_ITEM_ID,
                projectId: PROJECT_ID,
                assigneeId: USER_B, // belongs to teammate USER_B
                columnId: COL_TODO,
                swimlaneId: null,
                rankCode: LexoRankEngine.firstRank(0),
                version: 1,
                remainingWork: '4.00',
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
      sessionId: '00000000-0000-4000-8000-000000000012',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'deva@boardsync.local',
        displayName: 'Dev A',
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
            permissions: ['work_item.read', 'work_item.move_own'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/work-items/${WORK_ITEM_ID}/move`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: {
        columnId: COL_DONE,
        swimlaneId: null,
        rankCode: LexoRankEngine.firstRank(0),
        version: 1,
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });

  it('returns 409 VERSION_CONFLICT on stale card version during move (US-20)', async () => {
    let selectCalls = 0;
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCalls += 1;
              if (selectCalls === 1) {
                return [
                  {
                    id: WORK_ITEM_ID,
                    projectId: PROJECT_ID,
                    assigneeId: USER_A,
                    columnId: COL_TODO,
                    swimlaneId: null,
                    rankCode: LexoRankEngine.firstRank(0),
                    version: 3, // DB is already at version 3
                    remainingWork: '4.00',
                    deletedAt: null,
                  },
                ];
              }
              return [
                {
                  id: COL_DONE,
                  projectId: PROJECT_ID,
                  name: 'Done',
                  wipLimit: 0,
                  sortOrder: 4,
                  mappedState: 'CLOSED',
                },
              ];
            },
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [], // 0 rows updated -> optimistic locking mismatch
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
      sessionId: '00000000-0000-4000-8000-000000000013',
      userId: USER_A,
      mfaVerified: true,
      user: {
        id: USER_A,
        email: 'deva@boardsync.local',
        displayName: 'Dev A',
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
            permissions: ['work_item.read', 'work_item.move_own'],
          },
        ],
      },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/work-items/${WORK_ITEM_ID}/move`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: {
        columnId: COL_DONE,
        swimlaneId: null,
        rankCode: LexoRankEngine.firstRank(0),
        version: 1, // stale version!
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('VERSION_CONFLICT');
    await app.close();
  });

  it('enforces permission-filtered WebSocket broadcast so OWN_ONLY viewers never receive teammates events (US-21, BR-WI-05)', async () => {
    const bus = new InMemoryEventBus();
    const gateway = new RealtimeGateway(bus);

    const receivedA: string[] = [];
    const receivedB: string[] = [];
    const receivedC: string[] = [];

    const makeMockSocket = (sink: string[]): MinimalWebSocket => ({
      readyState: 1,
      send: (data: string) => sink.push(data),
      close: () => undefined,
    });

    const policyOwn = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'r-own',
        roleName: 'OwnOnly',
        scopeType: 'PROJECT',
        projectId: PROJECT_ID,
        visibilityScope: 'OWN_ONLY',
        permissions: ['work_item.read'],
      },
    ]);

    const policyTeam = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'r-team',
        roleName: 'TeamMember',
        scopeType: 'PROJECT',
        projectId: PROJECT_ID,
        visibilityScope: 'TEAM_ONLY',
        permissions: ['work_item.read'],
      },
    ]);

    gateway.addClient({
      socket: makeMockSocket(receivedA),
      userId: USER_A,
      projectId: PROJECT_ID,
      policy: policyOwn,
      isAlive: true,
    });
    gateway.addClient({
      socket: makeMockSocket(receivedB),
      userId: USER_B,
      projectId: PROJECT_ID,
      policy: policyOwn,
      isAlive: true,
    });
    gateway.addClient({
      socket: makeMockSocket(receivedC),
      userId: USER_C,
      projectId: PROJECT_ID,
      policy: policyTeam,
      isAlive: true,
    });

    // Event for card assigned to USER_A
    await bus.publish({
      type: 'ITEM_UPSERTED',
      projectId: PROJECT_ID,
      item: {
        id: WORK_ITEM_ID,
        projectId: PROJECT_ID,
        parentId: null,
        iterationId: null,
        columnId: COL_TODO,
        swimlaneId: null,
        assigneeId: USER_A,
        type: 'TASK',
        bugLevel: null,
        title: 'Secret Own Task',
        state: 'ACTIVE',
        priority: 1,
        activity: 'Development',
        storyPoints: 0,
        originalEstimate: 5,
        completedWork: 1,
        remainingWork: 4,
        plannedStartDate: null,
        dueDate: null,
        rankCode: LexoRankEngine.firstRank(0),
        version: 2,
        deletedAt: null,
      },
    });

    expect(receivedA).toHaveLength(1); // Owner sees own card
    expect(receivedB).toHaveLength(0); // OWN_ONLY teammate sees ZERO leaked events!
    expect(receivedC).toHaveLength(1); // TEAM_ONLY member sees team card

    // ITEM_DELETED for USER_A's card must also respect OWN_ONLY isolation
    await bus.publish({
      type: 'ITEM_DELETED',
      projectId: PROJECT_ID,
      itemId: WORK_ITEM_ID,
      assigneeId: USER_A,
      version: 3,
    });

    expect(receivedA).toHaveLength(2);
    expect(receivedB).toHaveLength(0);
    expect(receivedC).toHaveLength(2);

    gateway.close();
  });

  it('skips LexoRank rebalance worker run cleanly when PostgreSQL advisory lock is held (RESILIENCY-08)', async () => {
    const release = vi.fn();
    const mockPool = {
      connect: async () => ({
        query: async () => ({ rows: [{ acquired: false }] }),
        release,
      }),
    };
    const bus = new InMemoryEventBus();
    const res = await runLexoRankRebalancerJob(mockPool as never, createBaseMockDb(), bus);
    expect(res.skipped).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
