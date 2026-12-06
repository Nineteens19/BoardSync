import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLES, PolicyEvaluator } from '../src/index.js';

describe('PolicyEvaluator (Example-Based Tests)', () => {
  const memberRole = DEFAULT_ROLES.find((r) => r.name === 'Member')!;
  const pmRole = DEFAULT_ROLES.find((r) => r.name === 'Project Manager / Team Lead')!;

  it('denies all actions by default when user has no role assignments', () => {
    const policy = PolicyEvaluator.resolveEffectivePolicy([]);
    expect(PolicyEvaluator.hasPermission(policy, 'work_item.read', 'proj-1')).toBe(false);
    expect(
      PolicyEvaluator.canViewWorkItem(
        policy,
        { id: 'w1', projectId: 'proj-1', assigneeId: 'u1' },
        'u1',
      ),
    ).toBe(false);
  });

  it('enforces OWN_ONLY visibility while permitting read-only ancestor context', () => {
    const policy = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'r-custom',
        roleName: 'Strict Member',
        scopeType: 'PROJECT',
        projectId: 'proj-1',
        visibilityScope: 'OWN_ONLY',
        permissions: ['work_item.read', 'work_item.create_task', 'work_item.edit_own'],
      },
    ]);

    expect(
      PolicyEvaluator.canViewWorkItem(
        policy,
        { id: 't-own', projectId: 'proj-1', assigneeId: 'u1' },
        'u1',
      ),
    ).toBe(true);
    expect(
      PolicyEvaluator.canViewWorkItem(
        policy,
        { id: 'story-parent', projectId: 'proj-1', assigneeId: 'u2', isAncestorOfOwnWork: true },
        'u1',
      ),
    ).toBe(true);
    expect(
      PolicyEvaluator.canViewWorkItem(
        policy,
        { id: 't-other', projectId: 'proj-1', assigneeId: 'u2' },
        'u1',
      ),
    ).toBe(false);
  });

  it('prevents privilege escalation when PM invites a member with higher permissions', () => {
    const pmPolicy = PolicyEvaluator.resolveEffectivePolicy([
      {
        roleId: 'r-pm',
        roleName: pmRole.name,
        scopeType: 'PROJECT',
        projectId: 'proj-1',
        visibilityScope: pmRole.visibilityScope,
        permissions: pmRole.permissions,
      },
    ]);

    // PM can assign Member role
    expect(
      PolicyEvaluator.canAssignRole(
        pmPolicy,
        memberRole.permissions,
        memberRole.visibilityScope,
        'proj-1',
      ),
    ).toBe(true);

    // PM cannot assign Admin-level permissions or ALL_TEAMS visibility
    expect(
      PolicyEvaluator.canAssignRole(pmPolicy, ['admin.manage_roles'], 'TEAM_ONLY', 'proj-1'),
    ).toBe(false);
    expect(
      PolicyEvaluator.canAssignRole(pmPolicy, memberRole.permissions, 'ALL_TEAMS', 'proj-1'),
    ).toBe(false);
  });
});
