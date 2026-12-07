import crypto from 'node:crypto';
import { DEFAULT_ORGANIZATION_ID } from '@boardsync/shared';
import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { SESSION_COOKIE_NAME } from '../src/modules/auth/auth.service.js';
import {
  OAUTH_STATE_COOKIE_NAME,
  computePkceS256Challenge,
  decryptOAuthState,
  encryptOAuthState,
  verifyPkceS256,
  type GoogleJwk,
} from '../src/modules/auth/google-oauth.service.js';

const NUM_RUNS = Number(process.env.FC_NUM_RUNS ?? 100);
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '00000000-0000-4000-8000-000000000088';

const baseEnvInput = {
  NODE_ENV: 'test',
  APP_VERSION: '2.0.0-test',
  PORT: '3000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://boardsync_app:testpass@localhost:5432/boardsync',
  PG_SSL_MODE: 'disable',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  APP_PUBLIC_BASE_URL: 'http://localhost:8080',
  LOG_LEVEL: 'silent',
};

const configuredGoogleEnv = loadEnv({
  ...baseEnvInput,
  GOOGLE_OAUTH_CLIENT_ID: 'test-google-client.apps.googleusercontent.com',
  GOOGLE_OAUTH_CLIENT_SECRET: 'GOCSPX-test-secret-only',
  GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:8080/api/v1/auth/google/callback',
});

const unconfiguredGoogleEnv = loadEnv(baseEnvInput);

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
    delete: () => ({
      where: async () => [],
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(overrides),
    ...overrides,
  } as unknown as Database;
}

function createSignedTestIdToken(
  payload: Record<string, unknown>,
  kid = 'test-key-1',
): { idToken: string; jwk: GoogleJwk } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const exportedJwk = publicKey.export({ format: 'jwk' }) as { kty: string; n: string; e: string };
  const jwk: GoogleJwk = {
    kty: exportedJwk.kty,
    kid,
    alg: 'RS256',
    use: 'sig',
    n: exportedJwk.n,
    e: exportedJwk.e,
  };

  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString(
    'base64url',
  );
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'ascii'), privateKey);
  return {
    idToken: `${signingInput}.${sig.toString('base64url')}`,
    jwk,
  };
}

