import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

export function registerErrorHandler(app: FastifyInstance): void {
  // SECURITY-15: Global fail-closed error handler — never expose stack traces or SQL details
  app.setErrorHandler((error, request, reply) => {
    const correlationId = request.id;

    if (error instanceof ZodError) {
      request.log.warn({ err: error, correlationId }, 'Validation error');
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Input validation failed.',
          correlationId,
        },
      });
    }

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error, correlationId }, 'Application error');
      } else {
        request.log.warn({ code: error.code, statusCode: error.statusCode, correlationId }, error.message);
      }
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.exposeMessage ? error.message : 'An internal error occurred.',
          correlationId,
        },
      });
    }

    const fastifyErr = error as { statusCode?: number; code?: string };
    if (fastifyErr.statusCode === 413) {
      return reply.status(413).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request payload exceeds allowed size limit.',
          correlationId,
        },
      });
    }

    request.log.error({ err: error, correlationId }, 'Unhandled error');
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred. Please contact support with the correlation ID.',
        correlationId,
      },
    });
  });
}
