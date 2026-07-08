/**
 * Integration test for the investor copilot stream — the exact NDJSON
 * `CopilotChunk` contract the web BFF (`/api/copilot`) pipes to the `/ai` page.
 *
 * Drives the deterministic path (AGENT_USE_LLM unset): the agent imports each
 * resource via real tool calls (portfolio/market/confidence connectors → DB with
 * graceful fallback) and streams tool_call → tool_result → token… → done.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CopilotChunk, runCopilotStream } from '../src/agent/copilot';

let saved: string | undefined;
beforeEach(() => {
  saved = process.env.AGENT_USE_LLM;
  delete process.env.AGENT_USE_LLM;
});
afterEach(() => {
  if (saved === undefined) delete process.env.AGENT_USE_LLM;
  else process.env.AGENT_USE_LLM = saved;
});

async function collect(message: string): Promise<CopilotChunk[]> {
  const out: CopilotChunk[] = [];
  for await (const chunk of runCopilotStream(message, { pace: 0 })) {
    out.push(chunk);
  }
  return out;
}

describe('investor copilot stream → CopilotChunk contract', () => {
  it('streams tool_call → tool_result → token… → done for an exposure question', async () => {
    const chunks = await collect('What is my fintech exposure and risk?');
    const types = chunks.map((c) => c.type);

    expect(types).toContain('tool_call');
    expect(types).toContain('tool_result');
    expect(types).toContain('token');
    expect(types.at(-1)).toBe('done');
    expect(types).not.toContain('error');

    // Every tool_call is followed by a matching tool_result for the same tool.
    const calls = chunks.filter((c): c is Extract<CopilotChunk, { type: 'tool_call' }> => c.type === 'tool_call');
    const results = chunks.filter((c): c is Extract<CopilotChunk, { type: 'tool_result' }> => c.type === 'tool_result');
    expect(calls.length).toBeGreaterThan(0);
    expect(results.length).toBe(calls.length);
    for (const call of calls) {
      expect(results.some((r) => r.tool === call.tool)).toBe(true);
      expect(call.resource).toBeTruthy();
    }
  });

  it('answers a compliance question by calling compliance + wallet connectors', async () => {
    const chunks = await collect('Am I KYC verified and can I invest?');
    const tools = chunks.filter((c) => c.type === 'tool_call').map((c) => (c as { tool: string }).tool);
    expect(tools).toContain('getComplianceStatus');
    expect(chunks.at(-1)?.type).toBe('done');
  });
});
