import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  PERMISSION_KEYS,
  PolicyEvaluator,
  type PermissionKey,
  type RoleAssignment,
} from '../src/index.js';
import {
  arbPermissionSubset,
  arbRoleAssignment,
  arbUuid,
  arbVisibilityScope,
} from './generators/domain-arbitraries.js';
import { assertProperty } from './helpers/pbt-config.js';

describe('PolicyEvaluator (Property-Based Tests)', () => {
  it('PROP-RBAC-01: empty role assignments always deny every permission and work item', () => {
    assertProperty(
      fc.property(
        fc.constantFrom(...PERMISSION_KEYS),
        arbUuid,
        arbUuid,
        arbUuid,
        (perm, projectId, itemId, userId) => {
          const empty = PolicyEvaluator.resolveEffectivePolicy([]);
          return (
            !PolicyEvaluator.canPerform(empty, perm, { projectId }, userId) &&
            !PolicyEvaluator.canViewWorkItem(empty, { id: itemId, projectId, assigneeId: userId }, userId)
          );
        },
      ),
    );
  });

  it('PROP-RBAC-02: visibility scope containment OWN_ONLY <= TEAM_ONLY <= ALL_TEAMS holds', () => {
    assertProperty(
      fc.property(arbUuid, arbUuid, arbUuid, fc.boolean(), (projectId, viewerId, assigneeId, isAnc) => {
        const makePolicy = (scope: 'OWN_ONLY' | 'TEAM_ONLY' | 'ALL_TEAMS') =>
          PolicyEvaluator.resolveEffectivePolicy([
            {
              roleId: 'r1',
              roleName: 'Custom',
              scopeType: 'PROJECT',
              projectId,
              visibilityScope: scope,
              permissions: ['work_item.read'],
            },
          ]);

        const item = { id: 'wi-1', projectId, assigneeId, isAncestorOfOwnWork: isAnc };
        const canOwn = PolicyEvaluator.canViewWorkItem(makePolicy('OWN_ONLY'), item, viewerId);
        const canTeam = PolicyEvaluator.canViewWorkItem(makePolicy('TEAM_ONLY'), item, viewerId);
        const canAll = PolicyEvaluator.canViewWorkItem(makePolicy('ALL_TEAMS'), item, viewerId);

        return (!canOwn || canTeam) && (!canTeam || canAll);
      }),
    );
  });

  it('PROP-RBAC-03: non-admin actor can never assign a role containing permissions they lack', () => {
    assertProperty(
      fc.property(
        arbUuid,
        arbPermissionSubset,
        arbPermissionSubset,
        arbVisibilityScope,
        arbVisibilityScope,
        (projectId, actorPerms, targetPerms, actorVis, targetVis) => {
          const actorSet = new Set<PermissionKey>(['project.invite_member', ...actorPerms]);
          const actorPolicy = PolicyEvaluator.resolveEffectivePolicy([
            {
              roleId: 'r-actor',
              roleName: 'PM Custom',
              scopeType: 'PROJECT',
              projectId,
              visibilityScope: actorVis,
              permissions: Array.from(actorSet),
            },
          ]);

          const hasExtraPerm = targetPerms.some((p) => !actorSet.has(p));
          const allowed = PolicyEvaluator.canAssignRole(
            actorPolicy,
            targetPerms,
            targetVis,
            projectId,
          );
          return !hasExtraPerm || !allowed;
        },
      ),
    );
  });

  it('PROP-RBAC-04: resolveEffectivePolicy is idempotent under duplicated role assignments', () => {
    assertProperty(
      fc.property(
        arbUuid.chain((pid) => fc.array(arbRoleAssignment(pid), { minLength: 0, maxLength: 5 })),
        (assignments: RoleAssignment[]) => {
          const once = PolicyEvaluator.resolveEffectivePolicy(assignments);
          const twice = PolicyEvaluator.resolveEffectivePolicy([...assignments, ...assignments]);

          if (once.globalVisibilityScope !== twice.globalVisibilityScope) return false;
          if (once.projectPolicies.size !== twice.projectPolicies.size) return false;
          for (const [pid, p1] of once.projectPolicies.entries()) {
            const p2 = twice.projectPolicies.get(pid);
            if (!p2 || p1.visibilityScope !== p2.visibilityScope) return false;
            if (p1.permissions.size !== p2.permissions.size) return false;
          }
          return true;
        },
      ),
    );
  });
});
