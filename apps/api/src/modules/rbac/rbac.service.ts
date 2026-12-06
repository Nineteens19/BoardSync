import {
  PolicyEvaluator,
  type EffectivePolicy,
  type PermissionKey,
  type RoleAssignment,
  type VisibilityScope,
} from '@boardsync/shared';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  auditLogs,
  projectMembers,
  rolePermissions,
  roles,
  teamMembers,
  userGlobalRoles,
  users,
} from '../../db/schema.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';

export interface RoleWithPermissionsDTO {
  id: string;
  name: string;
  description: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  isSystem: boolean;
  permissions: PermissionKey[];
  assignedMemberCount: number;
}

export interface CreateCustomRoleInput {
  name: string;
  description: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  permissions: PermissionKey[];
}

export class RbacService {
  constructor(
    private readonly db: Database,
    private readonly auditService: AuditService,
  ) {}

  async getUserEffectivePolicy(userId: string): Promise<{
    policy: EffectivePolicy;
    assignments: RoleAssignment[];
  }> {
    const [globalRows, projectRows] = await Promise.all([
      this.db
        .select({
          roleId: roles.id,
          roleName: roles.name,
          scopeType: roles.scopeType,
          visibilityScope: roles.visibilityScope,
        })
        .from(userGlobalRoles)
        .innerJoin(roles, eq(userGlobalRoles.roleId, roles.id))
        .where(eq(userGlobalRoles.userId, userId)),
      this.db
        .select({
          projectId: projectMembers.projectId,
          roleId: roles.id,
          roleName: roles.name,
          scopeType: roles.scopeType,
          visibilityScope: roles.visibilityScope,
        })
        .from(projectMembers)
        .innerJoin(roles, eq(projectMembers.roleId, roles.id))
        .where(eq(projectMembers.userId, userId)),
    ]);

    const roleIds = Array.from(
      new Set([...globalRows.map((r) => r.roleId), ...projectRows.map((r) => r.roleId)]),
    );

    const permsByRole = new Map<string, PermissionKey[]>();
    if (roleIds.length > 0) {
      const permRows = await this.db
        .select({
          roleId: rolePermissions.roleId,
          permissionKey: rolePermissions.permissionKey,
        })
        .from(rolePermissions)
        .where(inArray(rolePermissions.roleId, roleIds));

      for (const row of permRows) {
        const list = permsByRole.get(row.roleId) ?? [];
        list.push(row.permissionKey as PermissionKey);
        permsByRole.set(row.roleId, list);
      }
    }

    const assignments: RoleAssignment[] = [
      ...globalRows.map((r) => ({
        roleId: r.roleId,
        roleName: r.roleName,
        scopeType: 'GLOBAL' as const,
        visibilityScope: r.visibilityScope as Exclude<VisibilityScope, 'NONE'>,
        permissions: permsByRole.get(r.roleId) ?? [],
      })),
      ...projectRows.map((r) => ({
        roleId: r.roleId,
        roleName: r.roleName,
        scopeType: 'PROJECT' as const,
        projectId: r.projectId,
        visibilityScope: r.visibilityScope as Exclude<VisibilityScope, 'NONE'>,
        permissions: permsByRole.get(r.roleId) ?? [],
      })),
    ];

    return {
      policy: PolicyEvaluator.resolveEffectivePolicy(assignments),
      assignments,
    };
  }

