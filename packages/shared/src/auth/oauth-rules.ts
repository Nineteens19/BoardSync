import { canAddResourceWithinQuota, extractEmailDomain } from '../tenant/index.js';

export const GOOGLE_VALID_ISSUERS = new Set<string>([
  'https://accounts.google.com',
  'accounts.google.com',
]);

export const OAUTH_ERROR_CODES = [
  'provider_not_configured',
  'oauth_cancelled',
  'invalid_state',
  'state_expired',
  'provider_unavailable',
  'invalid_token',
  'email_not_verified',
  'not_invited',
  'org_quota_exceeded',
  'account_disabled',
  'org_suspended',
  'google_already_linked',
  'auth_required',
] as const;

export type OAuthErrorCode = (typeof OAUTH_ERROR_CODES)[number];

export interface GoogleIdTokenClaimsInput {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  nonce?: unknown;
  exp?: unknown;
  name?: unknown;
}

export interface ValidatedGoogleClaims {
  sub: string;
  email: string;
  name: string;
}

export type GoogleClaimsValidationResult =
  | { valid: true; claims: ValidatedGoogleClaims }
  | { valid: false; reason: OAuthErrorCode; detail: string };

/**
 * PROP-GA-01: Strict fail-closed validation of Google OIDC ID Token claims.
 * Requires strict boolean email_verified === true, valid Google issuer, matching aud & nonce,
 * non-expired exp (30s clock-skew tolerance), and non-empty sub & email.
 */
export function validateGoogleIdTokenClaims(
  raw: GoogleIdTokenClaimsInput,
  expected: {
    clientId: string;
    nonce: string;
    nowSec?: number;
    clockSkewSec?: number;
  },
): GoogleClaimsValidationResult {
  const nowSec = expected.nowSec ?? Math.floor(Date.now() / 1000);
  const skew = expected.clockSkewSec ?? 30;

  if (!expected.clientId || !expected.nonce) {
    return { valid: false, reason: 'invalid_token', detail: 'Missing expected clientId or nonce.' };
  }

  if (typeof raw.iss !== 'string' || !GOOGLE_VALID_ISSUERS.has(raw.iss)) {
    return { valid: false, reason: 'invalid_token', detail: 'Invalid OIDC issuer.' };
  }

  if (typeof raw.aud !== 'string' || raw.aud !== expected.clientId) {
    return { valid: false, reason: 'invalid_token', detail: 'Audience mismatch.' };
  }

  if (typeof raw.exp !== 'number' || !Number.isFinite(raw.exp) || raw.exp <= nowSec - skew) {
    return { valid: false, reason: 'invalid_token', detail: 'ID token has expired.' };
  }

  if (typeof raw.nonce !== 'string' || raw.nonce !== expected.nonce) {
    return { valid: false, reason: 'invalid_state', detail: 'OIDC nonce mismatch.' };
  }

  if (raw.email_verified !== true) {
    return { valid: false, reason: 'email_not_verified', detail: 'Google email is not verified.' };
  }

  const sub = typeof raw.sub === 'string' ? raw.sub.trim() : '';
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (!sub || !email || !email.includes('@')) {
    return { valid: false, reason: 'invalid_token', detail: 'Missing subject or email claim.' };
  }

  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const fallbackName = email.split('@')[0] ?? 'User';
  const name = rawName.length >= 2 ? rawName.slice(0, 120) : fallbackName.slice(0, 120);

  return {
    valid: true,
    claims: { sub, email, name },
  };
}

export interface AutoJoinOrgCandidate {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED';
  googleAutoJoinEnabled: boolean;
  googleAllowedDomains: readonly string[];
  activeUsersCount: number;
  maxUsers: number;
  createdAtMs: number;
}

export interface GoogleLoginResolutionInput {
  email: string;
  linkedUserId: string | null;
  existingEmailUserId: string | null;
  pendingInvitationOrgIds: readonly string[];
  autoJoinOrgs: readonly AutoJoinOrgCandidate[];
}

