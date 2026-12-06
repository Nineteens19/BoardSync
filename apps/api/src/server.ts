import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDbPool } from './db/pool.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const { pool, db } = createDbPool(env);
  const { app, eventBus } = await buildApp({ env, pool, db });
  await eventBus.start();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Graceful shutdown initiated');
    try {
      await app.close();
      await pool.end();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ port: env.PORT, host: env.HOST });
}

main().catch((err) => {
  console.error('Failed to start BoardSync API:', err);
  process.exit(1);
});
