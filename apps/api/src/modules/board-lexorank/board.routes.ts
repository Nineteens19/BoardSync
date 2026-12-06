import { moveCardSchema, uuidSchema } from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest } from '../../lib/errors.js';
import type { AuthService } from '../auth/auth.service.js';
import { createAuthGuard } from '../rbac/rbac.guard.js';
import type { BoardService } from './board.service.js';

const boardQuerySchema = z.object({
  iterationId: uuidSchema.optional(),
});

const configureBoardBodySchema = z.object({
  columns: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        name: z.string().trim().min(1).max(50),
        wipLimit: z.number().int().min(0).max(500),
        sortOrder: z.number().int().min(0).max(100),
        mappedState: z.enum(['NEW', 'ACTIVE', 'RESOLVED', 'CLOSED']),
      }),
    )
    .max(20)
    .optional(),
  swimlanes: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        name: z.string().trim().min(1).max(50),
        sortOrder: z.number().int().min(0).max(100),
        isDefault: z.boolean(),
      }),
    )
    .max(20)
    .optional(),
});

export async function registerBoardRoutes(
  app: FastifyInstance,
  authService: AuthService,
  boardService: BoardService,
): Promise<void> {
  const requireAuth = createAuthGuard(authService);

  app.get(
    '/api/v1/projects/:projectId/board',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const query = boardQuerySchema.parse(request.query);
      const snapshot = await boardService.getBoardSnapshot(projectId, request.auth!, query);
      return reply.status(200).send(snapshot);
    },
  );

  app.put(
    '/api/v1/projects/:projectId/board/config',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const projectId = uuidSchema.parse((request.params as { projectId: string }).projectId);
      const body = configureBoardBodySchema.parse(request.body);
      const config = await boardService.configureBoard(projectId, body, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(200).send(config);
    },
  );

  app.patch(
    '/api/v1/work-items/:id/move',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const id = uuidSchema.parse((request.params as { id: string }).id);
      const parsed = moveCardSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid move payload.',
        );
      }
      const result = await boardService.moveCard(id, parsed.data, request.auth!, {
        correlationId: request.id,
        ipAddress: request.ip,
      });
      return reply.status(200).send(result);
    },
  );
}
