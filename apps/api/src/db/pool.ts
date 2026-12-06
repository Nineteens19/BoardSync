import fs from 'node:fs';
import pg, { type Pool as PgPool, type PoolConfig } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AppEnv } from '../config/env.js';
import * as schema from './schema.js';

const { Pool } = pg;

export type Database = NodePgDatabase<typeof schema>;

export function createDbPool(env: AppEnv, connectionString = env.DATABASE_URL): {
  pool: PgPool;
  db: Database;
} {
  let ssl: PoolConfig['ssl'] = false;
  if (env.PG_SSL_MODE === 'require') {
    ssl = { rejectUnauthorized: false };
  } else if (env.PG_SSL_MODE === 'verify-full') {
    ssl = {
      rejectUnauthorized: true,
      ca: env.PG_SSL_CA_PATH ? fs.readFileSync(env.PG_SSL_CA_PATH, 'utf8') : undefined,
    };
  }

  const pool = new Pool({
    connectionString,
    max: env.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: env.PG_CONNECT_TIMEOUT_MS,
    statement_timeout: env.PG_STATEMENT_TIMEOUT_MS,
    ssl,
  });

  const db = drizzle(pool, { schema });
  return { pool, db };
}
