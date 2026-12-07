import {
  DEFAULT_ORGANIZATION_ID,
  PolicyEvaluator,
  isResourceInActiveOrg,
  uuidSchema,
  type EffectivePolicy,
} from '@boardsync/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../../db/pool.js';
import { projects } from '../../db/schema.js';
import type { AuditService } from '../audit/audit.service.js';
import { SESSION_COOKIE_NAME, type AuthService } from '../auth/auth.service.js';
import type { RealtimeBoardEvent, RealtimeEventBus } from './event-bus.js';

export interface MinimalWebSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  ping?(): void;
  on?(event: string, listener: (...args: unknown[]) => void): void;
}

const WS_OPEN_STATE = 1;

export interface ConnectedRealtimeClient {
  socket: MinimalWebSocket;
  userId: string;
  projectId: string;
  policy: EffectivePolicy;
  isAlive: boolean;
}

export class RealtimeGateway {
  private readonly rooms = new Map<string, Set<ConnectedRealtimeClient>>();
  private unsubscribeBus: (() => void) | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly eventBus: RealtimeEventBus) {
    this.unsubscribeBus = this.eventBus.subscribe((event) => {
      this.dispatchEvent(event);
    });
  }

  addClient(client: ConnectedRealtimeClient): void {
    let room = this.rooms.get(client.projectId);
    if (!room) {
      room = new Set<ConnectedRealtimeClient>();
      this.rooms.set(client.projectId, room);
    }
    room.add(client);
  }

  removeClient(client: ConnectedRealtimeClient): void {
    const room = this.rooms.get(client.projectId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) {
      this.rooms.delete(client.projectId);
    }
  }

  getConnectedCount(projectId?: string): number {
    if (projectId) {
      return this.rooms.get(projectId)?.size ?? 0;
    }
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  /**
   * Permission-filtered broadcast (BR-WI-05, SECURITY-08, US-21):
   * Verifies `PolicyEvaluator.canViewWorkItem` for each connected client before sending.
   * Clients with `OWN_ONLY` visibility NEVER receive other teammates' card events.
   */
  dispatchEvent(event: RealtimeBoardEvent): number {
    const room = this.rooms.get(event.projectId);
    if (!room || room.size === 0) {
      return 0;
    }

    const serialized = JSON.stringify(event);
    let delivered = 0;

    for (const client of room) {
      if (client.socket.readyState !== WS_OPEN_STATE) {
        continue;
      }

      if (event.type === 'ITEM_UPSERTED') {
        const canView = PolicyEvaluator.canViewWorkItem(
          client.policy,
          {
            id: event.item.id,
            projectId: event.projectId,
            assigneeId: event.item.assigneeId,
          },
          client.userId,
        );
        if (!canView) {
          continue;
        }
      } else if (event.type === 'ITEM_DELETED') {
        const canView = PolicyEvaluator.canViewWorkItem(
          client.policy,
          {
            id: event.itemId,
            projectId: event.projectId,
            assigneeId: event.assigneeId,
          },
          client.userId,
        );
        if (!canView) {
          continue;
        }
      }

      try {
        client.socket.send(serialized);
        delivered += 1;
      } catch {
        this.removeClient(client);
      }
    }

    return delivered;
  }

  startHeartbeat(intervalMs = 30_000): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const client of room) {
          if (!client.isAlive) {
            try {
              client.socket.close(4000, 'Heartbeat timeout');
            } catch {
              // ignore
            }
            this.removeClient(client);
            continue;
          }
          client.isAlive = false;
          try {
            if (client.socket.ping) {
              client.socket.ping();
            } else if (client.socket.readyState === WS_OPEN_STATE) {
              client.socket.send(JSON.stringify({ type: 'PING', ts: Date.now() }));
            }
          } catch {
            this.removeClient(client);
          }
        }
      }
    }, intervalMs);
    this.heartbeatTimer.unref?.();
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unsubscribeBus) {
      this.unsubscribeBus();
      this.unsubscribeBus = null;
    }
    for (const room of this.rooms.values()) {
      for (const client of room) {
        try {
          client.socket.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
    }
    this.rooms.clear();
  }
}

