import crypto from 'node:crypto';
import {
  buildSafeFrontendRedirectUrl,
  canAddResourceWithinQuota,
  canUnlinkGoogleAccount,
  extractEmailDomain,
  resolveGoogleLoginDecision,
  validateGoogleIdTokenClaims,
  type OAuthErrorCode,
  type ValidatedGoogleClaims,
} from '@boardsync/shared';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { isGoogleOAuthConfigured, type AppEnv } from '../../config/env.js';
import type { Database } from '../../db/pool.js';
import {
  organizationInvitations,
  organizationMembers,
  organizations,
  userOauthIdentities,
  users,
} from '../../db/schema.js';
import { badRequest } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from './auth.service.js';

export const OAUTH_STATE_COOKIE_NAME = 'boardsync_oauth_state';
const STATE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const JWKS_TTL_MS = 60 * 60 * 1000; // 1 hour
const JWKS_MIN_REFRESH_INTERVAL_MS = 30 * 1000; // rate-limit force refresh
const HTTP_TIMEOUT_MS = 5_000; // 5 seconds (RESILIENCY-10)
const MAX_REPLAY_ENTRIES = 10_000;

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';

export interface OAuthStatePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  mode: 'login' | 'link';
  linkUserId: string | null;
  issuedAt: number;
  expiresAt: number;
}

export interface GoogleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

export interface GoogleCallbackResult {
  redirectUrl: string;
  sessionToken?: string;
  sessionExpiresAt?: Date;
}

/**
 * PROP-GA-02: RFC 7636 PKCE S256 challenge calculation (zero dependencies).
 */
export function computePkceS256Challenge(codeVerifier: string): string {
  return crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  const actual = computePkceS256Challenge(codeVerifier);
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expectedChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = computePkceS256Challenge(codeVerifier);
  return { codeVerifier, codeChallenge };
}

function deriveOAuthStateKey(mfaKeyHex: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`boardsync:oauth-state:v1:${mfaKeyHex}`, 'utf8')
    .digest();
}