  async listRoles(): Promise<RoleWithPermissionsDTO[]> {
    const allRoles = await this.db.select().from(roles).orderBy(roles.isSystem, roles.name);
    if (allRoles.length === 0) return [];

    const allPerms = await this.db.select().from(rolePermissions);
    const permsMap = new Map<string, PermissionKey[]>();
    for (const p of allPerms) {
      const arr = permsMap.get(p.roleId) ?? [];
      arr.push(p.permissionKey as PermissionKey);
      permsMap.set(p.roleId, arr);
    }

    const [globalCounts, projectCounts, teamCounts] = await Promise.all([
      this.db
        .select({ roleId: userGlobalRoles.roleId, cnt: sql<number>`count(*)::int` })
        .from(userGlobalRoles)
        .groupBy(userGlobalRoles.roleId),
      this.db
        .select({ roleId: projectMembers.roleId, cnt: sql<number>`count(*)::int` })
        .from(projectMembers)
        .groupBy(projectMembers.roleId),
      this.db
        .select({ roleId: teamMembers.roleId, cnt: sql<number>`count(*)::int` })
        .from(teamMembers)
        .groupBy(teamMembers.roleId),
    ]);

    const countMap = new Map<string, number>();
    for (const row of [...globalCounts, ...projectCounts, ...teamCounts]) {
      countMap.set(row.roleId, (countMap.get(row.roleId) ?? 0) + row.cnt);
    }

    return allRoles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      scopeType: r.scopeType as 'GLOBAL' | 'PROJECT',
      visibilityScope: r.visibilityScope as Exclude<VisibilityScope, 'NONE'>,
      isSystem: r.isSystem,
      permissions: permsMap.get(r.id) ?? [],
      assignedMemberCount: countMap.get(r.id) ?? 0,
    }));
  }

  async getRoleWithPermissions(roleId: string): Promise<RoleWithPermissionsDTO | null> {
    const [role] = await this.db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) return null;
    const perms = await this.db
      .select({ permissionKey: rolePermissions.permissionKey })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, roleId));
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      scopeType: role.scopeType as 'GLOBAL' | 'PROJECT',
      visibilityScope: role.visibilityScope as Exclude<VisibilityScope, 'NONE'>,
      isSystem: role.isSystem,
      permissions: perms.map((p) => p.permissionKey as PermissionKey),
      assignedMemberCount: 0,
    };
  }

  async createCustomRole(
    actorId: string,
    input: CreateCustomRoleInput,
    correlationId: string,
    ipAddress: string,
  ): Promise<RoleWithPermissionsDTO> {
    const uniquePerms = Array.from(new Set(input.permissions));
    const [existing] = await this.db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, input.name))
      .limit(1);

    if (existing) {
      throw conflict('DUPLICATE_KEY', `Role name "${input.name}" already exists.`);
    }

    const created = await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(roles)
        .values({
          name: input.name,
          description: input.description,
          scopeType: input.scopeType,
          visibilityScope: input.visibilityScope,
          isSystem: false,
        })
        .returning();

      if (uniquePerms.length > 0) {
        await tx.insert(rolePermissions).values(
          uniquePerms.map((permissionKey) => ({
            roleId: inserted!.id,
            permissionKey,
          })),
        );
      }

      return inserted!;
    });

    await this.auditService.record({
      actorId,
      eventCategory: 'RBAC',
      action: 'ROLE_CREATED',
      resourceType: 'role',
      resourceId: created.id,
      correlationId,
      ipAddress,
      afterState: {
        name: created.name,
        scopeType: created.scopeType,
        visibilityScope: created.visibilityScope,
        permissions: uniquePerms,
      },
      severity: 'ALERT',
    });

    return {
      id: created.id,
      name: created.name,
      description: created.description,
      scopeType: created.scopeType as 'GLOBAL' | 'PROJECT',
      visibilityScope: created.visibilityScope as Exclude<VisibilityScope, 'NONE'>,
      isSystem: false,
      permissions: uniquePerms,
      assignedMemberCount: 0,
    };
  }

  async updateCustomRole(
    actorId: string,
    roleId: string,
    input: Partial<CreateCustomRoleInput>,
    correlationId: string,
    ipAddress: string,
  ): Promise<RoleWithPermissionsDTO> {
    const existing = await this.getRoleWithPermissions(roleId);
    if (!existing) {
      throw notFound('Role not found.');
    }

    if (existing.name === 'Admin' && input.permissions && !input.permissions.includes('admin.manage_roles')) {
      throw badRequest('VALIDATION_ERROR', 'Admin role must retain admin.manage_roles permission.');
    }

    const nextName = existing.isSystem ? existing.name : (input.name ?? existing.name);
    const nextDescription = input.description ?? existing.description;
    const nextVisibility = input.visibilityScope ?? existing.visibilityScope;
    const nextPerms = input.permissions ? Array.from(new Set(input.permissions)) : existing.permissions;

    await this.db.transaction(async (tx) => {
      await tx
        .update(roles)
        .set({
          name: nextName,
          description: nextDescription,
          visibilityScope: nextVisibility,
          updatedAt: new Date(),
        })
        .where(eq(roles.id, roleId));

      if (input.permissions) {
        await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
        if (nextPerms.length > 0) {
          await tx.insert(rolePermissions).values(
            nextPerms.map((permissionKey) => ({
              roleId,
              permissionKey,
            })),
          );
        }
      }
    });

    await this.auditService.record({
      actorId,
      eventCategory: 'RBAC',
      action: 'ROLE_PERMISSION_CHANGED',
      resourceType: 'role',
      resourceId: roleId,
      correlationId,
      ipAddress,
      beforeState: {
        name: existing.name,
        visibilityScope: existing.visibilityScope,
        permissions: existing.permissions,
      },
      afterState: {
        name: nextName,
        visibilityScope: nextVisibility,
        permissions: nextPerms,
      },
      severity: 'ALERT',
    });

    return {
      ...existing,
      name: nextName,
      description: nextDescription,
      visibilityScope: nextVisibility,
      permissions: nextPerms,
    };
  }

  async deleteCustomRole(
    actorId: string,
    roleId: string,
    correlationId: string,
    ipAddress: string,
  ): Promise<void> {
    const existing = await this.getRoleWithPermissions(roleId);
    if (!existing) {
      throw notFound('Role not found.');
    }
    if (existing.isSystem) {
      throw badRequest('VALIDATION_ERROR', 'System built-in roles cannot be deleted.');
    }

    const [globalRef, projRef, teamRef] = await Promise.all([
      this.db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(userGlobalRoles)
        .where(eq(userGlobalRoles.roleId, roleId)),
      this.db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(projectMembers)
        .where(eq(projectMembers.roleId, roleId)),
      this.db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(teamMembers)
        .where(eq(teamMembers.roleId, roleId)),
    ]);

    const totalRefs =
      (globalRef[0]?.cnt ?? 0) + (projRef[0]?.cnt ?? 0) + (teamRef[0]?.cnt ?? 0);
    if (totalRefs > 0) {
      throw conflict(
        'DUPLICATE_KEY',
        'Role is currently assigned to one or more members and cannot be deleted.',
      );
    }

    await this.db.delete(roles).where(eq(roles.id, roleId));

    await this.auditService.record({
      actorId,
      eventCategory: 'RBAC',
      action: 'ROLE_DELETED',
      resourceType: 'role',
      resourceId: roleId,
      correlationId,
      ipAddress,
      beforeState: { name: existing.name, permissions: existing.permissions },
      severity: 'ALERT',
    });
  }

  async countActiveGlobalAdmins(): Promise<number> {
    const [row] = await this.db
      .select({ cnt: sql<number>`count(distinct ${users.id})::int` })
      .from(userGlobalRoles)
      .innerJoin(roles, eq(userGlobalRoles.roleId, roles.id))
      .innerJoin(users, eq(userGlobalRoles.userId, users.id))
      .where(and(eq(roles.name, 'Admin'), eq(users.isActive, true), isNull(users.deletedAt)));
    return row?.cnt ?? 0;
  }

  async listAuditLogs(limit = 100) {
    const rows = await this.db
      .select({
        id: auditLogs.id,
        actorId: auditLogs.actorId,
        actorName: users.displayName,
        actorEmail: users.email,
        eventCategory: auditLogs.eventCategory,
        action: auditLogs.action,
        resourceType: auditLogs.resourceType,
        resourceId: auditLogs.resourceId,
        correlationId: auditLogs.correlationId,
        ipAddress: auditLogs.ipAddress,
        beforeState: auditLogs.beforeState,
        afterState: auditLogs.afterState,
        severity: auditLogs.severity,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(Math.min(Math.max(limit, 1), 250));

    return rows.map((r) => ({
      ...r,
      actorName: r.actorName ?? 'ระบบ (System)',
      actorEmail: r.actorEmail ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
