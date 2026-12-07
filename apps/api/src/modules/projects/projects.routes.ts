import {
  createProjectSchema,
  inviteMemberSchema,
  localeSchema,
  uuidSchema,
} from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { createAuthGuard, createPermissionGuard } from '../rbac/rbac.guard.js';
import type { ProjectsService } from './projects.service.js';

const createUserBodySchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(120),
  locale: localeSchema.optional(),
  defaultDailyHours: z.number().min(0.5).max(24).optional(),
  globalRoleId: uuidSchema.optional(),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

const adminResetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(''),
});

const updateTeamSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
});

const assignTeamMemberSchema = z.object({
  userId: uuidSchema,
  roleId: uuidSchema,
});

const respondInvitationSchema = z.object({
  decision: z.enum(['ACCEPTED', 'DECLINED']),
});

const addProjectTeamSchema = z.object({
  teamId: uuidSchema,
  roleId: uuidSchema.optional(),
});

export async function registerProjectRoutes(
  app: FastifyInstance,
  authService: AuthService,
  projectsService: ProjectsService,
  auditService: AuditService,
): Promise<void> {
  const requireAuth = createAuthGuard(authService);
  const requireManageUsers = createPermissionGuard(auditService, 'admin.manage_users');
  const requireManageTeams = createPermissionGuard(auditService, 'admin.manage_teams');
  const requireInviteInProject = createPermissionGuard(
    auditService,
    'project.invite_member',
    (req) => (req.params as { projectId?: string }).projectId,
  );
  const requireDeleteProject = createPermissionGuard(
    auditService,
    'project.delete',
    (req) => (req.params as { projectId?: string }).projectId,
  );

  // Admin Users
  app.get(
    '/api/v1/admin/users',
    { preHandler: [requireAuth, requireManageUsers] },
    async (request, reply) => {
      const list = await projectsService.listUsers(request.auth!.activeOrganizationId);
      return reply.status(200).send({ users: list });
    },
  );

  app.post(
    '/api/v1/admin/users',
    { preHandler: [requireAuth, requireManageUsers] },
    async (request, reply) => {
      const body = createUserBodySchema.parse(request.body);
      const userInput: {
        email: string;
        password: string;
        displayName: string;
        locale?: 'th' | 'en';
        defaultDailyHours?: number;
        globalRoleId?: string;
      } = {
        email: body.email,
        password: body.password,
        displayName: body.displayName,
      };
      if (body.locale !== undefined) userInput.locale = body.locale;
      if (body.defaultDailyHours !== undefined) userInput.defaultDailyHours = body.defaultDailyHours;
      if (body.globalRoleId !== undefined) userInput.globalRoleId = body.globalRoleId;
      const created = await projectsService.createUser(
        request.auth!.userId,
        userInput,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(201).send({ user: created });
    },
  );

  app.patch(
    '/api/v1/admin/users/:userId/status',
    { preHandler: [requireAuth, requireManageUsers] },
    async (request, reply) => {
      const { userId } = z.object({ userId: uuidSchema }).parse(request.params);
      const body = updateUserStatusSchema.parse(request.body);
      await projectsService.updateUserStatus(
        request.auth!.userId,
        userId,
        body.isActive,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ status: 'UPDATED' });
    },
  );

  app.patch(
    '/api/v1/admin/users/:userId/password',
    { preHandler: [requireAuth, requireManageUsers] },
    async (request, reply) => {
      const { userId } = z.object({ userId: uuidSchema }).parse(request.params);
      const body = adminResetPasswordSchema.parse(request.body);
      await projectsService.adminResetUserPassword(
        request.auth!.userId,
        userId,
        body.newPassword,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ status: 'PASSWORD_RESET' });
    },
  );

  // Active User Directory for Invite Autocomplete
  app.get('/api/v1/users/directory', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = z.object({ q: z.string().max(100).default('') }).parse(request.query);
    const list = await projectsService.searchUserDirectory(
      query.q,
      request.auth!.activeOrganizationId,
    );
    return reply.status(200).send({ users: list });
  });

  // Teams
  app.get('/api/v1/teams', { preHandler: [requireAuth] }, async (request, reply) => {
    const list = await projectsService.listTeams(
      request.auth!.userId,
      request.auth!.policy,
      request.auth!.activeOrganizationId,
    );
    return reply.status(200).send({ teams: list });
  });

  app.post(
    '/api/v1/teams',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const body = createTeamSchema.parse(request.body);
      const created = await projectsService.createTeam(
        request.auth!.userId,
        body,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(201).send({ team: created });
    },
  );

  app.patch(
    '/api/v1/teams/:teamId',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const { teamId } = z.object({ teamId: uuidSchema }).parse(request.params);
      const body = updateTeamSchema.parse(request.body);
      const updated = await projectsService.updateTeam(
        request.auth!.userId,
        teamId,
        body,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ team: updated });
    },
  );

  app.delete(
    '/api/v1/teams/:teamId',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const { teamId } = z.object({ teamId: uuidSchema }).parse(request.params);
      await projectsService.deleteTeam(
        request.auth!.userId,
        teamId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    '/api/v1/teams/:teamId/members',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const { teamId } = z.object({ teamId: uuidSchema }).parse(request.params);
      const members = await projectsService.listTeamMembers(
        teamId,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ members });
    },
  );

  app.post(
    '/api/v1/teams/:teamId/members',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const { teamId } = z.object({ teamId: uuidSchema }).parse(request.params);
      const body = assignTeamMemberSchema.parse(request.body);
      await projectsService.addTeamMember(
        request.auth!.userId,
        teamId,
        body.userId,
        body.roleId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ status: 'ASSIGNED' });
    },
  );

  app.delete(
    '/api/v1/teams/:teamId/members/:userId',
    { preHandler: [requireAuth, requireManageTeams] },
    async (request, reply) => {
      const { teamId, userId } = z
        .object({ teamId: uuidSchema, userId: uuidSchema })
        .parse(request.params);
      await projectsService.removeTeamMember(
        request.auth!.userId,
        teamId,
        userId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(204).send();
    },
  );

  // Projects
  app.get('/api/v1/projects', { preHandler: [requireAuth] }, async (request, reply) => {
    const list = await projectsService.listAccessibleProjects(
      request.auth!.userId,
      request.auth!.policy,
      request.auth!.activeOrganizationId,
    );
    return reply.status(200).send({ projects: list });
  });

  app.post('/api/v1/projects', { preHandler: [requireAuth] }, async (request, reply) => {
    const body = createProjectSchema.parse(request.body);
    const projectInput: {
      teamId: string;
      projectKey: string;
      name: string;
      description: string;
      defaultBugMode: 'TASK_LEVEL' | 'STORY_LEVEL';
      syncTeamMembers?: boolean;
      targetStartDate?: string | null;
      targetEndDate?: string | null;
    } = {
      teamId: body.teamId,
      projectKey: body.projectKey,
      name: body.name,
      description: body.description,
      defaultBugMode: body.defaultBugMode,
      syncTeamMembers: body.syncTeamMembers,
    };
    if (body.targetStartDate !== undefined) projectInput.targetStartDate = body.targetStartDate;
    if (body.targetEndDate !== undefined) projectInput.targetEndDate = body.targetEndDate;
    const created = await projectsService.createProject(
      request.auth!.userId,
      request.auth!.policy,
      projectInput,
      request.id,
      request.ip,
      request.auth!.activeOrganizationId,
    );
    return reply.status(201).send({ project: created });
  });

  app.delete(
    '/api/v1/projects/:projectId',
    { preHandler: [requireAuth, requireDeleteProject] },
    async (request, reply) => {
      const { projectId } = z.object({ projectId: uuidSchema }).parse(request.params);
      await projectsService.deleteProject(
        request.auth!.userId,
        projectId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    '/api/v1/projects/:projectId/members',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { projectId } = z.object({ projectId: uuidSchema }).parse(request.params);
      const members = await projectsService.listProjectMembers(
        request.auth!.policy,
        projectId,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ members });
    },
  );

  app.post(
    '/api/v1/projects/:projectId/members/team',
    { preHandler: [requireAuth, requireInviteInProject] },
    async (request, reply) => {
      const { projectId } = z.object({ projectId: uuidSchema }).parse(request.params);
      const body = addProjectTeamSchema.parse(request.body);
      const result = await projectsService.addTeamMembersToProject(
        request.auth!.userId,
        request.auth!.policy,
        projectId,
        body,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send(result);
    },
  );

  // Invitations
  app.get(
    '/api/v1/projects/:projectId/invitations',
    { preHandler: [requireAuth, requireInviteInProject] },
    async (request, reply) => {
      const { projectId } = z.object({ projectId: uuidSchema }).parse(request.params);
      const invitations = await projectsService.listProjectInvitations(
        projectId,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ invitations });
    },
  );

  app.post(
    '/api/v1/projects/:projectId/invitations',
    { preHandler: [requireAuth, requireInviteInProject] },
    async (request, reply) => {
      const { projectId } = z.object({ projectId: uuidSchema }).parse(request.params);
      const body = inviteMemberSchema.parse(request.body);
      const invitation = await projectsService.inviteMemberToProject(
        request.auth!.userId,
        request.auth!.policy,
        projectId,
        body,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(201).send({ invitation });
    },
  );

  app.delete(
    '/api/v1/projects/:projectId/invitations/:invitationId',
    { preHandler: [requireAuth, requireInviteInProject] },
    async (request, reply) => {
      const { projectId, invitationId } = z
        .object({ projectId: uuidSchema, invitationId: uuidSchema })
        .parse(request.params);
      await projectsService.revokeInvitation(
        request.auth!.userId,
        projectId,
        invitationId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(204).send();
    },
  );

  app.get('/api/v1/invitations/me', { preHandler: [requireAuth] }, async (request, reply) => {
    const invitations = await projectsService.listMyPendingInvitations(
      request.auth!.userId,
      request.auth!.activeOrganizationId,
    );
    return reply.status(200).send({ invitations });
  });

  app.post(
    '/api/v1/invitations/:invitationId/respond',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { invitationId } = z.object({ invitationId: uuidSchema }).parse(request.params);
      const body = respondInvitationSchema.parse(request.body);
      const result = await projectsService.respondToInvitation(
        request.auth!.userId,
        invitationId,
        body.decision,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send(result);
    },
  );
}
