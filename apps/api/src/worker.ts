import { pino } from 'pino';
import { loadEnv } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { PgNotifyEventBus } from './modules/realtime/event-bus.js';
import {
  runDailyBurndownSnapshotJob,
  runLexoRankRebalancerJob,
  runSessionInviteCleanupJob,
} from './worker/jobs.js';

const REBALANCE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const SNAPSHOT_INTERVAL_MS = 60 * 60 * 1000; // 60 minutes (idempotent daily upsert)

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = pino({
    level: env.LOG_LEVEL,
    base: { service: 'boardsync-worker', version: env.APP_VERSION },
  });

  const { pool, db } = createDbPool(env);
  const eventBus = new PgNotifyEventBus(pool, env, logger);

  let running = true;

  const runRebalance = async () => {
    if (!running) return;
    try {
      await runLexoRankRebalancerJob(pool, db, eventBus, logger);
    } catch (err) {
      logger.error({ err }, 'LexoRank rebalancer job failed');
    }
  };

  const runCleanup = async () => {
    if (!running) return;
    try {
      await runSessionInviteCleanupJob(pool, db, logger);
    } catch (err) {
      logger.error({ err }, 'Session & invitation cleanup job failed');
    }
  };

  const runSnapshot = async () => {
    if (!running) return;
    try {
      await runDailyBurndownSnapshotJob(pool, db, logger);
    } catch (err) {
      logger.error({ err }, 'Daily burndown snapshot job failed');
    }
  };

  logger.info('BoardSync dedicated worker starting');
  await runRebalance();
  await runCleanup();
  await runSnapshot();

  const rebalanceTimer = setInterval(() => void runRebalance(), REBALANCE_INTERVAL_MS);
  const cleanupTimer = setInterval(() => void runCleanup(), CLEANUP_INTERVAL_MS);
  const snapshotTimer = setInterval(() => void runSnapshot(), SNAPSHOT_INTERVAL_MS);

  const shutdown = async (signal: string) => {
    if (!running) return;
    running = false;
    logger.info({ signal }, 'Worker graceful shutdown initiated');
    clearInterval(rebalanceTimer);
    clearInterval(cleanupTimer);
    clearInterval(snapshotTimer);
    try {
      await eventBus.close();
      await pool.end();
      logger.info('Worker stopped cleanly');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during worker shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start BoardSync Worker:', err);
  process.exit(1);
});
