import { isoDateSchema, uuidSchema, workItemCommentSchema } from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest } from '../../lib/errors.js';
import type { AuthService } from '../auth/auth.service.js';
import { createAuthGuard } from '../rbac/rbac.guard.js';
import type { WorkItemsService } from './work-items.service.js';

const workItemTypeSchema = z.enum(['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG']);
const bugLevelSchema = z.enum(['TASK_LEVEL', 'STORY_LEVEL']).nullable();
const workItemStateSchema = z.enum(['NEW', 'ACTIVE', 'RESOLVED', 'CLOSED']);

const createWorkItemBodySchema = z.object({
  type: workItemTypeSchema,
  bugLevel: bugLevelSchema.optional(),
  parentId: uuidSchema.nullable().optional(),
  iterationId: uuidSchema.nullable().optional(),
  columnId: uuidSchema.nullable().optional(),
  swimlaneId: uuidSchema.nullable().optional(),
  assigneeId: uuidSchema.nullable().optional(),
  title: z.string().trim().min(1).max(255),
  description: z.string().max(20_000).optional(),
  acceptanceCriteria: z.string().max(20_000).optional(),
  valueArea: z.enum(['BUSINESS', 'ARCHITECTURAL']).optional(),
  priority: z.number().int().min(1).max(4).optional(),
  activity: z.string().trim().min(1).max(50).optional(),
  storyPoints: z.number().min(0).max(999).optional(),
  originalEstimate: z.number().min(0).max(999).optional(),
  completedWork: z.number().min(0).max(999).optional(),
  remainingWork: z.number().min(0).max(999).optional(),
  plannedStartDate: isoDateSchema.nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
});

const updateWorkItemBodySchema = z.object({
  parentId: uuidSchema.nullable().optional(),
  iterationId: uuidSchema.nullable().optional(),
  columnId: uuidSchema.nullable().optional(),
  swimlaneId: uuidSchema.nullable().optional(),
  assigneeId: uuidSchema.nullable().optional(),
  bugLevel: bugLevelSchema.optional(),
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().max(20_000).optional(),
  acceptanceCriteria: z.string().max(20_000).optional(),
  valueArea: z.enum(['BUSINESS', 'ARCHITECTURAL']).optional(),
  priority: z.number().int().min(1).max(4).optional(),
  state: workItemStateSchema.optional(),
  activity: z.string().trim().min(1).max(50).optional(),
  storyPoints: z.number().min(0).max(999).optional(),
  originalEstimate: z.number().min(0).max(999).optional(),
  completedWork: z.number().min(0).max(999).optional(),
  remainingWork: z.number().min(0).max(999).optional(),
  plannedStartDate: isoDateSchema.nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  version: z.number().int().min(1).optional(),
});

const listQuerySchema = z.object({
  iterationId: uuidSchema.optional(),
  type: workItemTypeSchema.optional(),
  assigneeId: uuidSchema.optional(),
  search: z.string().max(200).optional(),
});

export async function registerWorkItemRoutes(
  app: FastifyInstance,
  authService: AuthService,
  workItemsService: WorkItemsService,
): Promise<void> {
  const requireAuth = createAuthGuard(authService);

  app.get(
    '/api/v1/projects/:projectId/work-items',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const query = listQuerySchema.parse(request.query);
      const data = await workItemsService.listProjectWorkItems(projectId, request.auth!, query);
      return reply.status(200).send(data);
    },
  );

  app.post(
    '/api/v1/projects/:projectId/work-items',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const body = createWorkItemBodySchema.parse(request.body);
      const item = await workItemsService.createWorkItem(
        { projectId, ...body },
        request.auth!,
        { correlationId: request.id, ipAddress: request.ip },
      );
      return reply.status(201).send({ item });
    },
  );

  app.get('/api/v1/work-items/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const item = await workItemsService.getWorkItemById(id, request.auth!);
    return reply.status(200).send({ item });
  });

  app.patch('/api/v1/work-items/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const body = updateWorkItemBodySchema.parse(request.body);
    const item = await workItemsService.updateWorkItem(id, body, request.auth!, {
      correlationId: request.id,
      ipAddress: request.ip,
    });
    return reply.status(200).send({ item });
  });

  app.delete('/api/v1/work-items/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const result = await workItemsService.softDeleteWorkItem(id, request.auth!, {
      correlationId: request.id,
      ipAddress: request.ip,
    });
    return reply.status(200).send(result);
  });

  app.get(
    '/api/v1/projects/:projectId/hygiene/orphans',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const issues = await workItemsService.runOrphanCheck(projectId, request.auth!);
      return reply.status(200).send({ issues });
    },
  );

  app.get(
    '/api/v1/work-items/:id/comments',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const comments = await workItemsService.listComments(id, request.auth!);
      return reply.status(200).send({ comments });
    },
  );

  app.post(
    '/api/v1/work-items/:id/comments',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const parsed = workItemCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid comment.');
      }
      const comment = await workItemsService.addComment(id, parsed.data.body, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(201).send({ comment });
    },
  );

  app.get(
    '/api/v1/work-items/:id/history',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const history = await workItemsService.listHistory(id, request.auth!);
      return reply.status(200).send({ history });
    },
  );
}