describe('Unit 6 Google OAuth 2.0 / OIDC & Account Security Tests', () => {
  it('PROP-GA-02: PKCE S256 challenge is deterministic, 43-char base64url, and rejects tampered verifiers', () => {
    const verifierArb = fc.stringMatching(/^[A-Za-z0-9._~-]{43,128}$/);

    fc.assert(
      fc.property(verifierArb, (verifier) => {
        const c1 = computePkceS256Challenge(verifier);
        const c2 = computePkceS256Challenge(verifier);
        expect(c1).toBe(c2);
        expect(c1).toHaveLength(43);
        expect(c1).not.toMatch(/[+/=]/);
        expect(verifyPkceS256(verifier, c1)).toBe(true);

        const flipped = (verifier[0] === 'a' ? 'b' : 'a') + verifier.slice(1);
        expect(verifyPkceS256(flipped, c1)).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('returns googleEnabled=false when unconfigured and googleEnabled=true when configured (US-32)', async () => {
    const { app: appOff } = await buildApp({
      env: unconfiguredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
    });
    const resOff = await appOff.inject({ method: 'GET', url: '/api/v1/auth/providers' });
    expect(resOff.statusCode).toBe(200);
    expect(resOff.json()).toEqual({ googleEnabled: false });

    const startOff = await appOff.inject({ method: 'GET', url: '/api/v1/auth/google/start' });
    expect(startOff.statusCode).toBe(302);
    expect(startOff.headers.location).toContain('/login?oauthError=provider_not_configured');
    await appOff.close();

    const { app: appOn } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
    });
    const resOn = await appOn.inject({ method: 'GET', url: '/api/v1/auth/providers' });
    expect(resOn.statusCode).toBe(200);
    expect(resOn.json()).toEqual({ googleEnabled: true });
    await appOn.close();
  });

  it('detects tampered AES-256-GCM state cookie and blocks state replay (SECURITY-11, US-33)', async () => {
    const encrypted = encryptOAuthState(
      {
        state: 'state-abc-123',
        nonce: 'nonce-xyz-999',
        codeVerifier: 'verifier-12345678901234567890123456789012345678901',
        mode: 'login',
        linkUserId: null,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      configuredGoogleEnv.MFA_ENCRYPTION_KEY,
    );

    expect(decryptOAuthState(encrypted, configuredGoogleEnv.MFA_ENCRYPTION_KEY)?.state).toBe(
      'state-abc-123',
    );
    expect(
      decryptOAuthState(`${encrypted}tampered`, configuredGoogleEnv.MFA_ENCRYPTION_KEY),
    ).toBeNull();

    // Replay check via callback endpoint
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });

    const { app } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
      fetchImpl: mockFetch,
    });

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/google/callback?code=fake-code&state=state-abc-123',
      cookies: { [OAUTH_STATE_COOKIE_NAME]: encrypted },
    });
    // First attempt consumes state then fails upstream token exchange -> provider_unavailable
    expect(first.headers.location).toContain('oauthError=provider_unavailable');

    const replay = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/google/callback?code=fake-code&state=state-abc-123',
      cookies: { [OAUTH_STATE_COOKIE_NAME]: encrypted },
    });
    // Second attempt with same state MUST be rejected immediately as invalid_state
    expect(replay.headers.location).toContain('oauthError=invalid_state');
    await app.close();
  });

  it('auto-links verified existing user via RS256 JWKS and redirects MFA-enabled user to /mfa (US-33, US-35)', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const nonce = 'nonce-mfa-check-001';
    const state = 'state-mfa-check-001';
    const { idToken, jwk } = createSignedTestIdToken({
      iss: 'https://accounts.google.com',
      aud: configuredGoogleEnv.GOOGLE_OAUTH_CLIENT_ID,
      sub: 'google-sub-mfa-user',
      email: 'admin@boardsync.local',
      email_verified: true,
      nonce,
      exp: nowSec + 600,
      name: 'Admin MFA',
    });

    const encryptedState = encryptOAuthState(
      {
        state,
        nonce,
        codeVerifier: 'v'.repeat(43),
        mode: 'login',
        linkUserId: null,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 300_000,
      },
      configuredGoogleEnv.MFA_ENCRYPTION_KEY,
    );

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
      }
      if (url.includes('googleapis.com/oauth2/v3/certs')) {
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    let selectIdx = 0;
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectIdx += 1;
              if (selectIdx === 1) return []; // Not yet linked by sub
              return [
                {
                  id: USER_ID,
                  email: 'admin@boardsync.local',
                  passwordHash: '$argon2id$existing',
                  displayName: 'Admin MFA',
                  locale: 'th',
                  defaultDailyHours: '8.00',
                  isActive: true,
                  isPlatformAdmin: true,
                  mfaEnabled: true,
                  failedLoginAttempts: 0,
                  lockedUntil: null,
                },
              ];
            },
          }),
        }),
      }),
    });

    const { app, authService } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
      fetchImpl: mockFetch,
    });

    vi.spyOn(authService, 'issueSessionForUser').mockResolvedValueOnce({
      status: 'MFA_VERIFICATION_REQUIRED',
      sessionToken: 'pre-mfa-session-token',
      expiresAt: new Date(Date.now() + 3_600_000),
      activeOrganizationStatus: 'ACTIVE',
      user: {
        id: USER_ID,
        email: 'admin@boardsync.local',
        displayName: 'Admin MFA',
        locale: 'th',
        defaultDailyHours: 8,
        isActive: true,
        mfaEnabled: true,
        isGlobalAdmin: true,
        isPlatformAdmin: true,
        activeOrganizationId: DEFAULT_ORGANIZATION_ID,
        activeOrgRole: 'ORG_ADMIN',
        hasPassword: true,
        googleLinked: true,
        googleEmail: 'admin@boardsync.local',
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/google/callback?code=auth-code-123&state=${state}`,
      cookies: { [OAUTH_STATE_COOKIE_NAME]: encryptedState },
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('http://localhost:8080/mfa');
    const setCookies = res.headers['set-cookie'];
    const cookieHeader = Array.isArray(setCookies) ? setCookies.join('; ') : String(setCookies ?? '');
    expect(cookieHeader).toContain(`${SESSION_COOKIE_NAME}=pre-mfa-session-token`);
    await app.close();
  });

  it('fails closed with not_invited for unknown Gmail users without invites or domain auto-join (US-34)', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const nonce = 'nonce-stranger-001';
    const state = 'state-stranger-001';
    const { idToken, jwk } = createSignedTestIdToken({
      iss: 'https://accounts.google.com',
      aud: configuredGoogleEnv.GOOGLE_OAUTH_CLIENT_ID,
      sub: 'google-sub-stranger',
      email: 'stranger@gmail.com',
      email_verified: true,
      nonce,
      exp: nowSec + 600,
      name: 'Stranger',
    });

    const encryptedState = encryptOAuthState(
      {
        state,
        nonce,
        codeVerifier: 'v'.repeat(43),
        mode: 'login',
        linkUserId: null,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 300_000,
      },
      configuredGoogleEnv.MFA_ENCRYPTION_KEY,
    );

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
      }
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    };

    const { app, auditService } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
      fetchImpl: mockFetch,
    });
    const auditSpy = vi.spyOn(auditService, 'record').mockResolvedValue(undefined);

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/google/callback?code=auth-code-stranger&state=${state}`,
      cookies: { [OAUTH_STATE_COOKIE_NAME]: encryptedState },
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('http://localhost:8080/login?oauthError=not_invited');
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_GOOGLE_LOGIN_DENIED',
      }),
    );
    await app.close();
  });

  it('retries once on transient Google 503 and degrades gracefully to provider_unavailable (US-37, RESILIENCY-10)', async () => {
    let tokenCalls = 0;
    const mockFetch: typeof fetch = async () => {
      tokenCalls += 1;
      return new Response('Service Unavailable', { status: 503 });
    };

    const state = 'state-retry-503';
    const encryptedState = encryptOAuthState(
      {
        state,
        nonce: 'nonce-retry-503',
        codeVerifier: 'v'.repeat(43),
        mode: 'login',
        linkUserId: null,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 300_000,
      },
      configuredGoogleEnv.MFA_ENCRYPTION_KEY,
    );

    const { app } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db: createBaseMockDb(),
      fetchImpl: mockFetch,
    });

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/google/callback?code=code-503&state=${state}`,
      cookies: { [OAUTH_STATE_COOKIE_NAME]: encryptedState },
    });

    expect(tokenCalls).toBe(2); // Initial attempt + 1 bounded retry
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('oauthError=provider_unavailable');
    await app.close();
  });

  it('blocks DELETE /api/v1/auth/google/link with 400 CANNOT_UNLINK_LAST_AUTH_METHOD when hasPassword is false (US-36)', async () => {
    let selectCount = 0;
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCount += 1;
              if (selectCount === 1) {
                return [{ id: USER_ID, passwordHash: null }]; // Google-only user (no password!)
              }
              return [{ id: 'oauth-row-1', providerEmail: 'onlygoogle@gmail.com' }];
            },
          }),
        }),
      }),
    });

    const { app, authService } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValueOnce({
      sessionId: SESSION_ID,
      userId: USER_ID,
      mfaVerified: true,
      activeOrganizationId: DEFAULT_ORGANIZATION_ID,
      activeOrganizationStatus: 'ACTIVE',
      user: {
        id: USER_ID,
        email: 'onlygoogle@gmail.com',
        displayName: 'Google Only',
        locale: 'th',
        defaultDailyHours: 8,
        isActive: true,
        mfaEnabled: false,
        isGlobalAdmin: false,
        isPlatformAdmin: false,
        activeOrganizationId: DEFAULT_ORGANIZATION_ID,
        activeOrgRole: 'ORG_MEMBER',
        hasPassword: false,
        googleLinked: true,
        googleEmail: 'onlygoogle@gmail.com',
        assignments: [],
      },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/google/link',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('CANNOT_UNLINK_LAST_AUTH_METHOD');
    await app.close();
  });

  it('allows setting backup password when hasPassword is false, and requires currentPassword when hasPassword is true (US-36, Q2 = A)', async () => {
    let passwordHashValue: string | null = null;
    const db = createBaseMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: USER_ID,
                email: 'googleuser@gmail.com',
                passwordHash: passwordHashValue,
              },
            ],
          }),
        }),
      }),
      update: () => ({
        set: (vals: { passwordHash?: string }) => ({
          where: async () => {
            if (vals.passwordHash) passwordHashValue = vals.passwordHash;
          },
        }),
      }),
    });

    const { app, authService } = await buildApp({
      env: configuredGoogleEnv,
      pool: { query: async () => ({ rows: [] }) } as never,
      db,
    });

    vi.spyOn(authService, 'resolveSession').mockResolvedValue({
      sessionId: SESSION_ID,
      userId: USER_ID,
      mfaVerified: true,
      activeOrganizationId: DEFAULT_ORGANIZATION_ID,
      activeOrganizationStatus: 'ACTIVE',
      user: {
        id: USER_ID,
        email: 'googleuser@gmail.com',
        displayName: 'Google User',
        locale: 'th',
        defaultDailyHours: 8,
        isActive: true,
        mfaEnabled: false,
        isGlobalAdmin: false,
        isPlatformAdmin: false,
        activeOrganizationId: DEFAULT_ORGANIZATION_ID,
        activeOrgRole: 'ORG_MEMBER',
        hasPassword: false,
        googleLinked: true,
        googleEmail: 'googleuser@gmail.com',
        assignments: [],
      },
    });

    // 1. First time (hasPassword === false): sets backup password without currentPassword
    const firstSet = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/set-password',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: { newPassword: 'BoardSync!StrongBackup#2026' },
    });
    expect(firstSet.statusCode).toBe(200);
    expect(firstSet.json().mode).toBe('SET_BACKUP');
    expect(passwordHashValue).toContain('$argon2id$');

    // 2. Second time (hasPassword === true): omitting currentPassword MUST be rejected with 401
    const secondWithoutCurrent = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/set-password',
      cookies: { [SESSION_COOKIE_NAME]: 'valid-token' },
      payload: { newPassword: 'BoardSync!AnotherStrong#2026' },
    });
    expect(secondWithoutCurrent.statusCode).toBe(401);
    await app.close();
  });
});
