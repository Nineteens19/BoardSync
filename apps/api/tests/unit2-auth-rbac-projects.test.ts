import { DEFAULT_ORGANIZATION_ID, DEFAULT_ROLES } from '@boardsync/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { SESSION_COOKIE_NAME } from '../src/modules/auth/auth.service.js';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  hashPassword,
  verifyPassword,
} from '../src/modules/auth/crypto.js';
import { validatePasswordStrength } from '../src/modules/auth/password-policy.js';
import { evaluateInvitationTransition } from '../src/modules/projects/invitation-rules.js';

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

function createMockDb(): Database {
  return {
    insert: () => ({
      values: async () => undefined,
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [
            {
              id: '11111111-1111-4111-8111-111111111111',
              organizationId: DEFAULT_ORGANIZATION_ID,
              projectKey: 'PRJ',
              name: 'Mock Project',
              teamId: '00000000-0000-4000-8000-000000000050',
            },
          ],
        }),
      }),
    }),
  } as unknown as Database;
}

describe('Unit 2 Auth, MFA, RBAC & Project Invitation Security (Example-Based Tests)', () => {
  it('hashes and verifies passwords with Argon2id and rejects breached passwords (SECURITY-12)', async () => {
    expect(validatePasswordStrength('Password123').valid).toBe(false);
    expect(validatePasswordStrength('short').valid).toBe(false);
    expect(validatePasswordStrength('BoardSync!StrongPass#2026').valid).toBe(true);

    const hash = await hashPassword('BoardSync!StrongPass#2026');
    expect(hash).toContain('$argon2id$');
    expect(await verifyPassword(hash, 'BoardSync!StrongPass#2026')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword!2026')).toBe(false);
  });

  it('detects tampered AES-256-GCM MFA ciphertext and generates unique recovery codes', () => {
    const key = testEnv.MFA_ENCRYPTION_KEY;
    const enc = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(decryptSecret(enc, key)).toBe('JBSWY3DPEHPK3PXP');

    // Flip last hex character to tamper with ciphertext/tag
    const tampered = enc.slice(0, -1) + (enc.endsWith('0') ? '1' : '0');
    expect(() => decryptSecret(tampered, key)).toThrow();

    const recovery = generateRecoveryCodes(8);
    expect(recovery.plain).toHaveLength(8);
    expect(new Set(recovery.hashes).size).toBe(8);
  });

  it('enforces deny-by-default 401 on protected routes and blocks unverified MFA sessions (SECURITY-08, SECURITY-12)', async () => {
    const mockPool = { query: async () => ({ rows: [] }) };
    const { app, authService } = await buildApp({
      env: testEnv,
      pool: mockPool as never,
      db: createMockDb(),
    });

    // No cookie -> 401
    const unauthRes = await app.inject({ method: 'GET', url: '/api/v1/projects' });
    expect(unauthRes.statusCode).toBe(401);
    expect(unauthRes.json().error.code).toBe('UNAUTHORIZED');

    // Session with mfaVerified = false -> blocked on /api/v1/projects with 401 MFA_REQUIRED
    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: '00000000-0000-4000-8000-000000000010',
      userId: '00000000-0000-4000-8000-000000000001',
      mfaVerified: false,
      user: {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'admin@example.com',
        displayName: 'Admin',
        locale: 'th',
        defaultDailyHours: 8,
        isActive: true,
        mfaEnabled: false,
        isGlobalAdmin: true,
        assignments: [],
      },
    });

    const preMfaRes = await app.inject({
      method: 'GET',
      url: '/api/v1/projects',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-pre-mfa-token' },
    });
    expect(preMfaRes.statusCode).toBe(401);
    expect(preMfaRes.json().error.code).toBe('MFA_REQUIRED');

    await app.close();
  });

  it('enforces 403 FORBIDDEN for non-admin on role management and prevents IDOR & Privilege Escalation (SECURITY-06, SECURITY-08)', async () => {
    const mockPool = { query: async () => ({ rows: [] }) };
    const { app, authService, rbacService } = await buildApp({
      env: testEnv,
      pool: mockPool as never,
      db: createMockDb(),
    });

    const pmRole = DEFAULT_ROLES.find((r) => r.name === 'Project Manager / Team Lead')!;
    const projectA = '11111111-1111-4111-8111-111111111111';
    const projectB = '22222222-2222-4222-8222-222222222222';
    const adminRoleId = '00000000-0000-4000-8000-000000000001';

    vi.spyOn(authService, 'resolveSession').mockResolvedValue({
      sessionId: '00000000-0000-4000-8000-000000000020',
      userId: '00000000-0000-4000-8000-000000000002',
      mfaVerified: true,
      user: {
        id: '00000000-0000-4000-8000-000000000002',
        email: 'pm@example.com',
        displayName: 'PM Nat',
        locale: 'th',
        defaultDailyHours: 8,
        isActive: true,
        mfaEnabled: true,
        isGlobalAdmin: false,
        assignments: [
          {
            roleId: '00000000-0000-4000-8000-000000000003',
            roleName: pmRole.name,
            scopeType: 'PROJECT',
            projectId: projectA,
            visibilityScope: 'TEAM_ONLY',
            permissions: pmRole.permissions,
          },
        ],
      },
    });

    // 1. PM cannot create global Custom Roles -> 403
    const createRoleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/roles',
      cookies: { [SESSION_COOKIE_NAME]: 'pm-token' },
      payload: {
        name: 'HackerRole',
        scopeType: 'PROJECT',
        visibilityScope: 'ALL_TEAMS',
        permissions: ['admin.manage_roles'],
      },
    });
    expect(createRoleRes.statusCode).toBe(403);
    expect(createRoleRes.json().error.code).toBe('FORBIDDEN');

    // 2. PM of Project A cannot inspect members of Project B (IDOR) -> 403
    const idorRes = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectB}/members`,
      cookies: { [SESSION_COOKIE_NAME]: 'pm-token' },
    });
    expect(idorRes.statusCode).toBe(403);
    expect(idorRes.json().error.code).toBe('FORBIDDEN');

    // 3. PM of Project A cannot invite someone with Admin role (Privilege Escalation) -> 403
    vi.spyOn(rbacService, 'getRoleWithPermissions').mockResolvedValueOnce({
      id: adminRoleId,
      name: 'Admin',
      description: 'Admin',
      scopeType: 'GLOBAL',
      visibilityScope: 'ALL_TEAMS',
      isSystem: true,
      permissions: ['admin.manage_roles', 'admin.manage_users'],
      assignedMemberCount: 1,
    });

    const escalateRes = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectA}/invitations`,
      cookies: { [SESSION_COOKIE_NAME]: 'pm-token' },
      payload: {
        inviteeUserId: '33333333-3333-4333-8333-333333333333',
        roleId: adminRoleId,
        expiresInDays: 7,
      },
    });
    expect(escalateRes.statusCode).toBe(403);
    expect(escalateRes.json().error.code).toBe('PRIVILEGE_ESCALATION_DENIED');

    await app.close();
  });

  it('enforces Project Invitation state transitions cleanly (US-23)', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const future = new Date('2026-06-20T12:00:00Z');

    // Only invitee can accept
    expect(
      evaluateInvitationTransition(
        { status: 'PENDING', expiresAt: future, inviteeUserId: 'u-invitee' },
        'ACCEPT',
        'u-other',
        now,
      ).allowed,
    ).toBe(false);

    expect(
      evaluateInvitationTransition(
        { status: 'PENDING', expiresAt: future, inviteeUserId: 'u-invitee' },
        'ACCEPT',
        'u-invitee',
        now,
      ),
    ).toEqual({ allowed: true, nextStatus: 'ACCEPTED' });

    // Revoked cannot be accepted
    expect(
      evaluateInvitationTransition(
        { status: 'REVOKED', expiresAt: future, inviteeUserId: 'u-invitee' },
        'ACCEPT',
        'u-invitee',
        now,
      ).allowed,
    ).toBe(false);
  });
});
