import { createApp } from './app.js';
import { env } from './config/env.js';
import { closePool } from './config/db.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`[LUCID API] Running on http://localhost:${env.port} (${env.nodeEnv})`);
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[LUCID API] Received ${signal}, shutting down gracefully...`);
  const forceExitTimer = setTimeout(() => {
    console.error('[LUCID API] Graceful shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await closePool();
    } finally {
      clearTimeout(forceExitTimer);
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
