import fs from 'node:fs';
import pg, { type Client as PgClient, type ClientConfig, type Pool } from 'pg';
import type { FastifyBaseLogger } from 'fastify';
import type { AppEnv } from '../../config/env.js';

const { Client } = pg;

export const BOARD_EVENTS_CHANNEL = 'boardsync_board_events';

export interface BroadcastWorkItemPayload {
  id: string;
  projectId: string;
  parentId: string | null;
  iterationId: string | null;
  columnId: string | null;
  swimlaneId: string | null;
  assigneeId: string | null;
  type: string;
  bugLevel: string | null;
  title: string;
  state: string;
  priority: number;
  activity: string;
  storyPoints: number;
  originalEstimate: number;
  completedWork: number;
  remainingWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
  rankCode: string;
  version: number;
  deletedAt: string | null;
}

export type RealtimeBoardEvent =
  | {
      type: 'ITEM_UPSERTED';
      projectId: string;
      item: BroadcastWorkItemPayload;
    }
  | {
      type: 'ITEM_DELETED';
      projectId: string;
      itemId: string;
      assigneeId: string | null;
      version: number;
    }
  | {
      type: 'BOARD_REBALANCED';
      projectId: string;
      columnId: string;
      rebalancedAt: string;
    }
  | {
      type: 'BOARD_CONFIG_UPDATED';
      projectId: string;
      updatedAt: string;
    };

export type BoardEventHandler = (event: RealtimeBoardEvent) => void;

export interface RealtimeEventBus {
  publish(event: RealtimeBoardEvent): Promise<void>;
  subscribe(handler: BoardEventHandler): () => void;
  start(): Promise<void>;
  close(): Promise<void>;
}

/**
 * In-memory event bus used for deterministic unit/integration tests without PostgreSQL LISTEN.
 */
export class InMemoryEventBus implements RealtimeEventBus {
  private readonly handlers = new Set<BoardEventHandler>();

  async publish(event: RealtimeBoardEvent): Promise<void> {
    for (const handler of this.handlers) {
      handler(event);
    }
  }

  subscribe(handler: BoardEventHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async start(): Promise<void> {
    // No external connection required
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}

/**
 * PostgreSQL LISTEN/NOTIFY event bus with dedicated listener client & automatic backoff reconnect.
 * Keeps deployment lean (no Redis required) while supporting multiple API containers.
 */
export class PgNotifyEventBus implements RealtimeEventBus {
  private readonly handlers = new Set<BoardEventHandler>();
  private listenClient: PgClient | null = null;
  private closed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  constructor(
    private readonly pool: Pick<Pool, 'query'>,
    private readonly env: AppEnv,
    private readonly logger?: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>,
  ) {}

  async publish(event: RealtimeBoardEvent): Promise<void> {
    const payload = JSON.stringify(event);
    await this.pool.query('SELECT pg_notify($1, $2)', [BOARD_EVENTS_CHANNEL, payload]);
  }

  subscribe(handler: BoardEventHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async start(): Promise<void> {
    if (this.closed) return;
    await this.connectListener();
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.listenClient) {
      const client = this.listenClient;
      this.listenClient = null;
      try {
        await client.end();
      } catch {
        // Ignore teardown errors
      }
    }
    this.handlers.clear();
  }

  private buildClientConfig(): ClientConfig {
    let ssl: ClientConfig['ssl'] = false;
    if (this.env.PG_SSL_MODE === 'require') {
      ssl = { rejectUnauthorized: false };
    } else if (this.env.PG_SSL_MODE === 'verify-full') {
      ssl = {
        rejectUnauthorized: true,
        ca: this.env.PG_SSL_CA_PATH ? fs.readFileSync(this.env.PG_SSL_CA_PATH, 'utf8') : undefined,
      };
    }
    return {
      connectionString: this.env.DATABASE_URL,
      connectionTimeoutMillis: this.env.PG_CONNECT_TIMEOUT_MS,
      ssl,
    };
  }

  private async connectListener(): Promise<void> {
    if (this.closed) return;
    const client = new Client(this.buildClientConfig());

    client.on('notification', (msg) => {
      if (msg.channel !== BOARD_EVENTS_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as RealtimeBoardEvent;
        for (const handler of this.handlers) {
          handler(parsed);
        }
      } catch (err) {
        this.logger?.warn({ err }, 'Failed to parse PG NOTIFY board event payload');
      }
    });

    client.on('error', (err) => {
      this.logger?.warn({ err }, 'PG LISTEN client error; scheduling reconnect');
      this.scheduleReconnect();
    });

    client.on('end', () => {
      if (!this.closed) {
        this.logger?.warn('PG LISTEN connection closed unexpectedly; scheduling reconnect');
        this.scheduleReconnect();
      }
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${BOARD_EVENTS_CHANNEL}`);
      this.listenClient = client;
      this.reconnectAttempt = 0;
      this.logger?.info({ channel: BOARD_EVENTS_CHANNEL }, 'PG LISTEN event bus connected');
    } catch (err) {
      this.logger?.error({ err }, 'Failed to connect PG LISTEN client');
      try {
        await client.end();
      } catch {
        // ignore
      }
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    this.listenClient = null;
    this.reconnectAttempt += 1;
    const delayMs = Math.min(1000 * 2 ** (this.reconnectAttempt - 1), 15_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectListener();
    }, delayMs);
  }
}