export async function registerRealtimeRoutes(
  app: FastifyInstance,
  authService: AuthService,
  auditService: AuditService,
  gateway: RealtimeGateway,
  db?: Database,
): Promise<void> {
  gateway.startHeartbeat(30_000);

  app.addHook('onClose', async () => {
    gateway.close();
  });

  app.get('/ws/v1/boards/:projectId', { websocket: true }, async (socket, request) => {
    const params = request.params as { projectId?: string };
    const parsedProjectId = uuidSchema.safeParse(params.projectId);
    if (!parsedProjectId.success) {
      socket.close(4400, 'Invalid projectId');
      return;
    }
    const projectId = parsedProjectId.data;

    // SECURITY-08: Verify session cookie, MFA completion, and project visibility before subscribing
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    if (!token) {
      socket.close(4401, 'Authentication required');
      return;
    }

    const session = await authService.resolveSession(token);
    if (!session || !session.mfaVerified) {
      socket.close(4401, 'Valid MFA-verified session required');
      return;
    }

    const activeOrgId =
      session.activeOrganizationId ??
      session.user.activeOrganizationId ??
      DEFAULT_ORGANIZATION_ID;
    const isPlatformAdmin = session.user.isPlatformAdmin === true;

    if (session.activeOrganizationStatus === 'SUSPENDED' && !isPlatformAdmin) {
      socket.close(4403, 'Organization suspended');
      return;
    }

    if (db) {
      const [projRow] = await db
        .select({ organizationId: projects.organizationId })
        .from(projects)
        .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
        .limit(1);
      if (projRow && !isResourceInActiveOrg(activeOrgId, projRow.organizationId)) {
        await auditService.record({
          organizationId: activeOrgId,
          actorId: session.userId,
          eventCategory: 'SECURITY',
          action: 'CROSS_TENANT_ACCESS_DENIED',
          resourceType: 'project',
          resourceId: projectId,
          correlationId: request.id,
          ipAddress: request.ip,
          severity: 'WARN',
        });
        socket.close(4403, 'Forbidden');
        return;
      }
    }

    const policy = PolicyEvaluator.resolveEffectivePolicy(session.user.assignments, {
      isPlatformAdmin,
      activeOrgRole: session.user.activeOrgRole ?? null,
    });
    const visibility = PolicyEvaluator.getEffectiveVisibilityForProject(policy, projectId);
    if (visibility === 'NONE') {
      await auditService.record({
        actorId: session.userId,
        eventCategory: 'SECURITY',
        action: 'WS_AUTHZ_DENIED',
        resourceType: 'project',
        resourceId: projectId,
        correlationId: request.id,
        ipAddress: request.ip,
        severity: 'WARN',
      });
      socket.close(4403, 'Forbidden');
      return;
    }

    const client: ConnectedRealtimeClient = {
      socket: socket as unknown as MinimalWebSocket,
      userId: session.userId,
      projectId,
      policy,
      isAlive: true,
    };
    gateway.addClient(client);

    socket.on('pong', () => {
      client.isAlive = true;
    });

    socket.on('message', (raw: Buffer | string) => {
      client.isAlive = true;
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (text === 'PONG' || text.includes('"PONG"')) {
        return;
      }
      if (text === 'PING' || text.includes('"PING"')) {
        if (socket.readyState === WS_OPEN_STATE) {
          socket.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
        }
      }
    });

    socket.on('close', () => {
      gateway.removeClient(client);
    });

    socket.on('error', () => {
      gateway.removeClient(client);
    });

    if (socket.readyState === WS_OPEN_STATE) {
      socket.send(
        JSON.stringify({
          type: 'CONNECTED',
          projectId,
          visibilityScope: visibility,
          serverTime: new Date().toISOString(),
        }),
      );
    }
  });
}
