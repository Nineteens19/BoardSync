import {
  createRoleSchema,
  permissionKeySchema,
  uuidSchema,
  visibilityScopeSchema,
} from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { createAuthGuard, createPermissionGuard } from './rbac.guard.js';
import type { RbacService } from './rbac.service.js';

const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  visibilityScope: visibilityScopeSchema.optional(),
  permissions: z.array(permissionKeySchema).min(1).optional(),
});

export async function registerRbacRoutes(
  app: FastifyInstance,
  authService: AuthService,
  rbacService: RbacService,
  auditService: AuditService,
): Promise<void> {
  const requireAuth = createAuthGuard(authService);
  const requireManageRoles = createPermissionGuard(auditService, 'admin.manage_roles');
  const requireViewAudit = createPermissionGuard(auditService, 'admin.view_audit_logs');

  app.get('/api/v1/roles', { preHandler: [requireAuth] }, async (request, reply) => {
    const data = await rbacService.listRoles(request.auth!.activeOrganizationId);
    return reply.status(200).send({ roles: data });
  });

  app.post(
    '/api/v1/roles',
    { preHandler: [requireAuth, requireManageRoles] },
    async (request, reply) => {
      const body = createRoleSchema.parse(request.body);
      const created = await rbacService.createCustomRole(
        request.auth!.userId,
        body,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
        request.auth!.isPlatformAdmin,
      );
      return reply.status(201).send({ role: created });
    },
  );

  app.patch(
    '/api/v1/roles/:roleId',
    { preHandler: [requireAuth, requireManageRoles] },
    async (request, reply) => {
      const { roleId } = z.object({ roleId: uuidSchema }).parse(request.params);
      const body = updateRoleSchema.parse(request.body);
      const patch: Partial<{
        name: string;
        description: string;
        visibilityScope: 'OWN_ONLY' | 'TEAM_ONLY' | 'ALL_TEAMS';
        permissions: typeof body.permissions extends Array<infer T> | undefined ? T[] : never;
      }> = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.description !== undefined) patch.description = body.description;
      if (body.visibilityScope !== undefined) patch.visibilityScope = body.visibilityScope;
      if (body.permissions !== undefined) patch.permissions = body.permissions;
      const updated = await rbacService.updateCustomRole(
        request.auth!.userId,
        roleId,
        patch,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
        request.auth!.isPlatformAdmin,
      );
      return reply.status(200).send({ role: updated });
    },
  );

  app.delete(
    '/api/v1/roles/:roleId',
    { preHandler: [requireAuth, requireManageRoles] },
    async (request, reply) => {
      const { roleId } = z.object({ roleId: uuidSchema }).parse(request.params);
      await rbacService.deleteCustomRole(
        request.auth!.userId,
        roleId,
        request.id,
        request.ip,
        request.auth!.activeOrganizationId,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    '/api/v1/admin/audit-logs',
    { preHandler: [requireAuth, requireViewAudit] },
    async (request, reply) => {
      const query = z
        .object({
          limit: z.coerce.number().int().min(1).max(250).default(100),
          scope: z.enum(['org', 'all']).optional(),
          organizationId: uuidSchema.optional(),
        })
        .parse(request.query);
      const canQueryAll = request.auth!.isPlatformAdmin;
      const scopeAllOrgs = canQueryAll && query.scope === 'all' && !query.organizationId;
      const targetOrgId = canQueryAll
        ? (query.organizationId ?? request.auth!.activeOrganizationId)
        : request.auth!.activeOrganizationId;
      const logs = await rbacService.listAuditLogs(query.limit, {
        organizationId: targetOrgId,
        scopeAllOrgs,
      });
      return reply.status(200).send({ logs });
    },
  );
}
