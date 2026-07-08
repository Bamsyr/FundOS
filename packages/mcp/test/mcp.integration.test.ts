/**
 * Integration tests for the FundOS MCP layer — verifies the real connections:
 *   client ──MCP protocol──▶ server ──▶ essential tool ──▶ domain package ──▶ DB
 *   agents ──▶ getEssentialTools() / createEssentialAgent / invokeEssentialAgent
 *
 * Runs against the built artifact (../dist) — the code agents actually load.
 * DB-backed tools degrade gracefully, so assertions check the contract
 * (shape + source ∈ db|fallback), not a live database.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createEssentialAgent,
  createMcpServer,
  essentialTools,
  getEssentialTools,
  invokeEssentialAgent,
  llmEnabled,
} from '../dist/index.js';

const EXPECTED = [
  'getPortfolio',
  'getMarketData',
  'getConfidenceSignals',
  'searchDocuments',
  'getWalletStatus',
  'getComplianceStatus',
  'listProjects',
  'findMatchingInvestors',
];

async function connectClient() {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'integration-test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client };
}

describe('MCP server ↔ client (real protocol over in-memory transport)', () => {
  it('exposes exactly the 8 essential tools to a connected client', async () => {
    const { client } = await connectClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...EXPECTED].sort());
    // Each tool advertises a description + input schema over the wire.
    for (const t of tools) {
      expect(t.description).toBeTruthy();
      expect(t.inputSchema).toBeTypeOf('object');
    }
    await client.close();
  });

  it('executes a tool call through the protocol and returns a JSON result block', async () => {
    const { client } = await connectClient();
    const res = await client.callTool({ name: 'getMarketData', arguments: { sector: 'fintech' } });
    const block = (res.content as Array<{ type: string; text: string }>)[0];
    expect(block.type).toBe('text');
    const parsed = JSON.parse(block.text);
    expect(parsed).toHaveProperty('sector');
    expect(parsed).toHaveProperty('liveRounds');
    expect(['db', 'fallback']).toContain(parsed.source);
    await client.close();
  });

  it('routes compliance + portfolio calls to their connectors', async () => {
    const { client } = await connectClient();
    const compliance = JSON.parse(
      ((await client.callTool({ name: 'getComplianceStatus', arguments: {} })).content as any[])[0]
        .text,
    );
    expect(compliance).toHaveProperty('kyc');
    const portfolio = JSON.parse(
      ((await client.callTool({ name: 'getPortfolio', arguments: {} })).content as any[])[0].text,
    );
    expect(portfolio).toHaveProperty('currency');
    expect(['db', 'fallback']).toContain(portfolio.source);
    await client.close();
  });
});

describe('essential tools → domain packages → DB', () => {
  it('every registered tool handler returns an object', async () => {
    expect(essentialTools.map((t) => t.name).sort()).toEqual([...EXPECTED].sort());
    for (const t of essentialTools) {
      const out = await t.handler({});
      expect(out).toBeTypeOf('object');
      expect(out).not.toBeNull();
    }
  });

  it('getEssentialTools() adapts to AdkTools that execute (in-process agent path)', async () => {
    const adk = getEssentialTools();
    expect(adk).toHaveLength(8);
    const portfolio = adk.find((t) => t.name === 'getPortfolio');
    expect(portfolio).toBeDefined();
    const out = (await portfolio!.handler({}, {})) as { currency?: string };
    expect(out.currency).toBe('EUR');
  });
});

describe('shared agent helper (used by every FundOS agent)', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.AGENT_USE_LLM = undefined as unknown as string;
    delete process.env.AGENT_USE_LLM;
  });
  afterEach(() => {
    if (saved.AGENT_USE_LLM === undefined) delete process.env.AGENT_USE_LLM;
    else process.env.AGENT_USE_LLM = saved.AGENT_USE_LLM;
  });

  it('createEssentialAgent preloads the 8 essential tools and resolves a provider', () => {
    const agent = createEssentialAgent({ name: 'agent-test', system: 'do things' });
    expect(agent.tools).toHaveLength(8);
    expect(['claude', 'gemini']).toContain(agent.provider);
    expect(agent.model).toBeTypeOf('string');
  });

  it('createEssentialAgent merges domain extraTools after the essentials', () => {
    const extra = {
      name: 'customTool',
      description: 'd',
      schema: z.object({}),
      handler: async () => ({}),
      retries: 2,
      timeout: 5000,
    };
    const agent = createEssentialAgent({ name: 'x', system: 's', extraTools: [extra] });
    expect(agent.tools).toHaveLength(9);
    expect(agent.tools.at(-1)?.name).toBe('customTool');
  });

  it('invokeEssentialAgent returns a ready payload when the LLM is disabled', async () => {
    expect(llmEnabled()).toBe(false);
    const agent = createEssentialAgent({ name: 'agent-scoring', system: 's' });
    const res = await invokeEssentialAgent(agent, 'score campaign X');
    expect(res.agent).toBe('agent-scoring');
    expect(res.llm).toBe(false);
    expect(res.output.toLowerCase()).toContain('ready');
  });
});
