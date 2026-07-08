import { verifyJwt } from '@fundos/auth';
import { createAgentServer } from '@fundos/runtime';
import { type CopilotChunk, runCopilotStream } from './agent/copilot.js';

/**
 * Resolve the authenticated investorId from a Bearer JWT.
 * - investor tokens carry `investorId` directly;
 * - otherwise we resolve it from the userId (`sub`) against the DB.
 * Returns undefined when there is no/invalid token (caller falls back).
 */
async function investorIdFromAuth(authHeader: string | undefined): Promise<string | undefined> {
  if (!authHeader?.startsWith('Bearer ')) return undefined;
  try {
    const payload = await verifyJwt(authHeader.slice(7));
    if (payload.investorId) return payload.investorId;
    if (payload.sub) {
      const { prisma } = await import('@fundos/database');
      const inv = await prisma.investor.findUnique({
        where: { userId: payload.sub },
        select: { id: true },
      });
      return inv?.id;
    }
  } catch {
    // invalid token / DB unavailable → undefined (graceful)
  }
  return undefined;
}

async function bootstrap() {
  const server = await createAgentServer({
    name: 'agent-investor-copilot',
    port: Number(process.env.PORT) || 8089,
    // Continuous DB connectivity surfaced on /health.
    dbPing: async () => {
      const { prisma } = await import('@fundos/database');
      return prisma.$queryRaw`SELECT 1`;
    },
  });

  /**
   * Streaming agent endpoint — emits NDJSON CopilotChunks
   * (tool_call → tool_result → token… → done), one JSON object per line.
   * The web BFF (`/api/copilot`) proxies this stream straight to the browser.
   */
  server.post('/invoke', async (request, reply) => {
    const { message, investorId: bodyInvestorId } = (request.body ?? {}) as {
      message?: string;
      investorId?: string;
    };

    // Real identity: JWT first, then an explicit body investorId (service calls).
    const investorId =
      (await investorIdFromAuth(request.headers.authorization)) ?? bodyInvestorId;

    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    });

    const write = (chunk: CopilotChunk) => reply.raw.write(`${JSON.stringify(chunk)}\n`);

    try {
      for await (const chunk of runCopilotStream(message ?? '', { investorId })) {
        if (reply.raw.destroyed) break; // client disconnected
        write(chunk);
      }
    } catch (err) {
      write({ type: 'error', message: err instanceof Error ? err.message : 'invoke failed' });
    } finally {
      reply.raw.end();
    }
  });

  await (server as unknown as { start: () => Promise<void> }).start();
}

bootstrap();
