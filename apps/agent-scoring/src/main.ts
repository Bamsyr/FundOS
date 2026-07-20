import { invokeEssentialAgent } from '@fundos/mcp';
import { createAgentServer } from '@fundos/runtime';
import { llmAgent } from './agent/agent';

async function bootstrap() {
  const server = await createAgentServer({
    name: llmAgent.name,
    port: Number(process.env.PORT) || 8083,
  });

  // Uniform invoke: run the agent on Claude/Gemini over the MCP essential tools
  // (when AGENT_USE_LLM=1), else return a "ready" payload.
  server.post('/invoke', async (request, reply) => {
    const { message, input } = (request.body ?? {}) as { message?: string; input?: unknown };
    const prompt = message ?? (input != null ? JSON.stringify(input) : '');
    return invokeEssentialAgent(llmAgent, prompt);
  });

  await (server as any).start();
}

bootstrap();
