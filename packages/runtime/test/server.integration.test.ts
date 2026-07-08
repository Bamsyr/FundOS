/**
 * Integration test for the agent HTTP surface that every agent service exposes
 * (and the web BFF proxies to). Boots a real createAgentServer and drives it with
 * fastify's in-process `inject()` — no port — exercising the full plugin stack
 * (helmet/cors/compress/rate-limit), /health, /ready, and a /invoke route wired
 * through the shared MCP agent helper.
 */
import { createEssentialAgent, invokeEssentialAgent } from '@fundos/mcp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAgentServer } from '../dist/index.js';

let savedUseLlm: string | undefined;
beforeEach(() => {
  savedUseLlm = process.env.AGENT_USE_LLM;
  delete process.env.AGENT_USE_LLM; // exercise the deterministic "ready" path
});
afterEach(() => {
  if (savedUseLlm === undefined) delete process.env.AGENT_USE_LLM;
  else process.env.AGENT_USE_LLM = savedUseLlm;
});

describe('createAgentServer — agent HTTP contract', () => {
  it('serves /health and /ready', async () => {
    const server = await createAgentServer({ name: 'agent-test', port: 0 });
    try {
      const health = await server.inject({ method: 'GET', url: '/health' });
      expect(health.statusCode).toBe(200);
      expect(health.json()).toMatchObject({ status: 'ok', agent: 'agent-test' });

      const ready = await server.inject({ method: 'GET', url: '/ready' });
      expect(ready.statusCode).toBe(200);
      expect(ready.json()).toMatchObject({ status: 'ready' });
    } finally {
      await server.close();
    }
  });

  it('routes POST /invoke through the shared agent helper (LLM off → ready payload)', async () => {
    const agent = createEssentialAgent({ name: 'agent-scoring', system: 'score things' });
    const server = await createAgentServer({ name: 'agent-scoring', port: 0 });
    server.post('/invoke', async (request) => {
      const { message } = (request.body ?? {}) as { message?: string };
      return invokeEssentialAgent(agent, message ?? '');
    });
    try {
      const res = await server.inject({
        method: 'POST',
        url: '/invoke',
        payload: { message: 'score campaign X' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toMatchObject({ agent: 'agent-scoring', llm: false });
      expect(String(body.output).toLowerCase()).toContain('ready');
    } finally {
      await server.close();
    }
  });
});
