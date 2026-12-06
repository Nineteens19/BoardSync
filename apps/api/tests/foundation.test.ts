import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Database } from '../src/db/pool.js';
import { AuditService } from '../src/modules/audit/audit.service.js';
import { REDACT_PATHS } from '../src/plugins/logger.js';

const testEnv = loadEnv({
  NODE_ENV: 'test',
  APP_VERSION: '0.1.0',
  PORT: '3000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://boardsync_app:testpass@localhost:5432/boardsync',
  PG_SSL_MODE: 'disable',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
});

function createMockDb(shouldInsertThrow = false): Database {
  return {
    insert: () => ({
      values: async () => {
        if (shouldInsertThrow) throw new Error('DB insert failed');
      },
    }),
  } as unknown as Database;
}

describe('API Foundation (Observability, Security Headers, Fail-Closed Error Handler, Audit)', () => {
  it('enforces PG_SSL_MODE != disable in production (SECURITY-01)', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@db:5432/boardsync',
        PG_SSL_MODE: 'disable',
        SESSION_SECRET: '0123456789abcdef0123456789abcdef',
        MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      }),
    ).toThrow(/SECURITY-01/);
  });

  it('returns /healthz, /readyz (200 healthy & 503 unhealthy), /metrics and Security Headers (SECURITY-04, RESILIENCY-05/06)', async () => {
    let dbHealthy = true;
    const mockPool = {
      query: async () => {
        if (!dbHealthy) throw new Error('Connection refused');
        return { rows: [{ '?column?': 1 }] };
      },
    };

    const { app } = await buildApp({
      env: testEnv,
      pool: mockPool as never,
      db: createMockDb(),
    });

    const healthRes = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-request-id': 'req-trace-12345678' },
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.headers['x-request-id']).toBe('req-trace-12345678');
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['x-frame-options']).toBe('DENY');
    expect(healthRes.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(healthRes.headers['content-security-policy']).toContain("default-src 'self'");
    expect(healthRes.headers['strict-transport-security']).toContain('max-age=31536000');

    const readyOk = await app.inject({ method: 'GET', url: '/readyz' });
    expect(readyOk.statusCode).toBe(200);
    expect(readyOk.json()).toEqual({ status: 'ready', db: 'connected' });

    dbHealthy = false;
    const readyFail = await app.inject({ method: 'GET', url: '/readyz' });
    expect(readyFail.statusCode).toBe(503);
    expect(readyFail.json()).toEqual({ status: 'not_ready', db: 'unavailable' });

    const metricsRes = await app.inject({ method: 'GET', url: '/metrics' });
    expect(metricsRes.statusCode).toBe(200);
    expect(metricsRes.body).toContain('boardsync_http_requests_total');

    await app.close();
  });

  it('never leaks stack traces or internal SQL details on unhandled errors (SECURITY-09, SECURITY-15)', async () => {
    const mockPool = { query: async () => ({ rows: [] }) };
    const { app } = await buildApp({
      env: testEnv,
      pool: mockPool as never,
      db: createMockDb(),
    });

    app.get('/boom', async () => {
      throw new Error('relation "secret_internal_table" does not exist at /app/src/db/pool.ts:42');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(body.error.message).not.toContain('secret_internal_table');
    expect(body.error.message).not.toContain('/app/src');
    expect(body.error.correlationId).toBeTruthy();

    await app.close();
  });

  it('configures Pino secret/PII redaction paths (SECURITY-03) and isolates Alert Webhook failures', async () => {
    expect(REDACT_PATHS).toContain('*.password');
    expect(REDACT_PATHS).toContain('*.totpCode');
    expect(REDACT_PATHS).toContain('req.headers.cookie');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Webhook down'));
    const warn = vi.fn();
    const error = vi.fn();
    const audit = new AuditService(createMockDb(), { warn, error }, 'https://hooks.example.test/alert');

    await expect(
      audit.record({
        actorId: '00000000-0000-4000-8000-000000000099',
        eventCategory: 'SECURITY',
        action: 'AUTH_ACCOUNT_LOCKED',
        resourceType: 'user',
        correlationId: 'corr-123',
        severity: 'ALERT',
      }),
    ).resolves.toBeUndefined();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
});
