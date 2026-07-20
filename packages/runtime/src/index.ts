import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { config as loadEnv } from 'dotenv';
import Fastify, { type FastifyInstance } from 'fastify';

/**
 * Load the nearest `.env` walking up from cwd to the monorepo root.
 * This gives every agent **continuous** access to shared config
 * (DATABASE_URL, REDIS_URL, JWT_SECRET, RPC_URL…) without manual exports.
 */
function loadRootEnv(): void {
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) {
      loadEnv({ path: candidate });
      // Also load a workspace-root .env if we started deeper than it.
      const rootMarker = join(dir, 'pnpm-workspace.yaml');
      if (existsSync(rootMarker)) break;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}

loadRootEnv();

export interface ServerConfig {
  name: string;
  port?: number;
  /**
   * Optional DB connectivity probe surfaced on `/health`. Pass a function that
   * runs a cheap query (e.g. `() => prisma.$queryRaw\`SELECT 1\``). Agents with
   * DB access wire this so health reflects continuous database connectivity.
   */
  dbPing?: () => Promise<unknown>;
}

export async function createAgentServer(config: ServerConfig): Promise<FastifyInstance> {
  const app = Fastify({
    logger: true,
  });

  const port = config.port || Number.parseInt(process.env.PORT || '8080', 10);

  await app.register(helmet);
  await app.register(cors);
  await app.register(compress);
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  app.get('/health', async () => {
    let database: 'up' | 'down' | 'not_configured' = 'not_configured';
    if (config.dbPing) {
      try {
        await config.dbPing();
        database = 'up';
      } catch {
        database = 'down';
      }
    }
    return {
      status: 'ok',
      agent: config.name,
      database,
      databaseUrl: process.env.DATABASE_URL ? 'configured' : 'missing',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/ready', async () => {
    return { status: 'ready' };
  });

  // Helper to start the server
  const start = async () => {
    try {
      await app.listen({ port, host: '0.0.0.0' });
      app.log.info(`Agent ${config.name} listening on port ${port}`);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }
  };

  // Attach start method to the instance for convenience
  (app as unknown as { start: () => Promise<void> }).start = start;

  return app;
}
