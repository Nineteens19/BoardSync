import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildSafeFrontendRedirectUrl,
  canUnlinkGoogleAccount,
  resolveGoogleLoginDecision,
  validateGoogleIdTokenClaims,
  type AutoJoinOrgCandidate,
} from '../src/index.js';

const NUM_RUNS = Number(process.env.FC_NUM_RUNS ?? 100);

describe('Unit 6 Google OAuth & Account Security — Property-Based Tests (PBT-01..06)', () => {
  it('PROP-GA-01: validateGoogleIdTokenClaims fails closed on invalid issuer, aud, nonce, expiry, or unverified email', () => {
    const nowSec = 1_750_000_000;
    const clientId = 'test-client-id.apps.googleusercontent.com';

    fc.assert(
      fc.property(
        fc.string({ minLength: 8, maxLength: 40 }),
        fc.oneof(
          fc.constant('https://accounts.google.com'),
          fc.constant('accounts.google.com'),
          fc.constant('https://evil.example.com'),
          fc.constant(''),
        ),
        fc.oneof(fc.constant(clientId), fc.constant('wrong-client-id')),
        fc.oneof(fc.boolean(), fc.constant('true'), fc.constant(1), fc.constant(undefined)),
        fc.integer({ min: nowSec - 600, max: nowSec + 3600 }),
        fc.boolean(),
        (expectedNonce, iss, aud, emailVerified, exp, nonceMatches) => {
          const result = validateGoogleIdTokenClaims(
            {
              iss,
              aud,
              sub: 'google-sub-123456',
              email: 'alice@example.com',
              email_verified: emailVerified,
              nonce: nonceMatches ? expectedNonce : `${expectedNonce}-tampered`,
              exp,
              name: 'Alice Dev',
            },
            { clientId, nonce: expectedNonce, nowSec, clockSkewSec: 30 },
          );

          const shouldBeValid =
            (iss === 'https://accounts.google.com' || iss === 'accounts.google.com') &&
            aud === clientId &&
            emailVerified === true &&
            exp > nowSec - 30 &&
            nonceMatches;

          expect(result.valid).toBe(shouldBeValid);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-GA-03: resolveGoogleLoginDecision strictly preserves 5-stage priority and quota/status invariants', () => {
    const orgArb = fc.record<AutoJoinOrgCandidate>({
      id: fc.uuid(),
      status: fc.constantFrom<'ACTIVE' | 'SUSPENDED'>('ACTIVE', 'SUSPENDED'),
      googleAutoJoinEnabled: fc.boolean(),
      googleAllowedDomains: fc.subarray(['acme.com', 'beta.io', 'other.org']),
      activeUsersCount: fc.integer({ min: 0, max: 20 }),
      maxUsers: fc.integer({ min: 1, max: 20 }),
      createdAtMs: fc.integer({ min: 1_000_000, max: 9_000_000 }),
    });

    fc.assert(
      fc.property(
        fc.option(fc.uuid(), { nil: null }),
        fc.option(fc.uuid(), { nil: null }),
        fc.array(fc.uuid(), { maxLength: 3 }),
        fc.array(orgArb, { maxLength: 6 }),
        (linkedUserId, existingEmailUserId, pendingOrgIds, autoJoinOrgs) => {
          const decision = resolveGoogleLoginDecision({
            email: 'newdev@acme.com',
            linkedUserId,
            existingEmailUserId,
            pendingInvitationOrgIds: pendingOrgIds,
            autoJoinOrgs,
          });

          if (linkedUserId) {
            expect(decision).toEqual({ action: 'LOGIN_LINKED_SUB', userId: linkedUserId });
            return;
          }
          if (existingEmailUserId) {
            expect(decision).toEqual({ action: 'AUTO_LINK_EMAIL', userId: existingEmailUserId });
            return;
          }
          if (pendingOrgIds.length > 0) {
            expect(decision.action).toBe('PROVISION_FROM_INVITATIONS');
            return;
          }

          const eligible = autoJoinOrgs
            .filter(
              (o) =>
                o.status === 'ACTIVE' &&
                o.googleAutoJoinEnabled &&
                o.googleAllowedDomains.includes('acme.com'),
            )
            .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

          if (eligible.length === 0) {
            expect(decision).toEqual({ action: 'DENY', reason: 'not_invited' });
            return;
          }

          const withQuota = eligible.find((o) => o.activeUsersCount < o.maxUsers);
          if (withQuota) {
            expect(decision).toEqual({
              action: 'PROVISION_FROM_DOMAIN',
              organizationId: withQuota.id,
            });
          } else {
            expect(decision).toEqual({ action: 'DENY', reason: 'org_quota_exceeded' });
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-GA-04: canUnlinkGoogleAccount returns true iff googleLinked && hasPassword', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (hasPassword, googleLinked) => {
        expect(canUnlinkGoogleAccount({ hasPassword, googleLinked })).toBe(
          hasPassword && googleLinked,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-GA-05: buildSafeFrontendRedirectUrl ALWAYS stays strictly on APP_PUBLIC_BASE_URL origin (zero open redirects)', () => {
    const baseUrl = 'https://boardsync.example.com';
    const pathArb = fc.oneof(
      fc.constantFrom(
        '/my-work',
        '/mfa',
        '/login',
        '/settings/security',
        '//evil.com/phish',
        'https://evil.com/steal',
        'http://127.0.0.1:9999/x',
        'javascript:alert(1)',
        '/\\evil.com',
        '///evil.com',
      ),
      fc.string({ minLength: 0, maxLength: 40 }),
    );

    fc.assert(
      fc.property(
        pathArb,
        fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: undefined }),
        (candidatePath, errCode) => {
          const out = buildSafeFrontendRedirectUrl(baseUrl, candidatePath, {
            oauthError: errCode,
          });
          const parsed = new URL(out);
          expect(parsed.origin).toBe('https://boardsync.example.com');
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
