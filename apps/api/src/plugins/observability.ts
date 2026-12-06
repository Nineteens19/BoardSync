import type { FastifyInstance } from 'fastify';
import { Registry, collectDefaultMetrics, Counter, Histogram } from 'prom-client';
import type { Pool } from 'pg';

export interface ObservabilityHandle {
  registry: Registry;
  httpRequestsTotal: Counter;
  httpDurationSeconds: Histogram;
}

export async function registerObservability(
  app: FastifyInstance,
  pool: Pick<Pool, 'query'>,
  appVersion: string,
): Promise<ObservabilityHandle> {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry, prefix: 'boardsync_' });

  const httpRequestsTotal = new Counter({
    name: 'boardsync_http_requests_total',
    help: 'Total HTTP requests processed',
    labelNames: ['method', 'route', 'status_code'],
    registers: [registry],
  });

  const httpDurationSeconds = new Histogram({
    name: 'boardsync_http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  // SECURITY-03: Propagate correlation ID in every response
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-Id', request.id);
    return payload;
  });

  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions?.url ?? request.url;
    const status = String(reply.statusCode);
    httpRequestsTotal.inc({ method: request.method, route, status_code: status });
    httpDurationSeconds.observe(
      { method: request.method, route, status_code: status },
      reply.elapsedTime / 1000,
    );
  });

  // RESILIENCY-06: Shallow liveness probe
  app.get('/healthz', async (_request, reply) => {
    return reply.status(200).send({
      status: 'ok',
      version: appVersion,
      timestamp: new Date().toISOString(),
    });
  });

  // RESILIENCY-06: Deep readiness probe verifying PostgreSQL connectivity with 2s timeout
  app.get('/readyz', async (request, reply) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      await Promise.race([
        pool.query('SELECT 1'),
        new Promise((_, reject) => {
          controller.signal.addEventListener('abort', () =>
            reject(new Error('Database readiness timeout')),
          );
        }),
      ]);
      return reply.status(200).send({ status: 'ready', db: 'connected' });
    } catch (err) {
      request.log.error({ err }, 'Readiness probe failed');
      return reply.status(503).send({ status: 'not_ready', db: 'unavailable' });
    } finally {
      clearTimeout(timer);
    }
  });

  // RESILIENCY-05: Prometheus metrics endpoint
  app.get('/metrics', async (_request, reply) => {
    reply.header('Content-Type', registry.contentType);
    return reply.send(await registry.metrics());
  });

  return { registry, httpRequestsTotal, httpDurationSeconds };
}