export function encryptOAuthState(payload: OAuthStatePayload, mfaKeyHex: string): string {
  const key = deriveOAuthStateKey(mfaKeyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptOAuthState(token: string, mfaKeyHex: string): OAuthStatePayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    if (!ivB64 || !tagB64 || !dataB64) return null;

    const key = deriveOAuthStateKey(mfaKeyHex);
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    if (iv.length !== 12 || authTag.length !== 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
      'utf8',
    );
    const parsed = JSON.parse(decrypted) as Partial<OAuthStatePayload>;
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      (parsed.mode !== 'login' && parsed.mode !== 'link') ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    return {
      state: parsed.state,
      nonce: parsed.nonce,
      codeVerifier: parsed.codeVerifier,
      mode: parsed.mode,
      linkUserId: typeof parsed.linkUserId === 'string' ? parsed.linkUserId : null,
      issuedAt: typeof parsed.issuedAt === 'number' ? parsed.issuedAt : 0,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function parseAndVerifyRs256Jwt(
  idToken: string,
  keys: readonly GoogleJwk[],
): { header: { alg?: string; kid?: string }; payload: Record<string, unknown> } | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0) {
      return null;
    }

    const jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) return null;

    const publicKey = crypto.createPublicKey({
      key: { kty: 'RSA', n: jwk.n, e: jwk.e },
      format: 'jwk',
    });
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
    const signature = Buffer.from(sigB64, 'base64url');
    const verified = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
    if (!verified) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    return { header, payload };
  } catch {
    return null;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export class GoogleOAuthService {
  private readonly consumedStates = new Map<string, number>();
  private jwksCache: { keys: GoogleJwk[]; fetchedAt: number } | null = null;
  private lastJwksForceRefresh = 0;

  constructor(
    private readonly db: Database,
    private readonly env: AppEnv,
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
    private readonly logger: FastifyBaseLogger,
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
  ) {}

  isEnabled(): boolean {
    return isGoogleOAuthConfigured(this.env);
  }

  startFlow(input: {
    mode: 'login' | 'link';
    linkUserId: string | null;
  }): { authorizationUrl: string; encryptedState: string } {
    if (!this.isEnabled()) {
      throw badRequest('SERVICE_UNAVAILABLE', 'Google OAuth is not configured.');
    }

    const state = crypto.randomBytes(32).toString('base64url');
    const nonce = crypto.randomBytes(32).toString('base64url');
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const now = Date.now();

    const payload: OAuthStatePayload = {
      state,
      nonce,
      codeVerifier,
      mode: input.mode,
      linkUserId: input.mode === 'link' ? input.linkUserId : null,
      issuedAt: now,
      expiresAt: now + STATE_TTL_MS,
    };

    const encryptedState = encryptOAuthState(payload, this.env.MFA_ENCRYPTION_KEY);

    const url = new URL(GOOGLE_AUTH_ENDPOINT);
    url.searchParams.set('client_id', this.env.GOOGLE_OAUTH_CLIENT_ID);
    url.searchParams.set('redirect_uri', this.env.GOOGLE_OAUTH_REDIRECT_URI);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');

    return {
      authorizationUrl: url.toString(),
      encryptedState,
    };
  }

  private errorRedirect(mode: 'login' | 'link', code: OAuthErrorCode): GoogleCallbackResult {
    const path = mode === 'link' ? '/settings/security' : '/login';
    return {
      redirectUrl: buildSafeFrontendRedirectUrl(this.env.APP_PUBLIC_BASE_URL, path, {
        oauthError: code,
      }),
    };
  }

  private markAndCheckReplay(state: string, now: number): boolean {
    // Cleanup expired entries
    for (const [key, exp] of this.consumedStates.entries()) {
      if (exp <= now) {
        this.consumedStates.delete(key);
      }
    }
    if (this.consumedStates.has(state)) {
      return true; // replay detected
    }
    if (this.consumedStates.size >= MAX_REPLAY_ENTRIES) {
      const oldestKey = this.consumedStates.keys().next().value;
      if (oldestKey) this.consumedStates.delete(oldestKey);
    }
    this.consumedStates.set(state, now + STATE_TTL_MS);
    return false;
  }

  /**
   * Bounded resilient fetch: 5s timeout + at most 1 retry on network error or HTTP 5xx (RESILIENCY-10).
   */
  private async fetchWithTimeoutAndRetry(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.fetchImpl(url, {
          ...init,
          signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        });
        if (res.status >= 500 && attempt === 0) {
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt === 1) throw err;
      }
    }
    throw lastError ?? new Error('Upstream OAuth request failed.');
  }

  private async getGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
    const now = Date.now();
    if (!forceRefresh && this.jwksCache && now - this.jwksCache.fetchedAt < JWKS_TTL_MS) {
      return this.jwksCache.keys;
    }
    if (forceRefresh && now - this.lastJwksForceRefresh < JWKS_MIN_REFRESH_INTERVAL_MS && this.jwksCache) {
      return this.jwksCache.keys;
    }
    if (forceRefresh) {
      this.lastJwksForceRefresh = now;
    }

    const res = await this.fetchWithTimeoutAndRetry(GOOGLE_JWKS_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`JWKS fetch failed with status ${res.status}`);
    }
    const json = (await res.json()) as { keys?: GoogleJwk[] };
    const keys = Array.isArray(json.keys) ? json.keys : [];
    this.jwksCache = { keys, fetchedAt: now };
    return keys;
  }

  private async exchangeCodeForIdToken(
    code: string,
    codeVerifier: string,
  ): Promise<string> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: this.env.GOOGLE_OAUTH_REDIRECT_URI,
      client_id: this.env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: this.env.GOOGLE_OAUTH_CLIENT_SECRET,
    });

    const res = await this.fetchWithTimeoutAndRetry(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      throw new Error(`Google token exchange failed with status ${res.status}`);
    }

    const json = (await res.json()) as { id_token?: unknown };
    if (typeof json.id_token !== 'string' || json.id_token.length === 0) {
      throw new Error('Google token response missing id_token');
    }
    return json.id_token;
  }

  private async verifyGoogleIdToken(
    idToken: string,
    expectedNonce: string,
  ): Promise<
    | { valid: true; claims: ValidatedGoogleClaims }
    | { valid: false; reason: OAuthErrorCode; detail: string }
  > {
    let keys = await this.getGoogleJwks(false);
    let verified = parseAndVerifyRs256Jwt(idToken, keys);
    if (!verified) {
      // Retry once with refreshed JWKS in case Google rotated signing keys
      keys = await this.getGoogleJwks(true);
      verified = parseAndVerifyRs256Jwt(idToken, keys);
    }
    if (!verified) {
      return {
        valid: false,
        reason: 'invalid_token',
        detail: 'Google ID token RS256 signature verification failed.',
      };
    }

    return validateGoogleIdTokenClaims(verified.payload, {
      clientId: this.env.GOOGLE_OAUTH_CLIENT_ID,
      nonce: expectedNonce,
    });
  }

  async handleCallback(input: {
    code?: string | undefined;
    state?: string | undefined;
    oauthError?: string | undefined;
    encryptedStateCookie?: string | undefined;
    ipAddress: string;
    userAgent: string;
    correlationId: string;
  }): Promise<GoogleCallbackResult> {
    if (!this.isEnabled()) {
      return this.errorRedirect('login', 'provider_not_configured');
    }

    const statePayload = input.encryptedStateCookie
      ? decryptOAuthState(input.encryptedStateCookie, this.env.MFA_ENCRYPTION_KEY)
      : null;
    const mode: 'login' | 'link' = statePayload?.mode ?? 'login';

    if (input.oauthError) {
      return this.errorRedirect(mode, 'oauth_cancelled');
    }

    if (!statePayload || !input.state || !input.code) {
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_INVALID_STATE',
        resourceType: 'oauth',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        afterState: { reason: 'missing_state_or_code' },
        severity: 'WARN',
      });
      return this.errorRedirect(mode, 'invalid_state');
    }

    const now = Date.now();
    if (statePayload.expiresAt <= now) {
      return this.errorRedirect(mode, 'state_expired');
    }

    if (!timingSafeStringEqual(statePayload.state, input.state)) {
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_INVALID_STATE',
        resourceType: 'oauth',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        afterState: { reason: 'state_mismatch' },
        severity: 'ALERT',
      });
      return this.errorRedirect(mode, 'invalid_state');
    }

    if (this.markAndCheckReplay(statePayload.state, now)) {
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_REPLAY_DETECTED',
        resourceType: 'oauth',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        severity: 'ALERT',
      });
      return this.errorRedirect(mode, 'invalid_state');
    }

    let idToken: string;
    let claimsResult:
      | { valid: true; claims: ValidatedGoogleClaims }
      | { valid: false; reason: OAuthErrorCode; detail: string };

    try {
      idToken = await this.exchangeCodeForIdToken(input.code, statePayload.codeVerifier);
      claimsResult = await this.verifyGoogleIdToken(idToken, statePayload.nonce);
    } catch (err) {
      // Sanitized error log — never log tokens, codes, or secrets (SECURITY-15)
      this.logger.warn(
        {
          correlationId: input.correlationId,
          errName: err instanceof Error ? err.name : 'UnknownError',
          errMsg: err instanceof Error ? err.message : 'OAuth provider call failed',
        },
        'Google OAuth token/JWKS exchange failed',
      );
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_PROVIDER_UNAVAILABLE',
        resourceType: 'oauth',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        severity: 'WARN',
      });
      return this.errorRedirect(mode, 'provider_unavailable');
    }

    if (!claimsResult.valid) {
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_TOKEN_REJECTED',
        resourceType: 'oauth',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        afterState: { reason: claimsResult.reason },
        severity: 'ALERT',
      });
      return this.errorRedirect(mode, claimsResult.reason);
    }

    const claims = claimsResult.claims;

    if (mode === 'link') {
      return this.handleLinkCallback(statePayload.linkUserId, claims, input);
    }

    return this.handleLoginCallback(claims, input);
  }

  private async handleLinkCallback(
    linkUserId: string | null,
    claims: ValidatedGoogleClaims,
    meta: { ipAddress: string; correlationId: string },
  ): Promise<GoogleCallbackResult> {
    if (!linkUserId) {
      return this.errorRedirect('link', 'auth_required');
    }

    const [targetUser] = await this.db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(and(eq(users.id, linkUserId), isNull(users.deletedAt)))
      .limit(1);

    if (!targetUser || !targetUser.isActive) {
      return this.errorRedirect('link', 'account_disabled');
    }

    const [existingBySub] = await this.db
      .select({ id: userOauthIdentities.id, userId: userOauthIdentities.userId })
      .from(userOauthIdentities)
      .where(
        and(
          eq(userOauthIdentities.provider, 'GOOGLE'),
          eq(userOauthIdentities.providerSubject, claims.sub),
        ),
      )
      .limit(1);

    if (existingBySub && existingBySub.userId !== linkUserId) {
      await this.auditService.record({
        actorId: linkUserId,
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_LINK_CONFLICT',
        resourceType: 'user',
        resourceId: linkUserId,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        severity: 'ALERT',
      });
      return this.errorRedirect('link', 'google_already_linked');
    }

    const now = new Date();
    const [existingForUser] = await this.db
      .select({ id: userOauthIdentities.id })
      .from(userOauthIdentities)
      .where(
        and(
          eq(userOauthIdentities.userId, linkUserId),
          eq(userOauthIdentities.provider, 'GOOGLE'),
        ),
      )
      .limit(1);

    if (existingForUser) {
      await this.db
        .update(userOauthIdentities)
        .set({
          providerSubject: claims.sub,
          providerEmail: claims.email,
          emailVerified: true,
          lastLoginAt: now,
        })
        .where(eq(userOauthIdentities.id, existingForUser.id));
    } else {
      await this.db.insert(userOauthIdentities).values({
        userId: linkUserId,
        provider: 'GOOGLE',
        providerSubject: claims.sub,
        providerEmail: claims.email,
        emailVerified: true,
        lastLoginAt: now,
      });
    }

    await this.auditService.record({
      actorId: linkUserId,
      eventCategory: 'SECURITY',
      action: 'OAUTH_GOOGLE_LINKED',
      resourceType: 'user',
      resourceId: linkUserId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { provider: 'GOOGLE', providerEmail: claims.email },
      severity: 'INFO',
    });

    return {
      redirectUrl: buildSafeFrontendRedirectUrl(
        this.env.APP_PUBLIC_BASE_URL,
        '/settings/security',
        { oauthLinked: '1' },
      ),
    };
  }

  private async handleLoginCallback(
    claims: ValidatedGoogleClaims,
    meta: { ipAddress: string; userAgent: string; correlationId: string },
  ): Promise<GoogleCallbackResult> {
    const now = new Date();
    const normalizedEmail = claims.email.trim().toLowerCase();

    // Lookup Stage 1 (linked sub) & Stage 2 (existing email)
    const [linkedRow] = await this.db
      .select({
        identityId: userOauthIdentities.id,
        userId: userOauthIdentities.userId,
      })
      .from(userOauthIdentities)
      .where(
        and(
          eq(userOauthIdentities.provider, 'GOOGLE'),
          eq(userOauthIdentities.providerSubject, claims.sub),
        ),
      )
      .limit(1);

    const [emailUser] = !linkedRow
      ? await this.db
          .select()
          .from(users)
          .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, isNull(users.deletedAt)))
          .limit(1)
      : [undefined];

    // Lookup Stage 3 (Pending Org Invitations) & Stage 4 (Allowed Domain Orgs) only when user doesn't exist yet
    let pendingInvitations: Array<{
      id: string;
      organizationId: string;
      orgRole: string;
    }> = [];
    let autoJoinCandidates: Array<{
      id: string;
      status: 'ACTIVE' | 'SUSPENDED';
      googleAutoJoinEnabled: boolean;
      googleAllowedDomains: string[];
      activeUsersCount: number;
      maxUsers: number;
      createdAtMs: number;
    }> = [];

    if (!linkedRow && !emailUser) {
      pendingInvitations = await this.db
        .select({
          id: organizationInvitations.id,
          organizationId: organizationInvitations.organizationId,
          orgRole: organizationInvitations.orgRole,
        })
        .from(organizationInvitations)
        .innerJoin(organizations, eq(organizationInvitations.organizationId, organizations.id))
        .where(
          and(
            sql`LOWER(${organizationInvitations.inviteeEmail}) = ${normalizedEmail}`,
            eq(organizationInvitations.status, 'PENDING'),
            gt(organizationInvitations.expiresAt, now),
            eq(organizations.status, 'ACTIVE'),
            isNull(organizations.deletedAt),
          ),
        )
        .orderBy(asc(organizationInvitations.createdAt));

      if (pendingInvitations.length === 0 && extractEmailDomain(normalizedEmail)) {
        const activeAutoJoinOrgs = await this.db
          .select()
          .from(organizations)
          .where(
            and(
              eq(organizations.status, 'ACTIVE'),
              eq(organizations.googleAutoJoinEnabled, true),
              isNull(organizations.deletedAt),
            ),
          )
          .orderBy(asc(organizations.createdAt));

        for (const org of activeAutoJoinOrgs) {
          const [cntRow] = await this.db
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(organizationMembers)
            .where(
              and(
                eq(organizationMembers.organizationId, org.id),
                eq(organizationMembers.status, 'ACTIVE'),
              ),
            );
          autoJoinCandidates.push({
            id: org.id,
            status: org.status as 'ACTIVE' | 'SUSPENDED',
            googleAutoJoinEnabled: org.googleAutoJoinEnabled,
            googleAllowedDomains: Array.isArray(org.googleAllowedDomains)
              ? org.googleAllowedDomains
              : [],
            activeUsersCount: Number(cntRow?.count ?? 0),
            maxUsers: org.maxUsers,
            createdAtMs: org.createdAt.getTime(),
          });
        }
      }
    }

    const decision = resolveGoogleLoginDecision({
      email: normalizedEmail,
      linkedUserId: linkedRow?.userId ?? null,
      existingEmailUserId: emailUser?.id ?? null,
      pendingInvitationOrgIds: pendingInvitations.map((i) => i.organizationId),
      autoJoinOrgs: autoJoinCandidates,
    });

    if (decision.action === 'DENY') {
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'AUTH_GOOGLE_LOGIN_DENIED',
        resourceType: 'oauth',
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        afterState: { email: normalizedEmail, reason: decision.reason },
        severity: 'WARN',
      });
      return this.errorRedirect('login', decision.reason);
    }

    let resolvedUser: typeof users.$inferSelect | undefined;
    let preferredOrgId: string | null = null;

    if (decision.action === 'LOGIN_LINKED_SUB') {
      const [u] = await this.db
        .select()
        .from(users)
        .where(and(eq(users.id, decision.userId), isNull(users.deletedAt)))
        .limit(1);
      if (!u || !u.isActive) {
        return this.errorRedirect('login', 'account_disabled');
      }
      await this.db
        .update(userOauthIdentities)
        .set({ providerEmail: normalizedEmail, lastLoginAt: now })
        .where(eq(userOauthIdentities.id, linkedRow!.identityId));
      resolvedUser = u;
    } else if (decision.action === 'AUTO_LINK_EMAIL') {
      if (!emailUser || !emailUser.isActive) {
        return this.errorRedirect('login', 'account_disabled');
      }
      await this.db.insert(userOauthIdentities).values({
        userId: emailUser.id,
        provider: 'GOOGLE',
        providerSubject: claims.sub,
        providerEmail: normalizedEmail,
        emailVerified: true,
        lastLoginAt: now,
      });
      await this.auditService.record({
        actorId: emailUser.id,
        eventCategory: 'SECURITY',
        action: 'OAUTH_GOOGLE_AUTO_LINKED',
        resourceType: 'user',
        resourceId: emailUser.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        afterState: { provider: 'GOOGLE', email: normalizedEmail },
        severity: 'INFO',
      });
      resolvedUser = emailUser;
    } else if (decision.action === 'PROVISION_FROM_INVITATIONS') {
      const provisioned = await this.db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            passwordHash: null,
            displayName: claims.name,
            locale: 'th',
            defaultDailyHours: '8.00',
            isActive: true,
          })
          .returning();

        await tx.insert(userOauthIdentities).values({
          userId: newUser!.id,
          provider: 'GOOGLE',
          providerSubject: claims.sub,
          providerEmail: normalizedEmail,
          emailVerified: true,
          lastLoginAt: now,
        });

        let joinedOrgId: string | null = null;
        for (const inv of pendingInvitations) {
          const [orgRow] = await tx
            .select({ id: organizations.id, maxUsers: organizations.maxUsers, status: organizations.status })
            .from(organizations)
            .where(eq(organizations.id, inv.organizationId))
            .for('update')
            .limit(1);
          if (!orgRow || orgRow.status !== 'ACTIVE') continue;

          const [cntRow] = await tx
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(organizationMembers)
            .where(
              and(
                eq(organizationMembers.organizationId, orgRow.id),
                eq(organizationMembers.status, 'ACTIVE'),
              ),
            );
          if (!canAddResourceWithinQuota(Number(cntRow?.count ?? 0), orgRow.maxUsers)) {
            continue;
          }

          await tx
            .insert(organizationMembers)
            .values({
              organizationId: orgRow.id,
              userId: newUser!.id,
              orgRole: inv.orgRole,
              status: 'ACTIVE',
            })
            .onConflictDoNothing();

          await tx
            .update(organizationInvitations)
            .set({ status: 'ACCEPTED', inviteeUserId: newUser!.id, respondedAt: now })
            .where(eq(organizationInvitations.id, inv.id));

          if (!joinedOrgId) joinedOrgId = orgRow.id;
        }

        if (!joinedOrgId) {
          throw badRequest('QUOTA_EXCEEDED', 'Organization user quota reached.');
        }

        return { user: newUser!, orgId: joinedOrgId };
      });

      resolvedUser = provisioned.user;
      preferredOrgId = provisioned.orgId;
      await this.auditService.record({
        organizationId: provisioned.orgId,
        actorId: provisioned.user.id,
        eventCategory: 'SECURITY',
        action: 'USER_PROVISIONED_VIA_GOOGLE_INVITE',
        resourceType: 'user',
        resourceId: provisioned.user.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        afterState: { email: normalizedEmail, organizationId: provisioned.orgId },
        severity: 'INFO',
      });
    } else if (decision.action === 'PROVISION_FROM_DOMAIN') {
      let provisionedUser: typeof users.$inferSelect;
      try {
        provisionedUser = await this.db.transaction(async (tx) => {
          const [orgRow] = await tx
            .select({ id: organizations.id, maxUsers: organizations.maxUsers, status: organizations.status })
            .from(organizations)
            .where(eq(organizations.id, decision.organizationId))
            .for('update')
            .limit(1);
          if (!orgRow || orgRow.status !== 'ACTIVE') {
            throw badRequest('ORGANIZATION_SUSPENDED', 'Organization is not active.');
          }
          const [cntRow] = await tx
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(organizationMembers)
            .where(
              and(
                eq(organizationMembers.organizationId, orgRow.id),
                eq(organizationMembers.status, 'ACTIVE'),
              ),
            );
          if (!canAddResourceWithinQuota(Number(cntRow?.count ?? 0), orgRow.maxUsers)) {
            throw badRequest('QUOTA_EXCEEDED', 'Organization user quota reached.');
          }

          const [newUser] = await tx
            .insert(users)
            .values({
              email: normalizedEmail,
              passwordHash: null,
              displayName: claims.name,
              locale: 'th',
              defaultDailyHours: '8.00',
              isActive: true,
            })
            .returning();

          await tx.insert(userOauthIdentities).values({
            userId: newUser!.id,
            provider: 'GOOGLE',
            providerSubject: claims.sub,
            providerEmail: normalizedEmail,
            emailVerified: true,
            lastLoginAt: now,
          });

          await tx.insert(organizationMembers).values({
            organizationId: orgRow.id,
            userId: newUser!.id,
            orgRole: 'ORG_MEMBER',
            status: 'ACTIVE',
          });

          return newUser!;
        });
      } catch {
        return this.errorRedirect('login', 'org_quota_exceeded');
      }

      resolvedUser = provisionedUser;
      preferredOrgId = decision.organizationId;
      await this.auditService.record({
        organizationId: decision.organizationId,
        actorId: provisionedUser.id,
        eventCategory: 'SECURITY',
        action: 'USER_PROVISIONED_VIA_GOOGLE_DOMAIN',
        resourceType: 'user',
        resourceId: provisionedUser.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
        afterState: { email: normalizedEmail, organizationId: decision.organizationId },
        severity: 'INFO',
      });
    }

    if (!resolvedUser) {
      return this.errorRedirect('login', 'not_invited');
    }

    let sessionResult;
    try {
      sessionResult = await this.authService.issueSessionForUser(resolvedUser, {
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        preferredOrgId,
        auditAction: 'AUTH_GOOGLE_LOGIN_SUCCESS',
      });
    } catch {
      return this.errorRedirect('login', 'org_suspended');
    }

    if (sessionResult.activeOrganizationStatus === 'SUSPENDED' && !resolvedUser.isPlatformAdmin) {
      return this.errorRedirect('login', 'org_suspended');
    }

    const nextPath =
      sessionResult.status === 'AUTHENTICATED' ? '/my-work' : '/mfa';

    return {
      redirectUrl: buildSafeFrontendRedirectUrl(this.env.APP_PUBLIC_BASE_URL, nextPath),
      sessionToken: sessionResult.sessionToken,
      sessionExpiresAt: sessionResult.expiresAt,
    };
  }

  async unlinkGoogleAccount(
    userId: string,
    meta: { organizationId?: string | undefined; ipAddress: string; correlationId: string },
  ): Promise<void> {
    const [user] = await this.db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    const [identity] = await this.db
      .select({ id: userOauthIdentities.id, providerEmail: userOauthIdentities.providerEmail })
      .from(userOauthIdentities)
      .where(
        and(
          eq(userOauthIdentities.userId, userId),
          eq(userOauthIdentities.provider, 'GOOGLE'),
        ),
      )
      .limit(1);

    if (!identity) {
      throw badRequest('VALIDATION_ERROR', 'No Google account is linked to this profile.');
    }

    const canUnlink = canUnlinkGoogleAccount({
      hasPassword: Boolean(user?.passwordHash),
      googleLinked: true,
    });
    if (!canUnlink) {
      throw badRequest(
        'CANNOT_UNLINK_LAST_AUTH_METHOD',
        'Please set a backup password before unlinking your Google account.',
      );
    }

    await this.db
      .delete(userOauthIdentities)
      .where(eq(userOauthIdentities.id, identity.id));

    await this.auditService.record({
      organizationId: meta.organizationId ?? null,
      actorId: userId,
      eventCategory: 'SECURITY',
      action: 'OAUTH_GOOGLE_UNLINKED',
      resourceType: 'user',
      resourceId: userId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      beforeState: { provider: 'GOOGLE', providerEmail: identity.providerEmail },
      severity: 'INFO',
    });
  }
}
