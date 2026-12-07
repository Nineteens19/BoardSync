import {
  DEFAULT_ORGANIZATION_ID,
  PolicyEvaluator,
  canAddResourceWithinQuota,
  canModifyOrgAdminMembership,
  isResourceInActiveOrg,
  type EffectivePolicy,
} from '@boardsync/shared';
import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  boardColumns,
  organizationMembers,
  organizations,
  projectInvitations,
  projectMembers,
  projects,
  roles,
  swimlanes,
  teamMembers,
  teams,
  userGlobalRoles,
  users,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { hashPassword } from '../auth/crypto.js';
import { validatePasswordStrength } from '../auth/password-policy.js';
import type { RbacService } from '../rbac/rbac.service.js';
import { evaluateInvitationTransition, type InvitationStatus } from './invitation-rules.js';

export class ProjectsService {
  constructor(
    private readonly db: Database,
    private readonly authService: AuthService,
    private readonly rbacService: RbacService,
    private readonly auditService: AuditService,
  ) {}

  private async assertTeamInOrg(
    teamId: string,
    organizationId: string,
    actorId?: string,
    correlationId = 'tenant-check',
    ipAddress = '0.0.0.0',
  ) {
    const [existing] = await this.db
      .select()
      .from(teams)
      .where(and(eq(teams.id, teamId), isNull(teams.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Team not found.');
    }

    if (
      existing.organizationId &&
      !isResourceInActiveOrg(organizationId, existing.organizationId)
    ) {
      await this.auditService.record({
        actorId: actorId ?? null,
        organizationId,
        eventCategory: 'SECURITY',
        action: 'CROSS_TENANT_ACCESS_DENIED',
        resourceType: 'team',
        resourceId: teamId,
        correlationId,
        ipAddress,
        afterState: { targetOrganizationId: existing.organizationId },
        severity: 'ALERT',
      });
      throw forbidden('FORBIDDEN', 'Cross-tenant access denied.');
    }

    return existing;
  }

  private async assertProjectInOrg(
    projectId: string,
    organizationId: string,
    actorId?: string,
    correlationId = 'tenant-check',
    ipAddress = '0.0.0.0',
  ) {
    const [existing] = await this.db
      .select({
        id: projects.id,
        organizationId: projects.organizationId,
        projectKey: projects.projectKey,
        name: projects.name,
        teamId: projects.teamId,
      })
      .from(projects)
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Project not found.');
    }

    if (
      existing.organizationId &&
      !isResourceInActiveOrg(organizationId, existing.organizationId)
    ) {
      await this.auditService.record({
        actorId: actorId ?? null,
        organizationId,
        eventCategory: 'SECURITY',
        action: 'CROSS_TENANT_ACCESS_DENIED',
        resourceType: 'project',
        resourceId: projectId,
        correlationId,
        ipAddress,
        afterState: { targetOrganizationId: existing.organizationId },
        severity: 'ALERT',
      });
      throw forbidden('FORBIDDEN', 'Cross-tenant access denied.');
    }

    return existing;
  }

  private async assertUserInOrg(
    targetUserId: string,
    organizationId: string,
    actorId: string,
    correlationId: string,
    ipAddress: string,
    requireActive = false,
  ) {
    const [membership] = await this.db
      .select({
        userId: organizationMembers.userId,
        orgRole: organizationMembers.orgRole,
        status: organizationMembers.status,
      })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.userId, targetUserId),
        ),
      )
      .limit(1);

    if (!membership || (requireActive && membership.status !== 'ACTIVE')) {
      await this.auditService.record({
        actorId,
        organizationId,
        eventCategory: 'SECURITY',
        action: 'CROSS_TENANT_ACCESS_DENIED',
        resourceType: 'user',
        resourceId: targetUserId,
        correlationId,
        ipAddress,
        afterState: { reason: 'USER_NOT_IN_ACTIVE_ORG' },
        severity: 'ALERT',
      });
      throw forbidden('FORBIDDEN', 'User does not belong to the active organization.');
    }

    return membership;
  }

  // ---- Admin User Management (US-03, US-29) ----
  async listUsers(organizationId: string = DEFAULT_ORGANIZATION_ID) {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        locale: users.locale,
        defaultDailyHours: users.defaultDailyHours,
        isActive: users.isActive,
        mfaEnabled: users.mfaEnabled,
        createdAt: users.createdAt,
        orgRole: organizationMembers.orgRole,
        orgMemberStatus: organizationMembers.status,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          isNull(users.deletedAt),
        ),
      )
      .orderBy(desc(users.createdAt));

    return rows.map((u) => ({
      ...u,
      defaultDailyHours: Number(u.defaultDailyHours),
    }));
  }

  async searchUserDirectory(query: string, organizationId: string = DEFAULT_ORGANIZATION_ID) {
    const q = query.trim();
    const baseWhere = and(
      eq(organizationMembers.organizationId, organizationId),
      eq(organizationMembers.status, 'ACTIVE'),
      eq(users.isActive, true),
      isNull(users.deletedAt),
    );
    const whereClause =
      q.length > 0
        ? and(baseWhere, or(ilike(users.displayName, `%${q}%`), ilike(users.email, `%${q}%`)))
        : baseWhere;

    return this.db
      .select({
        id: users.id,
        displayName: users.displayName,
        email: users.email,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(whereClause)
      .orderBy(users.displayName)
      .limit(20);
  }

  async createUser(
    actorId: string,
    input: {
      email: string;
      password: string;
      displayName: string;
      locale?: 'th' | 'en';
      defaultDailyHours?: number;
      globalRoleId?: string;
    },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const strength = validatePasswordStrength(input.password);
    if (!strength.valid) {
      throw badRequest('VALIDATION_ERROR', strength.reason);
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, isNull(users.deletedAt)))
      .limit(1);

    if (existing) {
      throw conflict('DUPLICATE_KEY', 'Email is already registered.');
    }

    const passwordHash = await hashPassword(input.password);

    const created = await this.db.transaction(async (tx) => {
      // Atomic Org User Quota Check (BR-MT-04, PROP-MT-03)
      const [org] = await tx
        .select({ id: organizations.id, maxUsers: organizations.maxUsers })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for('update')
        .limit(1);

      if (org) {
        const [countRow] = await tx
          .select({ count: sql<number>`COUNT(*)::int` })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.status, 'ACTIVE'),
            ),
          );
        const currentUsers = Number(countRow?.count ?? 0);
        if (!canAddResourceWithinQuota(currentUsers, org.maxUsers)) {
          throw conflict(
            'QUOTA_EXCEEDED',
            `Organization user quota reached (${currentUsers}/${org.maxUsers}).`,
          );
        }
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash,
          displayName: input.displayName.trim(),
          locale: input.locale ?? 'th',
          defaultDailyHours: (input.defaultDailyHours ?? 8).toFixed(2),
          isActive: true,
        })
        .returning();

      await tx.insert(organizationMembers).values({
        organizationId,
        userId: inserted!.id,
        orgRole: 'ORG_MEMBER',
        status: 'ACTIVE',
      });

      if (input.globalRoleId) {
        await tx.insert(userGlobalRoles).values({
          userId: inserted!.id,
          roleId: input.globalRoleId,
          assignedBy: actorId,
        });
      }

      return inserted!;
    });

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'SECURITY',
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: created.id,
      correlationId,
      ipAddress,
      afterState: { email: created.email, displayName: created.displayName, organizationId },
      severity: 'INFO',
    });

    return {
      id: created.id,
      email: created.email,
      displayName: created.displayName,
      locale: created.locale,
      defaultDailyHours: Number(created.defaultDailyHours),
      isActive: created.isActive,
      mfaEnabled: created.mfaEnabled,
    };
  }

  async updateUserStatus(
    actorId: string,
    targetUserId: string,
    isActive: boolean,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    const membership = await this.assertUserInOrg(
      targetUserId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
    );

    if (!isActive) {
      if (membership.orgRole === 'ORG_ADMIN' && membership.status === 'ACTIVE') {
        const orgMemberRows = await this.db
          .select({
            userId: organizationMembers.userId,
            orgRole: organizationMembers.orgRole,
            status: organizationMembers.status,
          })
          .from(organizationMembers)
          .innerJoin(users, eq(organizationMembers.userId, users.id))
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(users.isActive, true),
              isNull(users.deletedAt),
            ),
          );
        const allowed = canModifyOrgAdminMembership(
          orgMemberRows.map((m) => ({
            userId: m.userId,
            orgRole: m.orgRole as 'ORG_ADMIN' | 'ORG_MEMBER',
            status: m.status as 'ACTIVE' | 'SUSPENDED',
          })),
          targetUserId,
          { orgRole: 'ORG_ADMIN', status: 'SUSPENDED' },
        );
        if (!allowed) {
          throw badRequest(
            'LAST_ORG_ADMIN_PROTECTED',
            'Cannot deactivate the last remaining active Organization Admin.',
          );
        }
      }

      const { policy } = await this.rbacService.getUserEffectivePolicy(targetUserId, {
        organizationId,
      });
      if (policy.isGlobalAdmin) {
        const activeAdmins = await this.rbacService.countActiveGlobalAdmins();
        if (activeAdmins <= 1) {
          throw badRequest(
            'VALIDATION_ERROR',
            'Cannot deactivate the last remaining active Admin account.',
          );
        }
      }
    }

    const [updated] = await this.db
      .update(users)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(users.id, targetUserId), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!updated) throw notFound('User not found.');

    if (!isActive) {
      await this.authService.revokeAllUserSessions(targetUserId);
    }

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'SECURITY',
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      resourceType: 'user',
      resourceId: targetUserId,
      correlationId,
      ipAddress,
      afterState: { isActive },
      severity: 'ALERT',
    });
  }

  async adminResetUserPassword(
    actorId: string,
    targetUserId: string,
    newPassword: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    await this.assertUserInOrg(targetUserId, organizationId, actorId, correlationId, ipAddress);

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      throw badRequest('VALIDATION_ERROR', strength.reason);
    }

    const passwordHash = await hashPassword(newPassword);
    const [updated] = await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(and(eq(users.id, targetUserId), isNull(users.deletedAt)))
      .returning({ id: users.id, email: users.email });

    if (!updated) {
      throw notFound('User not found.');
    }

    // Revoke existing sessions so target user signs in with the new password
    await this.authService.revokeAllUserSessions(targetUserId);

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'SECURITY',
      action: 'ADMIN_PASSWORD_RESET',
      resourceType: 'user',
      resourceId: targetUserId,
      correlationId,
      ipAddress,
      afterState: { targetEmail: updated.email, resetByAdmin: true },
      severity: 'ALERT',
    });
  }

  // ---- Multi-Team Management (US-05, US-30) ----
  async listTeams(
    userId: string,
    policy: EffectivePolicy,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const baseTeams =
      policy.isGlobalAdmin || policy.isOrgAdmin || policy.globalVisibilityScope === 'ALL_TEAMS'
        ? await this.db
            .select()
            .from(teams)
            .where(and(eq(teams.organizationId, organizationId), isNull(teams.deletedAt)))
            .orderBy(teams.name)
        : await this.db
            .select({
              id: teams.id,
              organizationId: teams.organizationId,
              name: teams.name,
              description: teams.description,
              createdBy: teams.createdBy,
              createdAt: teams.createdAt,
              updatedAt: teams.updatedAt,
              deletedAt: teams.deletedAt,
            })
            .from(teams)
            .innerJoin(teamMembers, eq(teams.id, teamMembers.teamId))
            .where(
              and(
                eq(teams.organizationId, organizationId),
                eq(teamMembers.userId, userId),
                isNull(teams.deletedAt),
              ),
            )
            .orderBy(teams.name);

    const [memberCounts, projectCounts] = await Promise.all([
      this.db
        .select({
          teamId: teamMembers.teamId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(teamMembers)
        .groupBy(teamMembers.teamId),
      this.db
        .select({
          teamId: projects.teamId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(projects)
        .where(and(eq(projects.organizationId, organizationId), isNull(projects.deletedAt)))
        .groupBy(projects.teamId),
    ]);

    const memberCountMap = new Map(memberCounts.map((r) => [r.teamId, Number(r.count)]));
    const projectCountMap = new Map(projectCounts.map((r) => [r.teamId, Number(r.count)]));

    return baseTeams.map((tm) => ({
      ...tm,
      memberCount: memberCountMap.get(tm.id) ?? 0,
      projectCount: projectCountMap.get(tm.id) ?? 0,
    }));
  }

  async createTeam(
    actorId: string,
    input: { name: string; description: string },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const [created] = await this.db
      .insert(teams)
      .values({
        organizationId,
        name: input.name.trim(),
        description: input.description.trim(),
        createdBy: actorId,
      })
      .returning();

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'TEAM_CREATED',
      resourceType: 'team',
      resourceId: created!.id,
      correlationId,
      ipAddress,
      afterState: { name: created!.name },
      severity: 'INFO',
    });

    return { ...created!, memberCount: 0, projectCount: 0 };
  }

  async updateTeam(
    actorId: string,
    teamId: string,
    input: { name?: string | undefined; description?: string | undefined },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const existing = await this.assertTeamInOrg(
      teamId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
    );

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    const nextDesc =
      input.description !== undefined ? input.description.trim() : existing.description;

    const [updated] = await this.db
      .update(teams)
      .set({
        name: nextName,
        description: nextDesc,
        updatedAt: new Date(),
      })
      .where(eq(teams.id, teamId))
      .returning();

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'TEAM_UPDATED',
      resourceType: 'team',
      resourceId: teamId,
      correlationId,
      ipAddress,
      beforeState: { name: existing.name, description: existing.description },
      afterState: { name: nextName, description: nextDesc },
      severity: 'INFO',
    });

    return updated!;
  }

  async deleteTeam(
    actorId: string,
    teamId: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    const existing = await this.assertTeamInOrg(
      teamId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
    );

    const [activeProject] = await this.db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.teamId, teamId), isNull(projects.deletedAt)))
      .limit(1);

    if (activeProject) {
      throw conflict(
        'VALIDATION_ERROR',
        `ไม่สามารถลบทีมนี้ได้ เนื่องจากยังมีโปรเจกต์ "${activeProject.name}" ผูกอยู่`,
      );
    }

    await this.db
      .update(teams)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(teams.id, teamId));

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'TEAM_DELETED',
      resourceType: 'team',
      resourceId: teamId,
      correlationId,
      ipAddress,
      beforeState: { name: existing.name },
      severity: 'WARN',
    });
  }

  async listTeamMembers(teamId: string, organizationId: string = DEFAULT_ORGANIZATION_ID) {
    await this.assertTeamInOrg(teamId, organizationId);

    return this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        roleId: roles.id,
        roleName: roles.name,
        joinedAt: teamMembers.createdAt,
      })
      .from(teamMembers)
      .innerJoin(users, eq(teamMembers.userId, users.id))
      .innerJoin(roles, eq(teamMembers.roleId, roles.id))
      .where(and(eq(teamMembers.teamId, teamId), isNull(users.deletedAt)))
      .orderBy(users.displayName);
  }

  async addTeamMember(
    actorId: string,
    teamId: string,
    userId: string,
    roleId: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    await this.assertTeamInOrg(teamId, organizationId, actorId, correlationId, ipAddress);
    await this.assertUserInOrg(userId, organizationId, actorId, correlationId, ipAddress, true);

    await this.db
      .insert(teamMembers)
      .values({ teamId, userId, roleId })
      .onConflictDoUpdate({
        target: [teamMembers.teamId, teamMembers.userId],
        set: { roleId },
      });

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'RBAC',
      action: 'TEAM_MEMBER_ASSIGNED',
      resourceType: 'team',
      resourceId: teamId,
      correlationId,
      ipAddress,
      afterState: { userId, roleId },
      severity: 'INFO',
    });
  }

  async removeTeamMember(
    actorId: string,
    teamId: string,
    userId: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    await this.assertTeamInOrg(teamId, organizationId, actorId, correlationId, ipAddress);

    const deleted = await this.db
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
      .returning({ userId: teamMembers.userId });

    if (deleted.length === 0) {
      throw notFound('Team member not found.');
    }

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'RBAC',
      action: 'TEAM_MEMBER_REMOVED',
      resourceType: 'team',
      resourceId: teamId,
      correlationId,
      ipAddress,
      beforeState: { userId },
      severity: 'WARN',
    });
  }

  // ---- Projects & Invitations (US-23, US-30) ----
  async listAccessibleProjects(
    userId: string,
    policy: EffectivePolicy,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const allAccess =
      policy.isGlobalAdmin || policy.isOrgAdmin || policy.globalVisibilityScope === 'ALL_TEAMS';
    if (allAccess) {
      return this.db
        .select({
          id: projects.id,
          teamId: projects.teamId,
          teamName: teams.name,
          projectKey: projects.projectKey,
          name: projects.name,
          description: projects.description,
          defaultBugMode: projects.defaultBugMode,
          targetStartDate: projects.targetStartDate,
          targetEndDate: projects.targetEndDate,
          createdAt: projects.createdAt,
        })
        .from(projects)
        .innerJoin(teams, eq(projects.teamId, teams.id))
        .where(
          and(
            eq(projects.organizationId, organizationId),
            isNull(projects.deletedAt),
            isNull(teams.deletedAt),
          ),
        )
        .orderBy(desc(projects.createdAt));
    }

    return this.db
      .select({
        id: projects.id,
        teamId: projects.teamId,
        teamName: teams.name,
        projectKey: projects.projectKey,
        name: projects.name,
        description: projects.description,
        defaultBugMode: projects.defaultBugMode,
        targetStartDate: projects.targetStartDate,
        targetEndDate: projects.targetEndDate,
        roleId: projectMembers.roleId,
        roleName: roles.name,
        createdAt: projects.createdAt,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id))
      .innerJoin(teams, eq(projects.teamId, teams.id))
      .innerJoin(roles, eq(projectMembers.roleId, roles.id))
      .where(
        and(
          eq(projects.organizationId, organizationId),
          eq(projectMembers.userId, userId),
          isNull(projects.deletedAt),
          isNull(teams.deletedAt),
        ),
      )
      .orderBy(desc(projects.createdAt));
  }

  async createProject(
    actorId: string,
    actorPolicy: EffectivePolicy,
    input: {
      teamId: string;
      projectKey: string;
      name: string;
      description: string;
      defaultBugMode: 'TASK_LEVEL' | 'STORY_LEVEL';
      syncTeamMembers?: boolean;
      targetStartDate?: string | null;
      targetEndDate?: string | null;
    },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    await this.assertTeamInOrg(input.teamId, organizationId, actorId, correlationId, ipAddress);

    const hasGlobalCreate = PolicyEvaluator.hasPermission(actorPolicy, 'project.create');
    const hasAnyProjectCreate = Array.from(actorPolicy.projectPolicies.values()).some((p) =>
      p.permissions.has('project.create'),
    );

    // Also allow if user holds a team_members role granting project.create for the target team
    let hasTeamCreate = false;
    if (!hasGlobalCreate && !hasAnyProjectCreate) {
      const [tm] = await this.db
        .select({ roleId: teamMembers.roleId })
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, input.teamId), eq(teamMembers.userId, actorId)))
        .limit(1);
      if (tm) {
        const teamRole = await this.rbacService.getRoleWithPermissions(tm.roleId);
        hasTeamCreate = teamRole?.permissions.includes('project.create') ?? false;
      }
    }

    if (!hasGlobalCreate && !hasAnyProjectCreate && !hasTeamCreate) {
      throw forbidden('FORBIDDEN', 'You do not have permission to create a project.');
    }

    const normalizedKey = input.projectKey.trim().toUpperCase();
    const [dup] = await this.db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.organizationId, organizationId),
          sql`UPPER(${projects.projectKey}) = ${normalizedKey}`,
          isNull(projects.deletedAt),
        ),
      )
      .limit(1);
    if (dup) {
      throw conflict('DUPLICATE_KEY', `Project key "${normalizedKey}" is already in use in this organization.`);
    }

    const [pmRole] = await this.db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, 'Project Manager / Team Lead'))
      .limit(1);
    if (!pmRole) {
      throw badRequest('VALIDATION_ERROR', 'Default Project Manager role is missing.');
    }

    const created = await this.db.transaction(async (tx) => {
      // Atomic Org Project Quota Check (BR-MT-04, PROP-MT-03)
      const [org] = await tx
        .select({ id: organizations.id, maxProjects: organizations.maxProjects })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for('update')
        .limit(1);

      if (org) {
        const [countRow] = await tx
          .select({ count: sql<number>`COUNT(*)::int` })
          .from(projects)
          .where(and(eq(projects.organizationId, organizationId), isNull(projects.deletedAt)));
        const currentProjects = Number(countRow?.count ?? 0);
        if (!canAddResourceWithinQuota(currentProjects, org.maxProjects)) {
          throw conflict(
            'QUOTA_EXCEEDED',
            `Organization project quota reached (${currentProjects}/${org.maxProjects}).`,
          );
        }
      }

      const [proj] = await tx
        .insert(projects)
        .values({
          organizationId,
          teamId: input.teamId,
          projectKey: normalizedKey,
          name: input.name.trim(),
          description: input.description.trim(),
          defaultBugMode: input.defaultBugMode,
          targetStartDate: input.targetStartDate ?? null,
          targetEndDate: input.targetEndDate ?? null,
          createdBy: actorId,
        })
        .returning();

      // Add creator as Project Manager / Team Lead
      await tx.insert(projectMembers).values({
        projectId: proj!.id,
        userId: actorId,
        roleId: pmRole.id,
      });

      // Automatically include active members of the owner Team who belong to this org
      let syncedMemberCount = 0;
      if (input.syncTeamMembers !== false) {
        const ownerTeamMembers = await tx
          .select({
            userId: teamMembers.userId,
            roleId: teamMembers.roleId,
          })
          .from(teamMembers)
          .innerJoin(users, eq(teamMembers.userId, users.id))
          .innerJoin(
            organizationMembers,
            and(
              eq(organizationMembers.userId, users.id),
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.status, 'ACTIVE'),
            ),
          )
          .where(
            and(
              eq(teamMembers.teamId, input.teamId),
              eq(users.isActive, true),
              isNull(users.deletedAt),
            ),
          );

        const toInsert = ownerTeamMembers
          .filter((m) => m.userId !== actorId)
          .map((m) => ({
            projectId: proj!.id,
            userId: m.userId,
            roleId: m.roleId,
          }));

        if (toInsert.length > 0) {
          const inserted = await tx
            .insert(projectMembers)
            .values(toInsert)
            .onConflictDoNothing({ target: [projectMembers.projectId, projectMembers.userId] })
            .returning({ userId: projectMembers.userId });
          syncedMemberCount = inserted.length;
        }
      }

      // Seed default 2D Kanban columns and swimlanes
      await tx.insert(boardColumns).values([
        { projectId: proj!.id, name: 'To Do', wipLimit: 0, sortOrder: 0, mappedState: 'NEW' },
        { projectId: proj!.id, name: 'In Progress', wipLimit: 5, sortOrder: 1, mappedState: 'ACTIVE' },
        { projectId: proj!.id, name: 'Review', wipLimit: 3, sortOrder: 2, mappedState: 'ACTIVE' },
        { projectId: proj!.id, name: 'Done', wipLimit: 0, sortOrder: 3, mappedState: 'CLOSED' },
      ]);

      await tx.insert(swimlanes).values([
        { projectId: proj!.id, name: 'Expedite', sortOrder: 0, isDefault: false },
        { projectId: proj!.id, name: 'Standard', sortOrder: 1, isDefault: true },
      ]);

      return { ...proj!, syncedMemberCount };
    });

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'PROJECT_CREATED',
      resourceType: 'project',
      resourceId: created.id,
      correlationId,
      ipAddress,
      afterState: { projectKey: created.projectKey, name: created.name, teamId: created.teamId },
      severity: 'INFO',
    });

    return created;
  }

  async deleteProject(
    actorId: string,
    projectId: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    const existing = await this.assertProjectInOrg(
      projectId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
    );

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(projects)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(projects.id, projectId));

      // Revoke any pending invitations so invitees don't see stale invites for a deleted project
      await tx
        .update(projectInvitations)
        .set({ status: 'REVOKED', respondedAt: now })
        .where(
          and(
            eq(projectInvitations.projectId, projectId),
            eq(projectInvitations.status, 'PENDING'),
          ),
        );
    });

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'PROJECT_DELETED',
      resourceType: 'project',
      resourceId: projectId,
      correlationId,
      ipAddress,
      beforeState: {
        projectKey: existing.projectKey,
        name: existing.name,
        teamId: existing.teamId,
      },
      severity: 'ALERT',
    });
  }

  async addTeamMembersToProject(
    actorId: string,
    actorPolicy: EffectivePolicy,
    projectId: string,
    input: { teamId: string; roleId?: string | undefined },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    await this.assertProjectInOrg(projectId, organizationId, actorId, correlationId, ipAddress);
    const team = await this.assertTeamInOrg(
      input.teamId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
    );

    const activeTeamMembers = await this.db
      .select({
        userId: teamMembers.userId,
        roleId: teamMembers.roleId,
      })
      .from(teamMembers)
      .innerJoin(users, eq(teamMembers.userId, users.id))
      .innerJoin(
        organizationMembers,
        and(
          eq(organizationMembers.userId, users.id),
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.status, 'ACTIVE'),
        ),
      )
      .where(
        and(
          eq(teamMembers.teamId, input.teamId),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      );

    if (activeTeamMembers.length === 0) {
      return {
        teamId: team.id,
        teamName: team.name,
        addedCount: 0,
        skippedCount: 0,
        totalTeamMembers: 0,
      };
    }

    // Validate anti-privilege-escalation for target role(s)
    const uniqueRoleIds = new Set<string>(
      input.roleId ? [input.roleId] : activeTeamMembers.map((m) => m.roleId),
    );
    for (const rId of uniqueRoleIds) {
      const targetRole = await this.rbacService.getRoleWithPermissions(rId);
      if (!targetRole) throw notFound('Selected role not found.');
      if (
        !PolicyEvaluator.canAssignRole(
          actorPolicy,
          targetRole.permissions,
          targetRole.visibilityScope,
          projectId,
        )
      ) {
        throw forbidden(
          'PRIVILEGE_ESCALATION_DENIED',
          'Cannot assign a role with higher privileges than your own.',
        );
      }
    }

    const existingMembers = await this.db
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, projectId));
    const existingSet = new Set(existingMembers.map((m) => m.userId));

    const toInsert = activeTeamMembers
      .filter((m) => !existingSet.has(m.userId))
      .map((m) => ({
        projectId,
        userId: m.userId,
        roleId: input.roleId ?? m.roleId,
      }));

    let addedCount = 0;
    if (toInsert.length > 0) {
      const inserted = await this.db
        .insert(projectMembers)
        .values(toInsert)
        .onConflictDoNothing({ target: [projectMembers.projectId, projectMembers.userId] })
        .returning({ userId: projectMembers.userId });
      addedCount = inserted.length;
    }

    const skippedCount = activeTeamMembers.length - addedCount;

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'PROJECT_TEAM_ADDED',
      resourceType: 'project',
      resourceId: projectId,
      correlationId,
      ipAddress,
      afterState: {
        teamId: team.id,
        teamName: team.name,
        overrideRoleId: input.roleId ?? null,
        addedCount,
        skippedCount,
      },
      severity: 'INFO',
    });

    return {
      teamId: team.id,
      teamName: team.name,
      addedCount,
      skippedCount,
      totalTeamMembers: activeTeamMembers.length,
    };
  }

  async listProjectMembers(
    actorPolicy: EffectivePolicy,
    projectId: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    await this.assertProjectInOrg(projectId, organizationId);
    const scope = PolicyEvaluator.getEffectiveVisibilityForProject(actorPolicy, projectId);
    if (scope === 'NONE') {
      throw forbidden('FORBIDDEN', 'You do not have access to this project.');
    }

    return this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        roleId: roles.id,
        roleName: roles.name,
        visibilityScope: roles.visibilityScope,
        joinedAt: projectMembers.joinedAt,
      })
      .from(projectMembers)
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .innerJoin(roles, eq(projectMembers.roleId, roles.id))
      .where(and(eq(projectMembers.projectId, projectId), isNull(users.deletedAt)))
      .orderBy(users.displayName);
  }

  async inviteMemberToProject(
    actorId: string,
    actorPolicy: EffectivePolicy,
    projectId: string,
    input: { inviteeUserId: string; roleId: string; expiresInDays: number },
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    await this.assertProjectInOrg(projectId, organizationId, actorId, correlationId, ipAddress);

    const targetRole = await this.rbacService.getRoleWithPermissions(input.roleId);
    if (!targetRole) {
      throw notFound('Target role not found.');
    }

    // SECURITY-06: Prevent Privilege Escalation
    const canAssign = PolicyEvaluator.canAssignRole(
      actorPolicy,
      targetRole.permissions,
      targetRole.visibilityScope,
      projectId,
    );
    if (!canAssign) {
      await this.auditService.record({
        actorId,
        organizationId,
        eventCategory: 'SECURITY',
        action: 'PRIVILEGE_ESCALATION_ATTEMPT',
        resourceType: 'project',
        resourceId: projectId,
        correlationId,
        ipAddress,
        afterState: { targetRoleId: input.roleId, targetRoleName: targetRole.name },
        severity: 'ALERT',
      });
      throw forbidden(
        'PRIVILEGE_ESCALATION_DENIED',
        'Cannot assign a role with higher permissions or visibility scope than your own.',
      );
    }

    // Invitee must be an active member of the same organization
    await this.assertUserInOrg(
      input.inviteeUserId,
      organizationId,
      actorId,
      correlationId,
      ipAddress,
      true,
    );

    const [invitee] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, input.inviteeUserId), eq(users.isActive, true), isNull(users.deletedAt)))
      .limit(1);
    if (!invitee) throw notFound('Invited user not found or inactive.');

    const [alreadyMember] = await this.db
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, input.inviteeUserId),
        ),
      )
      .limit(1);
    if (alreadyMember) {
      throw conflict('DUPLICATE_KEY', 'User is already a member of this project.');
    }

    const [existingPending] = await this.db
      .select({ id: projectInvitations.id })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.inviteeUserId, input.inviteeUserId),
          eq(projectInvitations.status, 'PENDING'),
        ),
      )
      .limit(1);
    if (existingPending) {
      throw conflict('DUPLICATE_KEY', 'A pending invitation already exists for this user.');
    }

    const expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000);
    const [invitation] = await this.db
      .insert(projectInvitations)
      .values({
        projectId,
        inviteeUserId: input.inviteeUserId,
        inviterUserId: actorId,
        roleId: input.roleId,
        status: 'PENDING',
        expiresAt,
      })
      .returning();

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'PROJECT_INVITATION_SENT',
      resourceType: 'project_invitation',
      resourceId: invitation!.id,
      correlationId,
      ipAddress,
      afterState: {
        projectId,
        inviteeUserId: input.inviteeUserId,
        roleId: input.roleId,
        expiresAt: expiresAt.toISOString(),
      },
      severity: 'INFO',
    });

    return invitation!;
  }

  async listProjectInvitations(
    projectId: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    await this.assertProjectInOrg(projectId, organizationId);

    return this.db
      .select({
        id: projectInvitations.id,
        projectId: projectInvitations.projectId,
        inviteeUserId: projectInvitations.inviteeUserId,
        inviteeName: users.displayName,
        inviteeEmail: users.email,
        roleId: roles.id,
        roleName: roles.name,
        status: projectInvitations.status,
        expiresAt: projectInvitations.expiresAt,
        createdAt: projectInvitations.createdAt,
      })
      .from(projectInvitations)
      .innerJoin(users, eq(projectInvitations.inviteeUserId, users.id))
      .innerJoin(roles, eq(projectInvitations.roleId, roles.id))
      .where(eq(projectInvitations.projectId, projectId))
      .orderBy(desc(projectInvitations.createdAt));
  }

  async listMyPendingInvitations(
    userId: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    return this.db
      .select({
        id: projectInvitations.id,
        projectId: projects.id,
        projectKey: projects.projectKey,
        projectName: projects.name,
        roleId: roles.id,
        roleName: roles.name,
        inviterName: users.displayName,
        status: projectInvitations.status,
        expiresAt: projectInvitations.expiresAt,
        createdAt: projectInvitations.createdAt,
      })
      .from(projectInvitations)
      .innerJoin(projects, eq(projectInvitations.projectId, projects.id))
      .innerJoin(roles, eq(projectInvitations.roleId, roles.id))
      .innerJoin(users, eq(projectInvitations.inviterUserId, users.id))
      .where(
        and(
          eq(projects.organizationId, organizationId),
          eq(projectInvitations.inviteeUserId, userId),
          eq(projectInvitations.status, 'PENDING'),
          isNull(projects.deletedAt),
        ),
      )
      .orderBy(desc(projectInvitations.createdAt));
  }

  async respondToInvitation(
    userId: string,
    invitationId: string,
    decision: 'ACCEPTED' | 'DECLINED',
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ) {
    const [inv] = await this.db
      .select()
      .from(projectInvitations)
      .where(eq(projectInvitations.id, invitationId))
      .limit(1);
    if (!inv) throw notFound('Invitation not found.');

    await this.assertProjectInOrg(inv.projectId, organizationId, userId, correlationId, ipAddress);

    const action = decision === 'ACCEPTED' ? 'ACCEPT' : 'DECLINE';
    const check = evaluateInvitationTransition(
      {
        status: inv.status as InvitationStatus,
        expiresAt: inv.expiresAt,
        inviteeUserId: inv.inviteeUserId,
      },
      action,
      userId,
    );
    if (!check.allowed || !check.nextStatus) {
      throw badRequest('VALIDATION_ERROR', check.reason ?? 'Invalid invitation state transition.');
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(projectInvitations)
        .set({ status: check.nextStatus!, respondedAt: now })
        .where(eq(projectInvitations.id, invitationId));

      if (check.nextStatus === 'ACCEPTED') {
        await tx
          .insert(projectMembers)
          .values({
            projectId: inv.projectId,
            userId: inv.inviteeUserId,
            roleId: inv.roleId,
          })
          .onConflictDoNothing();
      }
    });

    await this.auditService.record({
      actorId: userId,
      organizationId,
      eventCategory: 'PROJECT',
      action: decision === 'ACCEPTED' ? 'PROJECT_INVITATION_ACCEPTED' : 'PROJECT_INVITATION_DECLINED',
      resourceType: 'project_invitation',
      resourceId: invitationId,
      correlationId,
      ipAddress,
      afterState: { projectId: inv.projectId, status: check.nextStatus },
      severity: 'INFO',
    });

    return { id: invitationId, status: check.nextStatus };
  }

  async revokeInvitation(
    actorId: string,
    projectId: string,
    invitationId: string,
    correlationId: string,
    ipAddress: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
  ): Promise<void> {
    await this.assertProjectInOrg(projectId, organizationId, actorId, correlationId, ipAddress);

    const [inv] = await this.db
      .select()
      .from(projectInvitations)
      .where(
        and(eq(projectInvitations.id, invitationId), eq(projectInvitations.projectId, projectId)),
      )
      .limit(1);
    if (!inv) throw notFound('Invitation not found.');

    const check = evaluateInvitationTransition(
      {
        status: inv.status as InvitationStatus,
        expiresAt: inv.expiresAt,
        inviteeUserId: inv.inviteeUserId,
      },
      'REVOKE',
      actorId,
    );
    if (!check.allowed || !check.nextStatus) {
      throw badRequest('VALIDATION_ERROR', check.reason ?? 'Cannot revoke this invitation.');
    }

    await this.db
      .update(projectInvitations)
      .set({ status: 'REVOKED', respondedAt: new Date() })
      .where(eq(projectInvitations.id, invitationId));

    await this.auditService.record({
      actorId,
      organizationId,
      eventCategory: 'PROJECT',
      action: 'PROJECT_INVITATION_REVOKED',
      resourceType: 'project_invitation',
      resourceId: invitationId,
      correlationId,
      ipAddress,
      afterState: { projectId, status: 'REVOKED' },
      severity: 'INFO',
    });
  }
}
