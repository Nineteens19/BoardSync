import type { FastifyBaseLogger } from 'fastify';
import { auditLogs } from '../../db/schema.js';
import type { Database } from '../../db/pool.js';

export type AuditCategory =
  | 'SECURITY'
  | 'RBAC'
  | 'PROJECT'
  | 'WORK_ITEM'
  | 'SPRINT'
  | 'ORGANIZATION';
export type AuditSeverity = 'INFO' | 'WARN' | 'ALERT';

export interface AuditRecordInput {
  organizationId?: string | null;
  actorId?: string | null;
  eventCategory: AuditCategory;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId: string;
  ipAddress?: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  severity?: AuditSeverity;
}

export class AuditService {
  constructor(
    private readonly db: Pick<Database, 'insert'>,
    private readonly logger: Pick<FastifyBaseLogger, 'warn' | 'error'>,
    private readonly alertWebhookUrl?: string,
  ) {}

  async record(entry: AuditRecordInput): Promise<void> {
    const severity = entry.severity ?? 'INFO';
    await this.db.insert(auditLogs).values({
      organizationId: entry.organizationId ?? null,
      actorId: entry.actorId ?? null,
      eventCategory: entry.eventCategory,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      correlationId: entry.correlationId,
      ipAddress: entry.ipAddress ?? '',
      beforeState: entry.beforeState ?? null,
      afterState: entry.afterState ?? null,
      severity,
    });

    if (severity === 'ALERT' && this.alertWebhookUrl) {
      // Non-blocking alert dispatch with strict 3-second timeout (SECURITY-14, RESILIENCY-10)
      void this.dispatchWebhookAlert(entry).catch((err) => {
        this.logger.error({ err, correlationId: entry.correlationId }, 'Alert webhook dispatch failed');
      });
    }
  }

  private async dispatchWebhookAlert(entry: AuditRecordInput): Promise<void> {
    if (!this.alertWebhookUrl) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(this.alertWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          source: 'BoardSync',
          severity: 'ALERT',
          category: entry.eventCategory,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId ?? null,
          actorId: entry.actorId ?? null,
          correlationId: entry.correlationId,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!response.ok) {
        this.logger.warn(
          { status: response.status, correlationId: entry.correlationId },
          'Alert webhook returned non-2xx status',
        );
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