export type GoogleLoginResolutionDecision =
  | { action: 'LOGIN_LINKED_SUB'; userId: string }
  | { action: 'AUTO_LINK_EMAIL'; userId: string }
  | { action: 'PROVISION_FROM_INVITATIONS'; orgIds: string[] }
  | { action: 'PROVISION_FROM_DOMAIN'; organizationId: string }
  | { action: 'DENY'; reason: 'not_invited' | 'org_quota_exceeded' };

/**
 * PROP-GA-03: Deterministic 5-stage Account Resolution Pipeline (BR-GA-04, Q1 = A).
 * Priority: LINKED_SUB > AUTO_LINK_EMAIL > PENDING_INVITATIONS > DOMAIN_AUTO_JOIN (createdAt ASC + quota) > DENY.
 */
export function resolveGoogleLoginDecision(
  input: GoogleLoginResolutionInput,
): GoogleLoginResolutionDecision {
  if (input.linkedUserId) {
    return { action: 'LOGIN_LINKED_SUB', userId: input.linkedUserId };
  }

  if (input.existingEmailUserId) {
    return { action: 'AUTO_LINK_EMAIL', userId: input.existingEmailUserId };
  }

  if (input.pendingInvitationOrgIds.length > 0) {
    const uniqueOrgIds = Array.from(new Set(input.pendingInvitationOrgIds));
    return { action: 'PROVISION_FROM_INVITATIONS', orgIds: uniqueOrgIds };
  }

  const emailDomain = extractEmailDomain(input.email);
  if (emailDomain) {
    const matchingActiveOrgs = input.autoJoinOrgs
      .filter(
        (org) =>
          org.status === 'ACTIVE' &&
          org.googleAutoJoinEnabled &&
          org.googleAllowedDomains.some((d) => d.trim().toLowerCase() === emailDomain),
      )
      .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

    if (matchingActiveOrgs.length > 0) {
      const orgWithQuota = matchingActiveOrgs.find((org) =>
        canAddResourceWithinQuota(org.activeUsersCount, org.maxUsers),
      );
      if (orgWithQuota) {
        return { action: 'PROVISION_FROM_DOMAIN', organizationId: orgWithQuota.id };
      }
      return { action: 'DENY', reason: 'org_quota_exceeded' };
    }
  }

  return { action: 'DENY', reason: 'not_invited' };
}

/**
 * PROP-GA-04: Anti-lockout guard for unlinking Google OAuth (BR-GA-06, US-36).
 * Only allowed when Google is currently linked AND the user has a backup password set.
 */
export function canUnlinkGoogleAccount(input: {
  hasPassword: boolean;
  googleLinked: boolean;
}): boolean {
  return input.googleLinked === true && input.hasPassword === true;
}

/**
 * PROP-GA-05: Fixed-origin safe redirect builder (BR-GA-08, SECURITY-05).
 * Prevents open redirects by forcing a relative leading-slash path anchored strictly to baseUrl's origin.
 */
export function buildSafeFrontendRedirectUrl(
  baseUrl: string,
  relativePath: string,
  queryParams?: Record<string, string | undefined>,
): string {
  const base = new URL(baseUrl);
  // Strip any leading protocol/host attempts and normalize to a clean same-origin pathname
  let cleanPath = relativePath.trim();
  if (
    !cleanPath.startsWith('/') ||
    cleanPath.startsWith('//') ||
    cleanPath.includes('://') ||
    cleanPath.includes('\\')
  ) {
    cleanPath = '/login';
  }
  const safePathOnly = cleanPath.split(/[?#]/)[0] || '/login';
  const target = new URL(safePathOnly, base.origin);

  // Double-check origin equality (fail closed to /login on base origin)
  if (target.origin !== base.origin) {
    const fallback = new URL('/login', base.origin);
    return fallback.toString();
  }

  if (queryParams) {
    for (const [key, val] of Object.entries(queryParams)) {
      if (val !== undefined && val !== '') {
        target.searchParams.set(key, val);
      }
    }
  }
  return target.toString();
}

export const OAuthRules = {
  GOOGLE_VALID_ISSUERS,
  OAUTH_ERROR_CODES,
  validateGoogleIdTokenClaims,
  resolveGoogleLoginDecision,
  canUnlinkGoogleAccount,
  buildSafeFrontendRedirectUrl,
};
