import crypto from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppEnv } from './config/env.js';
import type { Database } from './db/pool.js';
import { AuditService } from './modules/audit/audit.service.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { registerGoogleOAuthRoutes } from './modules/auth/google-oauth.routes.js';
import { GoogleOAuthService } from './modules/auth/google-oauth.service.js';
import { registerBoardRoutes } from './modules/board-lexorank/board.routes.js';
import { BoardService } from './modules/board-lexorank/board.service.js';
import { registerOrganizationRoutes } from './modules/organizations/organizations.routes.js';
import { OrganizationsService } from './modules/organizations/organizations.service.js';
import { registerProjectRoutes } from './modules/projects/projects.routes.js';
import { ProjectsService } from './modules/projects/projects.service.js';
import { registerRbacRoutes } from './modules/rbac/rbac.routes.js';
import { RbacService } from './modules/rbac/rbac.service.js';
import {
  InMemoryEventBus,
  PgNotifyEventBus,
  type RealtimeEventBus,
} from './modules/realtime/event-bus.js';
import { RealtimeGateway, registerRealtimeRoutes } from './modules/realtime/realtime.gateway.js';
import { registerSprintRoutes } from './modules/sprints-capacity/sprints.routes.js';
import { SprintsService } from './modules/sprints-capacity/sprints.service.js';
import { registerWorkItemRoutes } from './modules/work-items/work-items.routes.js';
import { WorkItemsService } from './modules/work-items/work-items.service.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { createLoggerOptions } from './plugins/logger.js';
import { registerObservability } from './plugins/observability.js';
import { registerSecurityPlugins } from './plugins/security-headers.js';

export interface BuildAppDeps {
  env: AppEnv;
  pool: Pick<Pool, 'query'>;
  db: Database;
  eventBus?: RealtimeEventBus;
  fetchImpl?: typeof fetch;
}

export async function buildApp(deps: BuildAppDeps): Promise<{
  app: FastifyInstance;
  auditService: AuditService;
  authService: AuthService;
  googleOAuthService: GoogleOAuthService;
  rbacService: RbacService;
  organizationsService: OrganizationsService;
  projectsService: ProjectsService;
  workItemsService: WorkItemsService;
  boardService: BoardService;
  sprintsService: SprintsService;
  eventBus: RealtimeEventBus;
  realtimeGateway: RealtimeGateway;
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

  await app.register(fastifyCookie, {
    secret: deps.env.SESSION_SECRET,
  });
  await app.register(fastifyWebsocket, {
    options: {
      maxPayload: 65_536, // 64 KB max WS frame payload
    },
  });
  await registerSecurityPlugins(app, deps.env);
  registerErrorHandler(app);
  await registerObservability(app, deps.pool, deps.env.APP_VERSION);

  const eventBus: RealtimeEventBus =
    deps.eventBus ??
    (deps.env.NODE_ENV === 'test'
      ? new InMemoryEventBus()
      : new PgNotifyEventBus(deps.pool, deps.env, app.log));

  app.addHook('onClose', async () => {
    await eventBus.close();
  });

  const auditService = new AuditService(deps.db, app.log, deps.env.ALERT_WEBHOOK_URL);
  const rbacService = new RbacService(deps.db, auditService);
  const authService = new AuthService(deps.db, deps.env, rbacService, auditService);
  const googleOAuthService = new GoogleOAuthService(
    deps.db,
    deps.env,
    authService,
    auditService,
    app.log,
    deps.fetchImpl,
  );
  const organizationsService = new OrganizationsService(deps.db, auditService);
  const projectsService = new ProjectsService(deps.db, authService, rbacService, auditService);
  const workItemsService = new WorkItemsService(deps.db, auditService, eventBus);
  const boardService = new BoardService(deps.db, workItemsService, auditService, eventBus);
  const sprintsService = new SprintsService(deps.db, auditService, eventBus);
  const realtimeGateway = new RealtimeGateway(eventBus);

  await registerAuthRoutes(app, authService, deps.env);
  await registerGoogleOAuthRoutes(app, authService, googleOAuthService, deps.env);
  await registerOrganizationRoutes(app, authService, organizationsService, auditService);
  await registerRbacRoutes(app, authService, rbacService, auditService);
  await registerProjectRoutes(app, authService, projectsService, auditService);
  await registerWorkItemRoutes(app, authService, workItemsService);
  await registerBoardRoutes(app, authService, boardService);
  await registerSprintRoutes(app, authService, sprintsService);
  await registerRealtimeRoutes(app, authService, auditService, realtimeGateway, deps.db);

  return {
    app,
    auditService,
    authService,
    googleOAuthService,
    rbacService,
    organizationsService,
    projectsService,
    workItemsService,
    boardService,
    sprintsService,
    eventBus,
    realtimeGateway,
  };
}
