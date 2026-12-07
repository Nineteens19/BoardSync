import {
  createOrganizationSchema,
  orgMemberInviteSchema,
  switchOrganizationSchema,
  updateOrgGooglePolicySchema,
  updateOrgMemberSchema,
  updateOrganizationSchema,
  uuidSchema,
} from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from '../auth/auth.service.js';
import {
  createAuthGuard,
  createPermissionGuard,
  createPlatformAdminGuard,
} from '../rbac/rbac.guard.js';
import type { OrganizationsService } from './organizations.service.js';

const orgIdParamSchema = z.object({ orgId: uuidSchema });
const userIdParamSchema = z.object({ userId: uuidSchema });
const idParamSchema = z.object({ id: uuidSchema });

export async function registerOrganizationRoutes(
  app: FastifyInstance,
  authService: AuthService,
  organizationsService: OrganizationsService,
  auditService: AuditService,
): Promise<void> {
  const requireAuthAllowSuspended = createAuthGuard(authService, { allowSuspendedOrg: true });
  const requireAuth = createAuthGuard(authService);
  const requirePlatformAdmin = createPlatformAdminGuard(auditService);
  const requireOrgSettings = createPermissionGuard(auditService, 'org.manage_settings');
  const requireOrgMembers = createPermissionGuard(auditService, 'org.manage_members');

  // Platform Super Admin routes
  app.get(
    '/api/v1/platform/organizations',
    { preHandler: [requireAuthAllowSuspended, requirePlatformAdmin] },
    async (_request, reply) => {
      const organizations = await organizationsService.listPlatformOrganizations();
      return reply.status(200).send({ organizations });
    },
  );

  app.post(
    '/api/v1/platform/organizations',
    { preHandler: [requireAuthAllowSuspended, requirePlatformAdmin] },
    async (request, reply) => {
      const body = createOrganizationSchema.parse(request.body);
      const result = await organizationsService.createOrganization(body, {
        actorId: request.auth!.userId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(201).send(result);
    },
  );

  app.patch(
    '/api/v1/platform/organizations/:orgId',
    { preHandler: [requireAuthAllowSuspended, requirePlatformAdmin] },
    async (request, reply) => {
      const { orgId } = orgIdParamSchema.parse(request.params);
      const body = updateOrganizationSchema.parse(request.body);
      const organization = await organizationsService.updateOrganization(orgId, body, {
        actorId: request.auth!.userId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ organization });
    },
  );

  // User Organization Context & Switcher routes
  app.get(
    '/api/v1/organizations/me',
    { preHandler: [requireAuthAllowSuspended] },
    async (request, reply) => {
      const organizations = await organizationsService.listAccessibleOrganizations(
        request.auth!.userId,
        request.auth!.isPlatformAdmin,
      );
      return reply.status(200).send({
        activeOrganizationId: request.auth!.activeOrganizationId,
        organizations,
      });
    },
  );

  app.post(
    '/api/v1/organizations/switch',
    {
      preHandler: [requireAuthAllowSuspended],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = switchOrganizationSchema.parse(request.body);
      const result = await organizationsService.switchOrganization(
        request.auth!.sessionId,
        request.auth!.userId,
        body.organizationId,
        request.auth!.isPlatformAdmin,
        {
          ipAddress: request.ip,
          correlationId: request.id,
        },
      );
      return reply.status(200).send(result);
    },
  );

  // Active Organization Admin routes
  app.get(
    '/api/v1/organizations/current',
    { preHandler: [requireAuth, requireOrgSettings] },
    async (request, reply) => {
      const organization = await organizationsService.getCurrentOrganizationDetails(
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send({ organization });
    },
  );

  app.patch(
    '/api/v1/organizations/current/google-policy',
    { preHandler: [requireAuth, requireOrgSettings] },
    async (request, reply) => {
      const body = updateOrgGooglePolicySchema.parse(request.body);
      const organization = await organizationsService.updateCurrentOrgGooglePolicy(
        request.auth!.activeOrganizationId,
        body,
        {
          actorId: request.auth!.userId,
          ipAddress: request.ip,
          correlationId: request.id,
        },
      );
      return reply.status(200).send({ organization });
    },
  );

  app.get(
    '/api/v1/organizations/current/members',
    { preHandler: [requireAuth, requireOrgMembers] },
    async (request, reply) => {
      const data = await organizationsService.listOrgMembersAndInvitations(
        request.auth!.activeOrganizationId,
      );
      return reply.status(200).send(data);
    },
  );

  app.post(
    '/api/v1/organizations/current/members',
    { preHandler: [requireAuth, requireOrgMembers] },
    async (request, reply) => {
      const body = orgMemberInviteSchema.parse(request.body);
      const result = await organizationsService.inviteOrAddOrgMember(
        request.auth!.activeOrganizationId,
        body,
        {
          actorId: request.auth!.userId,
          ipAddress: request.ip,
          correlationId: request.id,
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.patch(
    '/api/v1/organizations/current/members/:userId',
    { preHandler: [requireAuth, requireOrgMembers] },
    async (request, reply) => {
      const { userId } = userIdParamSchema.parse(request.params);
      const body = updateOrgMemberSchema.parse(request.body);
      await organizationsService.updateOrgMember(request.auth!.activeOrganizationId, userId, body, {
        actorId: request.auth!.userId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'UPDATED' });
    },
  );

  app.delete(
    '/api/v1/organizations/current/members/:userId',
    { preHandler: [requireAuth, requireOrgMembers] },
    async (request, reply) => {
      const { userId } = userIdParamSchema.parse(request.params);
      await organizationsService.removeOrgMember(request.auth!.activeOrganizationId, userId, {
        actorId: request.auth!.userId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'REMOVED' });
    },
  );

  app.delete(
    '/api/v1/organizations/current/invitations/:id',
    { preHandler: [requireAuth, requireOrgMembers] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      await organizationsService.revokeOrgInvitation(request.auth!.activeOrganizationId, id, {
        actorId: request.auth!.userId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'REVOKED' });
    },
  );
}
