import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppEnv } from './config/env.js';
import type { Database } from './db/pool.js';
import { AuditService } from './modules/audit/audit.service.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { createLoggerOptions } from './plugins/logger.js';
import { registerObservability } from './plugins/observability.js';
import { registerSecurityPlugins } from './plugins/security-headers.js';

export interface BuildAppDeps {
  env: AppEnv;
  pool: Pick<Pool, 'query'>;
  db: Database;
}

export async function buildApp(deps: BuildAppDeps): Promise<{
  app: FastifyInstance;
  auditService: AuditService;
}> {
  const app = Fastify({
    logger: createLoggerOptions(deps.env),
    bodyLimit: 1_048_576, // 1 MB max JSON payload (SECURITY-05)
    trustProxy: true,
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      if (typeof incoming === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
        return incoming;
      }
      return crypto.randomUUID();
    },
  });

  await registerSecurityPlugins(app, deps.env);
  registerErrorHandler(app);
  await registerObservability(app, deps.pool, deps.env.APP_VERSION);

  const auditService = new AuditService(deps.db, app.log, deps.env.ALERT_WEBHOOK_URL);

  return { app, auditService };
}
