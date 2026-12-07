import { isoDateSchema, uuidSchema } from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthService } from '../auth/auth.service.js';
import { createAuthGuard } from '../rbac/rbac.guard.js';
import type { SprintsService } from './sprints.service.js';

const sprintStatusSchema = z.enum(['PLANNED', 'ACTIVE', 'COMPLETED']);

const createSprintBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  status: sprintStatusSchema.optional(),
});

const updateSprintBodySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  status: sprintStatusSchema.optional(),
});

const upsertCapacityBodySchema = z.object({
  userId: uuidSchema,
  dailyHours: z.number().min(0).max(24),
  activity: z.string().trim().min(1).max(50).default('Development'),
  memberOffDates: z
    .array(
      z.object({
        offDate: isoDateSchema,
        description: z.string().max(255).optional(),
      }),
    )
    .max(60)
    .optional(),
});

const teamDayOffBodySchema = z.object({
  offDate: isoDateSchema,
  description: z.string().max(255).optional(),
});

const copyCapacityBodySchema = z.object({
  sourceSprintId: uuidSchema,
});

const moveStorySprintBodySchema = z.object({
  iterationId: uuidSchema.nullable(),
});

const reassignBodySchema = z.object({
  assigneeId: uuidSchema.nullable(),
});

const overlapQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  days: z.coerce.number().int().min(1).max(90).optional(),
});

const teamRadarQuerySchema = overlapQuerySchema.extend({
  projectId: uuidSchema.optional(),
});

const analyticsQuerySchema = z.object({
  sprintId: uuidSchema.optional(),
});

export async function registerSprintRoutes(
  app: FastifyInstance,
  authService: AuthService,
  sprintsService: SprintsService,
): Promise<void> {
  const requireAuth = createAuthGuard(authService);

  // Sprints CRUD
  app.get(
    '/api/v1/projects/:projectId/sprints',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const sprints = await sprintsService.listProjectSprints(projectId, request.auth!);
      return reply.status(200).send({ sprints });
    },
  );

  app.post(
    '/api/v1/projects/:projectId/sprints',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const body = createSprintBodySchema.parse(request.body);
      const sprint = await sprintsService.createSprint(projectId, body, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(201).send({ sprint });
    },
  );

  app.patch('/api/v1/sprints/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const body = updateSprintBodySchema.parse(request.body);
    const sprint = await sprintsService.updateSprint(id, body, request.auth!, {
      correlationId: request.id,
      ipAddress: request.ip,
    });
    return reply.status(200).send({ sprint });
  });

  app.delete('/api/v1/sprints/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const result = await sprintsService.deleteSprint(id, request.auth!, {
      correlationId: request.id,
      ipAddress: request.ip,
    });
    return reply.status(200).send(result);
  });

  // Sprint Capacity, Days Off & Copy Capacity (US-12, US-13)
  app.get(
    '/api/v1/sprints/:id/capacity',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const data = await sprintsService.getSprintCapacity(id, request.auth!);
      return reply.status(200).send(data);
    },
  );

  app.put(
    '/api/v1/sprints/:id/capacity',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const body = upsertCapacityBodySchema.parse(request.body);
      const res = await sprintsService.upsertMemberCapacity(id, body, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(200).send(res);
    },
  );

  app.post(
    '/api/v1/sprints/:id/team-days-off',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const body = teamDayOffBodySchema.parse(request.body);
      const dayOff = await sprintsService.addTeamDayOff(id, body, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(201).send({ dayOff });
    },
  );

  app.post(
    '/api/v1/sprints/:id/capacity/copy',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const body = copyCapacityBodySchema.parse(request.body);
      const result = await sprintsService.copyCapacityFromSprint(
        id,
        body.sourceSprintId,
        request.auth!,
        { correlationId: request.id, ipAddress: request.ip },
      );
      return reply.status(200).send(result);
    },
  );

  // Atomic Story + Child Tasks Sprint Move & Drag-to-Reassign (US-14)
  app.post(
    '/api/v1/work-items/:id/move-sprint',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const body = moveStorySprintBodySchema.parse(request.body);
      const result = await sprintsService.moveStoryToSprint(id, body.iterationId, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(200).send(result);
    },
  );

  app.patch(
    '/api/v1/work-items/:id/reassign',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const body = reassignBodySchema.parse(request.body);
      const item = await sprintsService.reassignWorkItem(id, body.assigneeId, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(200).send({ item });
    },
  );

  // Personal My Work & Cross-Project Overlap Timeline (US-24, US-25)
  app.get('/api/v1/my-work', { preHandler: [requireAuth] }, async (request, reply) => {
    const data = await sprintsService.getMyWorkGroupedByProject(request.auth!);
    return reply.status(200).send(data);
  });

  app.get(
    '/api/v1/my-work/overlap-timeline',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const query = overlapQuerySchema.parse(request.query);
      const timeline = await sprintsService.getOverlapTimeline(
        request.auth!.userId,
        request.auth!,
        query,
      );
      return reply.status(200).send({ timeline });
    },
  );

  app.get(
    '/api/v1/users/:userId/overlap-timeline',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = uuidSchema.parse((request.params as { userId: string }).userId);
      const query = overlapQuerySchema.parse(request.query);
      const timeline = await sprintsService.getOverlapTimeline(userId, request.auth!, query);
      return reply.status(200).send({ timeline });
    },
  );

  // PM / Lead Team Workload Radar (Priority-sorted cross-project member load & alerts)
  app.get(
    '/api/v1/team-workload/radar',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const query = teamRadarQuerySchema.parse(request.query);
      const radar = await sprintsService.getTeamWorkloadRadar(request.auth!, query);
      return reply.status(200).send(radar);
    },
  );

  // Sprint Analytics & Portfolio Rollup (US-15)
  app.get(
    '/api/v1/projects/:projectId/analytics',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const query = analyticsQuerySchema.parse(request.query);
      const analytics = await sprintsService.getSprintAnalytics(
        projectId,
        query.sprintId,
        request.auth!,
      );
      return reply.status(200).send(analytics);
    },
  );

  app.get(
    '/api/v1/analytics/portfolio',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const nodes = await sprintsService.getPortfolioRollup(request.auth!);
      return reply.status(200).send({ nodes });
    },
  );
}
