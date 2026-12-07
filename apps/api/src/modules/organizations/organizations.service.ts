import {
  canAddResourceWithinQuota,
  canModifyOrgAdminMembership,
  normalizeAllowedDomains,
  type OrgRole,
  type OrganizationStatus,
  type OrganizationSummaryDTO,
} from '@boardsync/shared';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../db/pool.js';
import {
  organizationInvitations,
  organizationMembers,
  organizations,
  projectMembers,
  projects,
  teamMembers,
  teams,
  userSessions,
  users,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';

export interface PlatformOrgDTO {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  maxUsers: number;
  maxProjects: number;
  activeUsersCount: number;
  activeProjectsCount: number;
  googleAutoJoinEnabled: boolean;
  googleAllowedDomains: string[];
  createdAt: string;
}

export interface OrgMemberDTO {
  userId: string;
  displayName: string;
  email: string;
  orgRole: OrgRole;
  status: 'ACTIVE' | 'SUSPENDED';
  isPlatformAdmin: boolean;
  joinedAt: string;
}

export interface OrgInvitationDTO {
  id: string;
  organizationId: string;
  inviteeEmail: string;
  orgRole: OrgRole;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface OrgActionMeta {
  actorId: string;
  ipAddress: string;
  correlationId: string;
}

export class OrganizationsService {
  constructor(
    private readonly db: Database,
    private readonly auditService: AuditService,
  ) {}

  async listPlatformOrganizations(): Promise<PlatformOrgDTO[]> {
    const orgRows = await this.db
      .select()
      .from(organizations)
      .where(isNull(organizations.deletedAt))
      .orderBy(asc(organizations.createdAt));

    if (orgRows.length === 0) return [];

    const orgIds = orgRows.map((o) => o.id);
    const [memberRows, projectRows] = await Promise.all([
      this.db
        .select({ organizationId: organizationMembers.organizationId })
        .from(organizationMembers)
        .where(
          and(
            inArray(organizationMembers.organizationId, orgIds),
            eq(organizationMembers.status, 'ACTIVE'),
          ),
        ),
      this.db
        .select({ organizationId: projects.organizationId })
        .from(projects)
        .where(and(inArray(projects.organizationId, orgIds), isNull(projects.deletedAt))),
    ]);

    const userCountByOrg = new Map<string, number>();
    for (const r of memberRows) {
      userCountByOrg.set(r.organizationId, (userCountByOrg.get(r.organizationId) ?? 0) + 1);
    }
    const projectCountByOrg = new Map<string, number>();
    for (const r of projectRows) {
      projectCountByOrg.set(r.organizationId, (projectCountByOrg.get(r.organizationId) ?? 0) + 1);
    }

    return orgRows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      status: o.status as OrganizationStatus,
      maxUsers: o.maxUsers,
      maxProjects: o.maxProjects,
      activeUsersCount: userCountByOrg.get(o.id) ?? 0,
      activeProjectsCount: projectCountByOrg.get(o.id) ?? 0,
      googleAutoJoinEnabled: o.googleAutoJoinEnabled,
      googleAllowedDomains: Array.isArray(o.googleAllowedDomains) ? o.googleAllowedDomains : [],
      createdAt: o.createdAt.toISOString(),
    }));
  }

  async createOrganization(
    input: {
      name: string;
      slug: string;
      maxUsers: number;
      maxProjects: number;
      googleAutoJoinEnabled?: boolean | undefined;
      googleAllowedDomains?: string[] | undefined;
      initialAdminEmail?: string | undefined;
      initialAdminDisplayName?: string | undefined;
    },
    meta: OrgActionMeta,
  ): Promise<{ organization: PlatformOrgDTO; initialAdminStatus: 'ASSIGNED' | 'INVITED' | 'NONE' }> {
    const cleanSlug = input.slug.trim().toLowerCase();
    const [dup] = await this.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(sql`LOWER(${organizations.slug}) = ${cleanSlug}`, isNull(organizations.deletedAt)))
      .limit(1);
    if (dup) {
      throw conflict('DUPLICATE_KEY', `Organization slug "${cleanSlug}" already exists.`);
    }

    const normalizedDomains = normalizeAllowedDomains(input.googleAllowedDomains ?? []);
    const adminEmail = input.initialAdminEmail?.trim().toLowerCase() || '';

    const result = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values({
          name: input.name.trim(),
          slug: cleanSlug,
          status: 'ACTIVE',
          maxUsers: input.maxUsers,
          maxProjects: input.maxProjects,
          googleAutoJoinEnabled: input.googleAutoJoinEnabled ?? false,
          googleAllowedDomains: normalizedDomains,
          createdBy: meta.actorId,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create organization.');
      }

      // Platform creator is always added as initial ORG_ADMIN so org is never adminless
      await tx
        .insert(organizationMembers)
        .values({
          organizationId: created.id,
          userId: meta.actorId,
          orgRole: 'ORG_ADMIN',
          status: 'ACTIVE',
        })
        .onConflictDoNothing();

      let initialAdminStatus: 'ASSIGNED' | 'INVITED' | 'NONE' = 'NONE';
      if (adminEmail) {
        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(sql`LOWER(${users.email}) = ${adminEmail}`, isNull(users.deletedAt)))
          .limit(1);

        if (existingUser) {
          await tx
            .insert(organizationMembers)
            .values({
              organizationId: created.id,
              userId: existingUser.id,
              orgRole: 'ORG_ADMIN',
              status: 'ACTIVE',
            })
            .onConflictDoUpdate({
              target: [organizationMembers.organizationId, organizationMembers.userId],
              set: { orgRole: 'ORG_ADMIN', status: 'ACTIVE' },
            });
          initialAdminStatus = 'ASSIGNED';
        } else {
          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          await tx.insert(organizationInvitations).values({
            organizationId: created.id,
            inviteeEmail: adminEmail,
            inviteeUserId: null,
            inviterUserId: meta.actorId,
            orgRole: 'ORG_ADMIN',
            status: 'PENDING',
            expiresAt,
          });
          initialAdminStatus = 'INVITED';
        }
      }

      return { created, initialAdminStatus };
    });

    await this.auditService.record({
      organizationId: result.created.id,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_CREATED',
      resourceType: 'organization',
      resourceId: result.created.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: {
        name: result.created.name,
        slug: result.created.slug,
        maxUsers: result.created.maxUsers,
        maxProjects: result.created.maxProjects,
        initialAdminStatus: result.initialAdminStatus,
      },
      severity: 'INFO',
    });

    const orgList = await this.listPlatformOrganizations();
    const dto = orgList.find((o) => o.id === result.created.id) ?? {
      id: result.created.id,
      name: result.created.name,
      slug: result.created.slug,
      status: result.created.status as OrganizationStatus,
      maxUsers: result.created.maxUsers,
      maxProjects: result.created.maxProjects,
      activeUsersCount: 1,
      activeProjectsCount: 0,
      googleAutoJoinEnabled: result.created.googleAutoJoinEnabled,
      googleAllowedDomains: normalizedDomains,
      createdAt: result.created.createdAt.toISOString(),
    };

    return { organization: dto, initialAdminStatus: result.initialAdminStatus };
  }

  async updateOrganization(
    orgId: string,
    input: {
      name?: string | undefined;
      slug?: string | undefined;
      status?: OrganizationStatus | undefined;
      maxUsers?: number | undefined;
      maxProjects?: number | undefined;
      googleAutoJoinEnabled?: boolean | undefined;
      googleAllowedDomains?: string[] | undefined;
    },
    meta: OrgActionMeta,
  ): Promise<PlatformOrgDTO> {
    const [existing] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!existing) {
      throw notFound('Organization not found.');
    }

    const nextSlug = input.slug ? input.slug.trim().toLowerCase() : existing.slug;
    if (nextSlug !== existing.slug) {
      const [dup] = await this.db
        .select({ id: organizations.id })
        .from(organizations)
        .where(and(sql`LOWER(${organizations.slug}) = ${nextSlug}`, isNull(organizations.deletedAt)))
        .limit(1);
      if (dup && dup.id !== orgId) {
        throw conflict('DUPLICATE_KEY', `Organization slug "${nextSlug}" already exists.`);
      }
    }

    const normalizedDomains =
      input.googleAllowedDomains !== undefined
        ? normalizeAllowedDomains(input.googleAllowedDomains)
        : existing.googleAllowedDomains;

    await this.db
      .update(organizations)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        slug: nextSlug,
        status: input.status ?? existing.status,
        maxUsers: input.maxUsers ?? existing.maxUsers,
        maxProjects: input.maxProjects ?? existing.maxProjects,
        googleAutoJoinEnabled: input.googleAutoJoinEnabled ?? existing.googleAutoJoinEnabled,
        googleAllowedDomains: normalizedDomains,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));

    const action =
      input.status && input.status !== existing.status
        ? input.status === 'SUSPENDED'
          ? 'ORG_SUSPENDED'
          : 'ORG_ACTIVATED'
        : 'ORG_UPDATED';

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action,
      resourceType: 'organization',
      resourceId: orgId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      beforeState: {
        name: existing.name,
        slug: existing.slug,
        status: existing.status,
        maxUsers: existing.maxUsers,
        maxProjects: existing.maxProjects,
      },
      afterState: {
        name: input.name ?? existing.name,
        slug: nextSlug,
        status: input.status ?? existing.status,
        maxUsers: input.maxUsers ?? existing.maxUsers,
        maxProjects: input.maxProjects ?? existing.maxProjects,
      },
      severity: action === 'ORG_SUSPENDED' ? 'ALERT' : 'INFO',
    });

    const orgList = await this.listPlatformOrganizations();
    const updated = orgList.find((o) => o.id === orgId);
    if (!updated) throw notFound('Organization not found.');
    return updated;
  }

  async listAccessibleOrganizations(
    userId: string,
    isPlatformAdmin: boolean,
  ): Promise<OrganizationSummaryDTO[]> {
    const memberRows = await this.db
      .select({
        organizationId: organizationMembers.organizationId,
        orgRole: organizationMembers.orgRole,
        status: organizationMembers.status,
      })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'ACTIVE')));

    const roleByOrg = new Map(memberRows.map((m) => [m.organizationId, m.orgRole as OrgRole]));

    if (isPlatformAdmin) {
      const allOrgs = await this.db
        .select()
        .from(organizations)
        .where(isNull(organizations.deletedAt))
        .orderBy(asc(organizations.createdAt));

      return allOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status as OrganizationStatus,
        orgRole: roleByOrg.get(o.id) ?? 'ORG_ADMIN',
      }));
    }

    if (memberRows.length === 0) return [];
    const orgIds = memberRows.map((m) => m.organizationId);
    const orgRows = await this.db
      .select()
      .from(organizations)
      .where(and(inArray(organizations.id, orgIds), isNull(organizations.deletedAt)))
      .orderBy(asc(organizations.createdAt));

    return orgRows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      status: o.status as OrganizationStatus,
      orgRole: roleByOrg.get(o.id) ?? 'ORG_MEMBER',
    }));
  }

  async switchOrganization(
    sessionId: string,
    userId: string,
    targetOrgId: string,
    isPlatformAdmin: boolean,
    meta: Omit<OrgActionMeta, 'actorId'>,
  ): Promise<{ activeOrganizationId: string }> {
    const [targetOrg] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, targetOrgId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!targetOrg) {
      throw notFound('Organization not found.');
    }

    if (!isPlatformAdmin) {
      const [membership] = await this.db
        .select()
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, targetOrgId),
            eq(organizationMembers.userId, userId),
            eq(organizationMembers.status, 'ACTIVE'),
          ),
        )
        .limit(1);

      if (!membership) {
        await this.auditService.record({
          organizationId: targetOrgId,
          actorId: userId,
          eventCategory: 'SECURITY',
          action: 'CROSS_TENANT_ACCESS_DENIED',
          resourceType: 'organization',
          resourceId: targetOrgId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          afterState: { reason: 'NOT_ORG_MEMBER' },
          severity: 'WARN',
        });
        throw forbidden('FORBIDDEN', 'You are not a member of the target organization.');
      }

      if (targetOrg.status !== 'ACTIVE') {
        throw forbidden('ORGANIZATION_SUSPENDED', 'This organization is currently suspended.');
      }
    }

    await this.db
      .update(userSessions)
      .set({ activeOrganizationId: targetOrgId })
      .where(eq(userSessions.id, sessionId));

    await this.auditService.record({
      organizationId: targetOrgId,
      actorId: userId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_SWITCHED',
      resourceType: 'organization',
      resourceId: targetOrgId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { slug: targetOrg.slug },
      severity: 'INFO',
    });

    return { activeOrganizationId: targetOrgId };
  }

  async getCurrentOrganizationDetails(orgId: string): Promise<PlatformOrgDTO> {
    const [org] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);
    if (!org) throw notFound('Organization not found.');

    const [activeUsers, activeProjects] = await Promise.all([
      this.db
        .select({ userId: organizationMembers.userId })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, orgId),
            eq(organizationMembers.status, 'ACTIVE'),
          ),
        ),
      this.db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.organizationId, orgId), isNull(projects.deletedAt))),
    ]);

    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      status: org.status as OrganizationStatus,
      maxUsers: org.maxUsers,
      maxProjects: org.maxProjects,
      activeUsersCount: activeUsers.length,
      activeProjectsCount: activeProjects.length,
      googleAutoJoinEnabled: org.googleAutoJoinEnabled,
      googleAllowedDomains: Array.isArray(org.googleAllowedDomains) ? org.googleAllowedDomains : [],
      createdAt: org.createdAt.toISOString(),
    };
  }

  async updateCurrentOrgGooglePolicy(
    orgId: string,
    input: { googleAutoJoinEnabled: boolean; googleAllowedDomains: string[] },
    meta: OrgActionMeta,
  ): Promise<PlatformOrgDTO> {
    const [existing] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);
    if (!existing) throw notFound('Organization not found.');

    const normalizedDomains = normalizeAllowedDomains(input.googleAllowedDomains);
    await this.db
      .update(organizations)
      .set({
        googleAutoJoinEnabled: input.googleAutoJoinEnabled,
        googleAllowedDomains: normalizedDomains,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_GOOGLE_POLICY_UPDATED',
      resourceType: 'organization',
      resourceId: orgId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      beforeState: {
        googleAutoJoinEnabled: existing.googleAutoJoinEnabled,
        googleAllowedDomains: existing.googleAllowedDomains,
      },
      afterState: {
        googleAutoJoinEnabled: input.googleAutoJoinEnabled,
        googleAllowedDomains: normalizedDomains,
      },
      severity: 'INFO',
    });

    return this.getCurrentOrganizationDetails(orgId);
  }

  async listOrgMembersAndInvitations(orgId: string): Promise<{
    members: OrgMemberDTO[];
    invitations: OrgInvitationDTO[];
  }> {
    const [memberRows, invRows] = await Promise.all([
      this.db
        .select({
          userId: organizationMembers.userId,
          orgRole: organizationMembers.orgRole,
          status: organizationMembers.status,
          joinedAt: organizationMembers.joinedAt,
          displayName: users.displayName,
          email: users.email,
          isPlatformAdmin: users.isPlatformAdmin,
        })
        .from(organizationMembers)
        .innerJoin(users, eq(organizationMembers.userId, users.id))
        .where(and(eq(organizationMembers.organizationId, orgId), isNull(users.deletedAt)))
        .orderBy(asc(users.displayName)),
      this.db
        .select()
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.organizationId, orgId),
            eq(organizationInvitations.status, 'PENDING'),
          ),
        )
        .orderBy(desc(organizationInvitations.createdAt)),
    ]);

    return {
      members: memberRows.map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        email: m.email,
        orgRole: m.orgRole as OrgRole,
        status: m.status as 'ACTIVE' | 'SUSPENDED',
        isPlatformAdmin: m.isPlatformAdmin,
        joinedAt: m.joinedAt.toISOString(),
      })),
      invitations: invRows.map((i) => ({
        id: i.id,
        organizationId: i.organizationId,
        inviteeEmail: i.inviteeEmail,
        orgRole: i.orgRole as OrgRole,
        status: i.status,
        expiresAt: i.expiresAt.toISOString(),
        createdAt: i.createdAt.toISOString(),
      })),
    };
  }

  async inviteOrAddOrgMember(
    orgId: string,
    input: { email: string; orgRole: OrgRole; expiresInDays?: number | undefined },
    meta: OrgActionMeta,
  ): Promise<{ outcome: 'ADDED' | 'INVITED'; email: string; orgRole: OrgRole }> {
    const normalizedEmail = input.email.trim().toLowerCase();

    const outcome = await this.db.transaction(async (tx) => {
      const [org] = await tx
        .select()
        .from(organizations)
        .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
        .for('update')
        .limit(1);

      if (!org) throw notFound('Organization not found.');
      if (org.status !== 'ACTIVE') {
        throw forbidden('ORGANIZATION_SUSPENDED', 'Organization is currently suspended.');
      }

      const [existingUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, isNull(users.deletedAt)))
        .limit(1);

      const activeMembers = await tx
        .select({ userId: organizationMembers.userId })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, orgId),
            eq(organizationMembers.status, 'ACTIVE'),
          ),
        );

      const alreadyActiveMember =
        existingUser !== undefined && activeMembers.some((m) => m.userId === existingUser.id);

      if (!alreadyActiveMember && !canAddResourceWithinQuota(activeMembers.length, org.maxUsers)) {
        throw conflict(
          'QUOTA_EXCEEDED',
          `Organization user quota reached (${activeMembers.length}/${org.maxUsers}).`,
        );
      }

      if (existingUser) {
        await tx
          .insert(organizationMembers)
          .values({
            organizationId: orgId,
            userId: existingUser.id,
            orgRole: input.orgRole,
            status: 'ACTIVE',
          })
          .onConflictDoUpdate({
            target: [organizationMembers.organizationId, organizationMembers.userId],
            set: { orgRole: input.orgRole, status: 'ACTIVE' },
          });
        return 'ADDED' as const;
      }

      const [dupInvite] = await tx
        .select({ id: organizationInvitations.id })
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.organizationId, orgId),
            sql`LOWER(${organizationInvitations.inviteeEmail}) = ${normalizedEmail}`,
            eq(organizationInvitations.status, 'PENDING'),
          ),
        )
        .limit(1);

      if (dupInvite) {
        throw conflict(
          'DUPLICATE_KEY',
          `An active invitation already exists for ${normalizedEmail}.`,
        );
      }

      const expiresAt = new Date(
        Date.now() + (input.expiresInDays ?? 7) * 24 * 60 * 60 * 1000,
      );
      await tx.insert(organizationInvitations).values({
        organizationId: orgId,
        inviteeEmail: normalizedEmail,
        inviteeUserId: null,
        inviterUserId: meta.actorId,
        orgRole: input.orgRole,
        status: 'PENDING',
        expiresAt,
      });
      return 'INVITED' as const;
    });

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: outcome === 'ADDED' ? 'ORG_MEMBER_ADDED' : 'ORG_INVITATION_CREATED',
      resourceType: 'organization',
      resourceId: orgId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { email: normalizedEmail, orgRole: input.orgRole, outcome },
      severity: 'INFO',
    });

    return { outcome, email: normalizedEmail, orgRole: input.orgRole };
  }

  async updateOrgMember(
    orgId: string,
    targetUserId: string,
    input: { orgRole?: OrgRole | undefined; status?: 'ACTIVE' | 'SUSPENDED' | undefined },
    meta: OrgActionMeta,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const members = await tx
        .select({
          userId: organizationMembers.userId,
          orgRole: organizationMembers.orgRole,
          status: organizationMembers.status,
        })
        .from(organizationMembers)
        .where(eq(organizationMembers.organizationId, orgId))
        .for('update');

      const existing = members.find((m) => m.userId === targetUserId);
      if (!existing) {
        throw notFound('Organization member not found.');
      }

      const nextRole = input.orgRole ?? (existing.orgRole as OrgRole);
      const nextStatus = input.status ?? (existing.status as 'ACTIVE' | 'SUSPENDED');

      const allowed = canModifyOrgAdminMembership(
        members.map((m) => ({
          userId: m.userId,
          orgRole: m.orgRole as OrgRole,
          status: m.status as 'ACTIVE' | 'SUSPENDED',
        })),
        targetUserId,
        { orgRole: nextRole, status: nextStatus },
      );

      if (!allowed) {
        throw badRequest(
          'LAST_ORG_ADMIN_PROTECTED',
          'Cannot demote or suspend the last active Organization Admin.',
        );
      }

      await tx
        .update(organizationMembers)
        .set({ orgRole: nextRole, status: nextStatus })
        .where(
          and(
            eq(organizationMembers.organizationId, orgId),
            eq(organizationMembers.userId, targetUserId),
          ),
        );

      if (nextStatus === 'SUSPENDED') {
        await tx
          .update(userSessions)
          .set({ activeOrganizationId: null })
          .where(
            and(
              eq(userSessions.userId, targetUserId),
              eq(userSessions.activeOrganizationId, orgId),
            ),
          );
      }
    });

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_MEMBER_UPDATED',
      resourceType: 'organization_member',
      resourceId: targetUserId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { orgId, targetUserId, ...input },
      severity: 'INFO',
    });
  }

  async removeOrgMember(
    orgId: string,
    targetUserId: string,
    meta: OrgActionMeta,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const members = await tx
        .select({
          userId: organizationMembers.userId,
          orgRole: organizationMembers.orgRole,
          status: organizationMembers.status,
        })
        .from(organizationMembers)
        .where(eq(organizationMembers.organizationId, orgId))
        .for('update');

      const existing = members.find((m) => m.userId === targetUserId);
      if (!existing) {
        throw notFound('Organization member not found.');
      }

      const allowed = canModifyOrgAdminMembership(
        members.map((m) => ({
          userId: m.userId,
          orgRole: m.orgRole as OrgRole,
          status: m.status as 'ACTIVE' | 'SUSPENDED',
        })),
        targetUserId,
        'REMOVE',
      );
      if (!allowed) {
        throw badRequest(
          'LAST_ORG_ADMIN_PROTECTED',
          'Cannot remove the last active Organization Admin.',
        );
      }

      const orgTeams = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(eq(teams.organizationId, orgId));
      if (orgTeams.length > 0) {
        await tx
          .delete(teamMembers)
          .where(
            and(
              inArray(
                teamMembers.teamId,
                orgTeams.map((t) => t.id),
              ),
              eq(teamMembers.userId, targetUserId),
            ),
          );
      }

      const orgProjects = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.organizationId, orgId));
      if (orgProjects.length > 0) {
        await tx
          .delete(projectMembers)
          .where(
            and(
              inArray(
                projectMembers.projectId,
                orgProjects.map((p) => p.id),
              ),
              eq(projectMembers.userId, targetUserId),
            ),
          );
      }

      await tx
        .delete(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, orgId),
            eq(organizationMembers.userId, targetUserId),
          ),
        );

      await tx
        .update(userSessions)
        .set({ activeOrganizationId: null })
        .where(
          and(
            eq(userSessions.userId, targetUserId),
            eq(userSessions.activeOrganizationId, orgId),
          ),
        );
    });

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_MEMBER_REMOVED',
      resourceType: 'organization_member',
      resourceId: targetUserId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: { orgId, targetUserId },
      severity: 'WARN',
    });
  }

  async revokeOrgInvitation(
    orgId: string,
    invitationId: string,
    meta: OrgActionMeta,
  ): Promise<void> {
    const updated = await this.db
      .update(organizationInvitations)
      .set({ status: 'REVOKED', respondedAt: new Date() })
      .where(
        and(
          eq(organizationInvitations.id, invitationId),
          eq(organizationInvitations.organizationId, orgId),
          eq(organizationInvitations.status, 'PENDING'),
        ),
      )
      .returning({ id: organizationInvitations.id });

    if (updated.length === 0) {
      throw notFound('Pending organization invitation not found.');
    }

    await this.auditService.record({
      organizationId: orgId,
      actorId: meta.actorId,
      eventCategory: 'ORGANIZATION',
      action: 'ORG_INVITATION_REVOKED',
      resourceType: 'organization_invitation',
      resourceId: invitationId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      severity: 'INFO',
    });
  }
}
