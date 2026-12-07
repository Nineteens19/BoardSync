export const PERMISSION_KEYS = [
  'project.read',
  'project.create',
  'project.manage',
  'project.delete',
  'project.invite_member',
  'project.manage_members',
  'work_item.read',
  'work_item.create_task',
  'work_item.create_story',
  'work_item.create_feature_epic',
  'work_item.edit_own',
  'work_item.edit_team',
  'work_item.move_own',
  'work_item.move_team',
  'work_item.delete_own',
  'work_item.delete_team',
  'work_item.reassign',
  'work_item.comment',
  'board.configure',
  'sprint.manage',
  'capacity.manage_own_days_off',
  'capacity.manage_team',
  'analytics.view_team',
  'analytics.view_portfolio',
  'admin.manage_users',
  'admin.manage_teams',
  'admin.manage_roles',
  'admin.view_audit_logs',
  'org.manage_settings',
  'org.manage_members',
  'platform.manage_organizations',
  'platform.view_audit_logs',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PLATFORM_ONLY_PERMISSIONS: ReadonlySet<PermissionKey> = new Set<PermissionKey>([
  'platform.manage_organizations',
  'platform.view_audit_logs',
]);

export const ORG_ADMIN_PERMISSIONS: readonly PermissionKey[] = PERMISSION_KEYS.filter(
  (p) => !PLATFORM_ONLY_PERMISSIONS.has(p),
);

export type OrgRole = 'ORG_ADMIN' | 'ORG_MEMBER';
export type OrganizationStatus = 'ACTIVE' | 'SUSPENDED';

export interface OrganizationSummaryDTO {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  orgRole: OrgRole | null;
}

export type VisibilityScope = 'NONE' | 'OWN_ONLY' | 'TEAM_ONLY' | 'ALL_TEAMS';

const VISIBILITY_RANK: Record<VisibilityScope, number> = {
  NONE: 0,
  OWN_ONLY: 1,
  TEAM_ONLY: 2,
  ALL_TEAMS: 3,
};

export interface RoleAssignment {
  roleId: string;
  roleName: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  projectId?: string;
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  permissions: readonly PermissionKey[];
}

export interface EffectivePolicy {
  isPlatformAdmin: boolean;
  isOrgAdmin: boolean;
  activeOrgRole: OrgRole | null;
  isGlobalAdmin: boolean;
  globalVisibilityScope: VisibilityScope;
  globalPermissions: ReadonlySet<PermissionKey>;
  projectPolicies: ReadonlyMap<
    string,
    {
      visibilityScope: VisibilityScope;
      permissions: ReadonlySet<PermissionKey>;
    }
  >;
}

export interface ResourceContext {
  projectId?: string;
  assigneeId?: string | null;
  ownPermission?: PermissionKey;
  teamPermission?: PermissionKey;
}

export interface WorkItemAccessMeta {
  id: string;
  projectId: string;
  assigneeId: string | null;
  isAncestorOfOwnWork?: boolean;
}

export const DEFAULT_ROLES: ReadonlyArray<{
  name: string;
  description: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  permissions: readonly PermissionKey[];
}> = [
  {
    name: 'Admin',
    description: 'Organization administrator with full governance and RBAC management inside the active organization.',
    scopeType: 'GLOBAL',
    visibilityScope: 'ALL_TEAMS',
    permissions: [...ORG_ADMIN_PERMISSIONS],
  },
  {
    name: 'Executive',
    description: 'Executive / Department Manager with cross-team overview and portfolio rollup.',
    scopeType: 'GLOBAL',
    visibilityScope: 'ALL_TEAMS',
    permissions: [
      'project.read',
      'work_item.read',
      'work_item.create_feature_epic',
      'work_item.comment',
      'analytics.view_team',
      'analytics.view_portfolio',
    ],
  },
  {
    name: 'Project Manager / Team Lead',
    description: 'Can create projects, invite members, plan sprints/capacity, and manage team boards.',
    scopeType: 'PROJECT',
    visibilityScope: 'TEAM_ONLY',
    permissions: [
      'project.read',
      'project.create',
      'project.manage',
      'project.invite_member',
      'project.manage_members',
      'work_item.read',
      'work_item.create_task',
      'work_item.create_story',
      'work_item.create_feature_epic',
      'work_item.edit_own',
      'work_item.edit_team',
      'work_item.move_own',
      'work_item.move_team',
      'work_item.delete_own',
      'work_item.delete_team',
      'work_item.reassign',
      'work_item.comment',
      'board.configure',
      'sprint.manage',
      'capacity.manage_own_days_off',
      'capacity.manage_team',
      'analytics.view_team',
    ],
  },
  {
    name: 'Member',
    description: 'Team contributor who can break down own tasks under stories and update own work.',
    scopeType: 'PROJECT',
    visibilityScope: 'TEAM_ONLY',
    permissions: [
      'project.read',
      'work_item.read',
      'work_item.create_task',
      'work_item.edit_own',
      'work_item.move_own',
      'work_item.delete_own',
      'work_item.comment',
      'capacity.manage_own_days_off',
    ],
  },
];

function maxVisibility(a: VisibilityScope, b: VisibilityScope): VisibilityScope {
  return VISIBILITY_RANK[a] >= VISIBILITY_RANK[b] ? a : b;
}

export function resolveEffectivePolicy(
  assignments: readonly RoleAssignment[],
  options: {
    isPlatformAdmin?: boolean;
    activeOrgRole?: OrgRole | null;
  } = {},
): EffectivePolicy {
  const isPlatformAdmin = options.isPlatformAdmin === true;
  const activeOrgRole: OrgRole | null = options.activeOrgRole ?? null;
  let isOrgAdmin = isPlatformAdmin || activeOrgRole === 'ORG_ADMIN';
  let isGlobalAdmin = isOrgAdmin;
  let globalVisibilityScope: VisibilityScope = isOrgAdmin ? 'ALL_TEAMS' : 'NONE';
  const globalPermissions = new Set<PermissionKey>();
  const projectPolicies = new Map<
    string,
    { visibilityScope: VisibilityScope; permissions: Set<PermissionKey> }
  >();

  if (isOrgAdmin) {
    for (const perm of ORG_ADMIN_PERMISSIONS) {
      globalPermissions.add(perm);
    }
  }
  if (isPlatformAdmin) {
    for (const perm of PLATFORM_ONLY_PERMISSIONS) {
      globalPermissions.add(perm);
    }
  }

  for (const assignment of assignments) {
    if (assignment.scopeType === 'GLOBAL') {
      if (assignment.roleName === 'Admin' || assignment.permissions.includes('admin.manage_roles')) {
        isGlobalAdmin = true;
        isOrgAdmin = true;
      }
      globalVisibilityScope = maxVisibility(globalVisibilityScope, assignment.visibilityScope);
      for (const perm of assignment.permissions) {
        if (PLATFORM_ONLY_PERMISSIONS.has(perm) && !isPlatformAdmin) {
          continue;
        }
        globalPermissions.add(perm);
      }
      continue;
    }

    if (!assignment.projectId) {
      continue;
    }

    const existing = projectPolicies.get(assignment.projectId) ?? {
      visibilityScope: 'NONE' as VisibilityScope,
      permissions: new Set<PermissionKey>(),
    };

    existing.visibilityScope = maxVisibility(existing.visibilityScope, assignment.visibilityScope);
    for (const perm of assignment.permissions) {
      if (PLATFORM_ONLY_PERMISSIONS.has(perm) && !isPlatformAdmin) {
        continue;
      }
      existing.permissions.add(perm);
    }
    projectPolicies.set(assignment.projectId, existing);
  }

  return {
    isPlatformAdmin,
    isOrgAdmin,
    activeOrgRole,
    isGlobalAdmin,
    globalVisibilityScope,
    globalPermissions,
    projectPolicies,
  };
}

export function getEffectiveVisibilityForProject(
  policy: EffectivePolicy,
  projectId: string,
): VisibilityScope {
  if (policy.isGlobalAdmin || policy.globalVisibilityScope === 'ALL_TEAMS') {
    return 'ALL_TEAMS';
  }
  const projectPolicy = policy.projectPolicies.get(projectId);
  if (!projectPolicy) {
    return 'NONE';
  }
  return maxVisibility(policy.globalVisibilityScope, projectPolicy.visibilityScope);
}

export function hasPermission(
  policy: EffectivePolicy,
  permission: PermissionKey,
  projectId?: string,
): boolean {
  if (PLATFORM_ONLY_PERMISSIONS.has(permission)) {
    return policy.isPlatformAdmin === true;
  }
  if (policy.isGlobalAdmin || policy.globalPermissions.has(permission)) {
    return true;
  }
  if (!projectId) {
    return false;
  }
  const projectPolicy = policy.projectPolicies.get(projectId);
  return projectPolicy ? projectPolicy.permissions.has(permission) : false;
}

export function canPerform(
  policy: EffectivePolicy,
  action: PermissionKey,
  context: ResourceContext,
  actorUserId?: string,
): boolean {
  // Deny-by-default: check explicit action or own-vs-team pair
  if (hasPermission(policy, action, context.projectId)) {
    return true;
  }

  if (context.teamPermission && hasPermission(policy, context.teamPermission, context.projectId)) {
    return true;
  }

  if (
    context.ownPermission &&
    actorUserId !== undefined &&
    context.assigneeId === actorUserId &&
    hasPermission(policy, context.ownPermission, context.projectId)
  ) {
    return true;
  }

  return false;
}

export function canViewWorkItem(
  policy: EffectivePolicy,
  item: WorkItemAccessMeta,
  viewerId: string,
): boolean {
  const scope = getEffectiveVisibilityForProject(policy, item.projectId);
  if (scope === 'NONE') {
    return false;
  }
  if (scope === 'ALL_TEAMS') {
    return true;
  }
  const isMember = policy.projectPolicies.has(item.projectId);
  if (!isMember) {
    return false;
  }
  if (scope === 'TEAM_ONLY') {
    return true;
  }
  // OWN_ONLY: own assigned work or read-only ancestor hierarchy title
  return item.assigneeId === viewerId || item.isAncestorOfOwnWork === true;
}

/**
 * Prevents Privilege Escalation (SECURITY-06):
 * A non-admin inviter can only assign a target role whose permissions and visibility
 * are a subset of the inviter's own effective permissions in that project.
 */
export function canAssignRole(
  actorPolicy: EffectivePolicy,
  targetRolePermissions: readonly PermissionKey[],
  targetVisibilityScope: Exclude<VisibilityScope, 'NONE'>,
  projectId: string,
): boolean {
  if (!hasPermission(actorPolicy, 'project.invite_member', projectId)) {
    return false;
  }
  if (actorPolicy.isGlobalAdmin) {
    return true;
  }

  const actorVisibility = getEffectiveVisibilityForProject(actorPolicy, projectId);
  if (VISIBILITY_RANK[targetVisibilityScope] > VISIBILITY_RANK[actorVisibility]) {
    return false;
  }

  for (const perm of targetRolePermissions) {
    if (!hasPermission(actorPolicy, perm, projectId)) {
      return false;
    }
  }
  return true;
}

export const PolicyEvaluator = {
  PERMISSION_KEYS,
  DEFAULT_ROLES,
  resolveEffectivePolicy,
  getEffectiveVisibilityForProject,
  hasPermission,
  canPerform,
  canViewWorkItem,
  canAssignRole,
};
