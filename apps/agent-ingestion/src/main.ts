import { invokeEssentialAgent } from '@fundos/mcp';
import { createAgentServer } from '@fundos/runtime';
import { ingestionAgent } from './agent/agent.js';

async function bootstrap() {
  // createAgentServer (via @fundos/runtime) loads the root .env on import, so
  // shared config — AGENT_USE_LLM / LLM_PROVIDER / OLLAMA_* / DATABASE_URL — is
  // picked up here just like every other agent (previously this service used a
  // bare Fastify instance and never saw the root .env, so the LLM stayed off).
  const server = await createAgentServer({
    name: ingestionAgent.name,
    port: Number(process.env.PORT) || 8082,
  });

  // Uniform invoke: run the agent on Claude/Gemini/Ollama over the MCP essential
  // + ingestion tools (when AGENT_USE_LLM=1), else return a "ready" payload.
  server.post('/invoke', async (request) => {
    const { message, input } = (request.body ?? {}) as { message?: string; input?: unknown };
    const prompt = message ?? (input != null ? JSON.stringify(input) : '');
    return invokeEssentialAgent(ingestionAgent, prompt);
  });

  await (server as any).start();
}

bootstrap();
