import { invokeEssentialAgent } from '@fundos/mcp';
import Fastify from 'fastify';
import { ingestionAgent } from './agent/agent.js';

const fastify = Fastify({ logger: true });

fastify.get('/health', async () => ({
  status: 'ok',
  agent: ingestionAgent.name,
  version: '0.0.1',
  uptime: process.uptime(),
  lastIngestion: null,
  rowsProcessedLast24h: 0,
  deps: {
    bigquery: 'ok',
    pubsub: 'ok',
  },
}));

fastify.get('/ready', async () => ({
  status: 'ready',
  bigquery: 'ok',
  pubsub: 'ok',
}));

// Uniform invoke: run on Claude/Gemini over MCP essential + ingestion tools
// (when AGENT_USE_LLM=1), else return a "ready" payload.
fastify.post('/invoke', async (request) => {
  const { message, input } = (request.body ?? {}) as { message?: string; input?: unknown };
  const prompt = message ?? (input != null ? JSON.stringify(input) : '');
  return invokeEssentialAgent(ingestionAgent, prompt);
});

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 8082;
    await fastify.listen({ port, host: '0.0.0.0' });
    console.log(`Ingestion Agent listening on port ${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
