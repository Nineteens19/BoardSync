import type { OrgRole } from '../rbac/index.js';

export const DEFAULT_ORGANIZATION_ID = '00000000-0000-4000-8000-000000000100';
export const DEFAULT_ORGANIZATION_SLUG = 'default';

const DOMAIN_HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * PROP-MT-01: Strict tenant scope check.
 * Returns true ONLY when both IDs are non-empty and strictly identical.
 */
export function isResourceInActiveOrg(
  actorActiveOrgId: string | null | undefined,
  resourceOrgId: string | null | undefined,
): boolean {
  if (!actorActiveOrgId || !resourceOrgId) {
    return false;
  }
  return actorActiveOrgId === resourceOrgId;
}

/**
 * PROP-MT-02: Strict quota boundary check.
 * Allows adding 1 more resource ONLY when currentCount < quota (and quota >= 1).
 */
export function canAddResourceWithinQuota(currentCount: number, quota: number): boolean {
  if (!Number.isFinite(currentCount) || !Number.isFinite(quota)) {
    return false;
  }
  if (quota < 1 || currentCount < 0) {
    return false;
  }
  return currentCount < quota;
}

export interface OrgAdminMemberSnapshot {
  userId: string;
  orgRole: OrgRole;
  status: 'ACTIVE' | 'SUSPENDED';
}

/**
 * PROP-MT-03: Last Active ORG_ADMIN protection.
 * Prevents demoting, suspending, or removing the final ACTIVE ORG_ADMIN of an organization.
 */
export function canModifyOrgAdminMembership(
  members: readonly OrgAdminMemberSnapshot[],
  targetUserId: string,
  nextState: { orgRole: OrgRole; status: 'ACTIVE' | 'SUSPENDED' } | 'REMOVE',
): boolean {
  const target = members.find((m) => m.userId === targetUserId);
  if (!target) {
    return false;
  }
  const wasActiveAdmin = target.orgRole === 'ORG_ADMIN' && target.status === 'ACTIVE';
  if (!wasActiveAdmin) {
    return true;
  }
  const remainsActiveAdmin =
    nextState !== 'REMOVE' && nextState.orgRole === 'ORG_ADMIN' && nextState.status === 'ACTIVE';
  if (remainsActiveAdmin) {
    return true;
  }
  const activeAdminsCount = members.filter(
    (m) => m.orgRole === 'ORG_ADMIN' && m.status === 'ACTIVE',
  ).length;
  return activeAdminsCount > 1;
}

export function isValidDomainHostname(domain: string): boolean {
  const cleaned = domain.trim().toLowerCase().replace(/^@+/, '');
  return cleaned.length >= 3 && cleaned.length <= 253 && DOMAIN_HOSTNAME_REGEX.test(cleaned);
}

/**
 * PROP-MT-04: Idempotent, lowercase, deduplicated allowed-domain normalization.
 */
export function normalizeAllowedDomains(domains: readonly string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of domains) {
    const cleaned = raw.trim().toLowerCase().replace(/^@+/, '');
    if (!isValidDomainHostname(cleaned) || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    normalized.push(cleaned);
  }
  return normalized.sort();
}

export function extractEmailDomain(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) {
    return null;
  }
  const domain = trimmed.slice(atIdx + 1);
  return isValidDomainHostname(domain) ? domain : null;
}

export const TenantRules = {
  DEFAULT_ORGANIZATION_ID,
  DEFAULT_ORGANIZATION_SLUG,
  isResourceInActiveOrg,
  canAddResourceWithinQuota,
  canModifyOrgAdminMembership,
  isValidDomainHostname,
  normalizeAllowedDomains,
  extractEmailDomain,
};
