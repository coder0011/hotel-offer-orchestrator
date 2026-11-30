import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import { app } from './server';
import { runWorker } from './temporal/worker';
import { getRedisService } from './services/redisService';

const PORT = parseInt(process.env.PORT || '3000', 10);

async function bootstrap() {
  const server = http.createServer(app);

  server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
    console.log(`- Health: http://localhost:${PORT}/health`);
    console.log(`- Hotels: http://localhost:${PORT}/api/hotels?city=delhi`);
  });

  // Start Temporal worker in background; if unavailable, the app continues with direct fallback
  runWorker().catch((err) => {
    console.warn(`Temporal worker inactive (${err.message}). Using direct aggregation fallback.`);
  });

  const stop = async (sig: string) => {
    console.log(`Received ${sig}. Shutting down...`);
    server.close();
    try {
      await getRedisService().disconnect();
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
