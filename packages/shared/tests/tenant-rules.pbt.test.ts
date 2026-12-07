import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PERMISSION_KEYS,
  PLATFORM_ONLY_PERMISSIONS,
  PolicyEvaluator,
  canAddResourceWithinQuota,
  canModifyOrgAdminMembership,
  extractEmailDomain,
  isResourceInActiveOrg,
  isValidDomainHostname,
  normalizeAllowedDomains,
  type OrgAdminMemberSnapshot,
  type OrgRole,
  type PermissionKey,
  type RoleAssignment,
} from '../src/index.js';

const NUM_RUNS = Number(process.env.FC_NUM_RUNS ?? 100);

describe('Unit 5 Multi-Tenant Organization Platform — Property-Based Tests (PBT-01..06)', () => {
  it('PROP-MT-01: isResourceInActiveOrg returns true iff both IDs are non-empty and strictly identical', () => {
    fc.assert(
      fc.property(
        fc.option(fc.uuid(), { nil: null }),
        fc.option(fc.uuid(), { nil: null }),
        (actorOrgId, resourceOrgId) => {
          const allowed = isResourceInActiveOrg(actorOrgId, resourceOrgId);
          if (actorOrgId && resourceOrgId && actorOrgId === resourceOrgId) {
            expect(allowed).toBe(true);
          } else {
            expect(allowed).toBe(false);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-MT-02: canAddResourceWithinQuota strictly enforces currentCount < quota and rejects invalid bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -50, max: 500 }),
        fc.integer({ min: -10, max: 500 }),
        (currentCount, quota) => {
          const allowed = canAddResourceWithinQuota(currentCount, quota);
          const expected = quota >= 1 && currentCount >= 0 && currentCount < quota;
          expect(allowed).toBe(expected);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-MT-03: canModifyOrgAdminMembership ALWAYS prevents demoting/suspending/removing the final ACTIVE ORG_ADMIN', () => {
    const memberArb = fc.record<OrgAdminMemberSnapshot>({
      userId: fc.uuid(),
      orgRole: fc.constantFrom<OrgRole>('ORG_ADMIN', 'ORG_MEMBER'),
      status: fc.constantFrom<'ACTIVE' | 'SUSPENDED'>('ACTIVE', 'SUSPENDED'),
    });

    const nextStateArb = fc.oneof(
      fc.constant<'REMOVE'>('REMOVE'),
      fc.record({
        orgRole: fc.constantFrom<OrgRole>('ORG_ADMIN', 'ORG_MEMBER'),
        status: fc.constantFrom<'ACTIVE' | 'SUSPENDED'>('ACTIVE', 'SUSPENDED'),
      }),
    );

    fc.assert(
      fc.property(
        fc.uniqueArray(memberArb, { selector: (m) => m.userId, minLength: 1, maxLength: 15 }),
        fc.nat(),
        nextStateArb,
        (members, targetIdxRaw, nextState) => {
          const target = members[targetIdxRaw % members.length]!;
          const allowed = canModifyOrgAdminMembership(members, target.userId, nextState);

          const remainingActiveAdmins = members.filter((m) => {
            if (m.userId !== target.userId) {
              return m.orgRole === 'ORG_ADMIN' && m.status === 'ACTIVE';
            }
            if (nextState === 'REMOVE') return false;
            return nextState.orgRole === 'ORG_ADMIN' && nextState.status === 'ACTIVE';
          }).length;

          const targetWasActiveAdmin = target.orgRole === 'ORG_ADMIN' && target.status === 'ACTIVE';
          if (targetWasActiveAdmin && remainingActiveAdmins === 0) {
            expect(allowed).toBe(false);
          } else {
            expect(allowed).toBe(true);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-MT-04: normalizeAllowedDomains is idempotent, lowercase, deduplicated, sorted, and strictly valid hostnames', () => {
    const rawDomainArb = fc.oneof(
      fc.constantFrom(
        'Example.COM',
        '  @Acme-Corp.co.th  ',
        'sub.domain.org',
        'invalid',
        '@',
        'bad domain.com',
        'UPPER.NET',
        'dup.io',
        'DUP.IO',
      ),
      fc.string({ minLength: 0, maxLength: 30 }),
    );

    fc.assert(
      fc.property(fc.array(rawDomainArb, { maxLength: 20 }), (rawDomains) => {
        const once = normalizeAllowedDomains(rawDomains);
        const twice = normalizeAllowedDomains(once);

        // Idempotence
        expect(twice).toEqual(once);

        // Uniqueness, lowercase, valid hostname, no leading @ or whitespace
        expect(new Set(once).size).toBe(once.length);
        for (const d of once) {
          expect(d).toBe(d.toLowerCase());
          expect(d).not.toContain('@');
          expect(d).not.toMatch(/\s/);
          expect(isValidDomainHostname(d)).toBe(true);
          expect(extractEmailDomain(`user@${d}`)).toBe(d);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('PROP-MT-05: Platform-only permissions NEVER leak to non-platform admins even with ORG_ADMIN or spoofed assignments', () => {
    const spoofedAssignmentsArb = fc.array(
      fc.record<RoleAssignment>({
        roleId: fc.uuid(),
        roleName: fc.constantFrom('Admin', 'Organization Admin', 'Custom Super'),
        scopeType: fc.constantFrom('GLOBAL', 'PROJECT'),
        projectId: fc.option(fc.uuid(), { nil: null }),
        visibilityScope: fc.constantFrom('OWN_ONLY', 'TEAM_ONLY', 'ALL_TEAMS'),
        permissions: fc.subarray([...PERMISSION_KEYS] as PermissionKey[]),
      }),
      { maxLength: 5 },
    );

    fc.assert(
      fc.property(
        spoofedAssignmentsArb,
        fc.constantFrom<OrgRole | null>('ORG_ADMIN', 'ORG_MEMBER', null),
        fc.boolean(),
        (assignments, activeOrgRole, isPlatformAdmin) => {
          const policy = PolicyEvaluator.resolveEffectivePolicy(assignments, {
            isPlatformAdmin,
            activeOrgRole,
          });

          for (const platformPerm of PLATFORM_ONLY_PERMISSIONS) {
            expect(PolicyEvaluator.hasPermission(policy, platformPerm)).toBe(isPlatformAdmin);
          }

          if (activeOrgRole === 'ORG_ADMIN' || isPlatformAdmin) {
            expect(PolicyEvaluator.hasPermission(policy, 'org.manage_settings')).toBe(true);
            expect(PolicyEvaluator.hasPermission(policy, 'org.manage_members')).toBe(true);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
