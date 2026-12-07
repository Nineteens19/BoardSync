import { DEFAULT_ORGANIZATION_ID } from '@boardsync/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { SESSION_COOKIE_NAME } from '../src/modules/auth/auth.service.js';

const testEnv = loadEnv({
  NODE_ENV: 'test',
  APP_VERSION: '2.0.0-test',
  PORT: '3000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://boardsync_app:testpass@localhost:5432/boardsync',
  PG_SSL_MODE: 'disable',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
});

const ORG_A_ID = DEFAULT_ORGANIZATION_ID;
const ORG_B_ID = '00000000-0000-4000-8000-000000000200';
const PROJECT_B_ID = '11111111-1111-4111-8111-111111111222';
const TEAM_A_ID = '11111111-1111-4111-8111-111111111333';
const USER_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '00000000-0000-4000-8000-000000000099';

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
        innerJoin: () => ({
          where: () => ({
            limit: async () => [],
            orderBy: async () => [],
          }),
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
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(overrides),
    ...overrides,
  } as unknown as Database;
}

describe('Unit 5 Multi-Tenant Organization Platform — API Security & Isolation Tests', () => {
  it('rejects non-platform ORG_ADMIN accessing /api/v1/platform/organizations with 403 FORBIDDEN (US-26, PROP-MT-05)', async () => {
    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_ADMIN',
      user: {
        id: USER_ADMIN_ID,
        email: 'orgadmin@acme.local',
        displayName: 'Org Admin',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: true,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_ADMIN',
        organizations: [
          { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: 'ACTIVE', orgRole: 'ORG_ADMIN' },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/platform/organizations',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });

  it('allows Platform Super Admin to list organizations via /api/v1/platform/organizations (US-26)', async () => {
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: async () => [
              {
                id: ORG_A_ID,
                name: 'Default Organization',
                slug: 'default',
                status: 'ACTIVE',
                maxUsers: 50,
                maxProjects: 25,
                googleAutoJoinEnabled: false,
                googleAllowedDomains: [],
                createdAt: new Date('2026-01-01T00:00:00.000Z'),
              },
            ],
            then: (resolve: (v: unknown) => void) => resolve([]),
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
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: true,
      activeOrgRole: 'ORG_ADMIN',
      user: {
        id: USER_ADMIN_ID,
        email: 'super@boardsync.local',
        displayName: 'Platform Admin',
        locale: 'en',
        defaultDailyHours: 8,
        mfaEnabled: true,
        isActive: true,
        isPlatformAdmin: true,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_ADMIN',
        organizations: [
          {
            id: ORG_A_ID,
            name: 'Default Organization',
            slug: 'default',
            status: 'ACTIVE',
            orgRole: 'ORG_ADMIN',
          },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/platform/organizations',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().organizations).toHaveLength(1);
    expect(res.json().organizations[0].slug).toBe('default');
    await app.close();
  });

  it('fails closed with 403 ORGANIZATION_SUSPENDED on tenant routes when active org is SUSPENDED, while allowing /api/v1/auth/me (US-26, SECURITY-08)', async () => {
    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
    });

    const suspendedSession = {
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_B_ID,
      activeOrganizationStatus: 'SUSPENDED' as const,
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_MEMBER' as const,
      user: {
        id: USER_ADMIN_ID,
        email: 'member@orgb.local',
        displayName: 'Org B Member',
        locale: 'th' as const,
        defaultDailyHours: 8,
        mfaEnabled: false,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_B_ID,
        activeOrgRole: 'ORG_MEMBER' as const,
        organizations: [
          { id: ORG_B_ID, name: 'Org B', slug: 'org-b', status: 'SUSPENDED' as const, orgRole: 'ORG_MEMBER' as const },
        ],
        hasPassword: true,
        assignments: [],
      },
    };

    vi.spyOn(authService, 'resolveSession').mockResolvedValue(suspendedSession);

    const blockedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/projects',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });
    expect(blockedRes.statusCode).toBe(403);
    expect(blockedRes.json().error.code).toBe('ORGANIZATION_SUSPENDED');

    // /api/v1/auth/me remains accessible so the user can switch orgs or log out
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });
    expect(meRes.statusCode).toBe(200);
    await app.close();
  });

  it('denies cross-tenant project work-item access with 403 FORBIDDEN and logs CROSS_TENANT_ACCESS_DENIED (US-30, PROP-MT-01)', async () => {
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ id: PROJECT_B_ID, organizationId: ORG_B_ID }],
          }),
        }),
      }),
    });

    const { app, authService, auditService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    const auditSpy = vi.spyOn(auditService, 'record').mockResolvedValue(undefined);

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_ADMIN',
      user: {
        id: USER_ADMIN_ID,
        email: 'admin@orga.local',
        displayName: 'Org A Admin',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: true,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_ADMIN',
        organizations: [
          { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: 'ACTIVE', orgRole: 'ORG_ADMIN' },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_B_ID}/work-items`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CROSS_TENANT_ACCESS_DENIED',
        organizationId: ORG_A_ID,
        resourceId: PROJECT_B_ID,
      }),
    );
    await app.close();
  });

  it('rejects switching organization to a tenant where the user has no active membership (US-28)', async () => {
    let selectCount = 0;
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCount += 1;
              if (selectCount === 1) {
                return [{ id: ORG_B_ID, name: 'Org B', slug: 'org-b', status: 'ACTIVE' }];
              }
              return []; // Not a member of Org B
            },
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
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_MEMBER',
      user: {
        id: USER_ADMIN_ID,
        email: 'member@orga.local',
        displayName: 'Org A Member',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: false,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_MEMBER',
        organizations: [
          { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: 'ACTIVE', orgRole: 'ORG_MEMBER' },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/organizations/switch',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: { organizationId: ORG_B_ID },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    await app.close();
  });

  it('returns 409 QUOTA_EXCEEDED when creating a project at maxProjects quota (US-29, PROP-MT-02)', async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: () => ({
              limit: async () => [{ id: ORG_A_ID, maxProjects: 2 }],
            }),
            then: (resolve: (v: unknown) => void) => resolve([{ count: 2 }]),
          }),
        }),
      }),
    };

    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) {
                return [{ id: TEAM_A_ID, organizationId: ORG_A_ID, name: 'Team A', deletedAt: null }];
              }
              if (selectCall === 2) {
                return []; // No duplicate project key
              }
              return [{ id: 'role-pm-id' }]; // PM role
            },
          }),
        }),
      }),
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(mockTx),
    });

    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_ADMIN',
      user: {
        id: USER_ADMIN_ID,
        email: 'admin@orga.local',
        displayName: 'Org A Admin',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: true,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_ADMIN',
        organizations: [
          { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: 'ACTIVE', orgRole: 'ORG_ADMIN' },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: {
        teamId: TEAM_A_ID,
        projectKey: 'QUOTA',
        name: 'Quota Exceeded Project',
        description: 'Should fail with 409',
        defaultBugMode: 'TASK_LEVEL',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('QUOTA_EXCEEDED');
    await app.close();
  });

  it('protects the last remaining active ORG_ADMIN with 400 LAST_ORG_ADMIN_PROTECTED (US-29, PROP-MT-03)', async () => {
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [
              {
                userId: USER_ADMIN_ID,
                orgRole: 'ORG_ADMIN',
                status: 'ACTIVE',
              },
            ],
          }),
        }),
      }),
    };
    const db = createBaseMockDb({
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(mockTx),
    });

    const { app, authService } = await buildApp({
      env: testEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: SESSION_ID,
      userId: USER_ADMIN_ID,
      mfaVerified: true,
      activeOrganizationId: ORG_A_ID,
      activeOrganizationStatus: 'ACTIVE',
      isPlatformAdmin: false,
      activeOrgRole: 'ORG_ADMIN',
      user: {
        id: USER_ADMIN_ID,
        email: 'admin@orga.local',
        displayName: 'Org A Admin',
        locale: 'th',
        defaultDailyHours: 8,
        mfaEnabled: true,
        isActive: true,
        isPlatformAdmin: false,
        activeOrganizationId: ORG_A_ID,
        activeOrgRole: 'ORG_ADMIN',
        organizations: [
          { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: 'ACTIVE', orgRole: 'ORG_ADMIN' },
        ],
        hasPassword: true,
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/organizations/current/members/${USER_ADMIN_ID}`,
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('LAST_ORG_ADMIN_PROTECTED');
    await app.close();
  });
});
