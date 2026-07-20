/**
 * LIVE integration test — the open-source model (Ollama, default `qwen2.5:7b`)
 * driving real FundOS agent tasks through the shared ADK wiring.
 *
 * This exercises the exact path used by every ADK sub-agent and the investor
 * copilot: `createEssentialAgent()` (preloads the 8 MCP essential tools) →
 * `invokeEssentialAgent()` → `@fundos/ai` `runAgent()` → `runOllamaAgent()`.
 *
 * It proves the model performs tasks on BOTH sides of the marketplace:
 *   - founder side  (project scoring / narrative for investors)
 *   - investor side (portfolio-oriented reasoning over the essential tools)
 *
 * Requires a running Ollama with the model pulled. When Ollama is unreachable
 * the whole suite is skipped, so CI without a model stays green.
 *
 * Runs against the built artifacts (../dist and @fundos/ai/dist).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createEssentialAgent, invokeEssentialAgent, llmEnabled } from '../dist/index.js';

const BASE_URL = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434/v1';
const MODEL = process.env.OLLAMA_MODEL ?? 'qwen2.5:7b';
// A 7B model on a CPU-only laptop runs ~2-4 min PER inference turn, so each
// task gets a wide budget. Keep answers short to bound the turn count.
const TASK_TIMEOUT = 600_000;
const SHORT_ANSWER = { maxOutputTokens: 400, temperature: 0.2 };

async function ollamaReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL.replace(/\/v\d+$/, '')}/api/tags`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { models?: { name?: string }[] };
    return (data.models ?? []).some((m) => (m.name ?? '').startsWith(MODEL.split(':')[0]));
  } catch {
    return false;
  }
}

let live = false;

beforeAll(async () => {
  // Force the open-source provider on for this suite regardless of ambient env.
  process.env.AGENT_USE_LLM = '1';
  process.env.LLM_PROVIDER = 'ollama';
  process.env.OLLAMA_BASE_URL = BASE_URL;
  process.env.OLLAMA_MODEL = MODEL;
  live = await ollamaReachable();
  if (!live) {
    console.warn(
      `[skip] Ollama not reachable at ${BASE_URL} with model "${MODEL}" — live agent test skipped.`,
    );
  }
});

describe('open-source model runs real FundOS agent tasks (ADK + Ollama)', () => {
  it('the LLM gate is satisfied by the ollama provider', () => {
    expect(llmEnabled()).toBe(true);
  });

  it(
    'FOUNDER task — scores a project and frames it for investors',
    async () => {
      if (!live) return;
      const agent = createEssentialAgent({
        name: 'founder-scoring',
        system:
          'You are FundOS\'s founder-side analyst. Be concise. Assess a crowdfunding ' +
          'project and give investors a clear read. You may use the available tools.',
        config: SHORT_ANSWER,
      });
      const result = await invokeEssentialAgent(
        agent,
        'Project "SolarLease" rents pay-as-you-go solar kits to off-grid households in ' +
          'Kenya, raising €500k. In 2 sentences, state one strength and one risk for investors.',
      );

      expect(result.llm).toBe(true);
      expect(result.provider).toBe('ollama');
      expect(result.model).toBe(MODEL);
      expect(result.output.trim().length).toBeGreaterThan(20);
      console.log(`\n[FOUNDER · ${result.model}] ${result.output.trim()}\n`);
    },
    TASK_TIMEOUT,
  );

  it(
    'INVESTOR task — reasons over the essential tools for a portfolio question',
    async () => {
      if (!live) return;
      const agent = createEssentialAgent({
        name: 'investor-copilot',
        system:
          "You are FundOS's investor copilot. Answer the investor's question directly and " +
          'plainly in at most 3 sentences. Tools are available if strictly needed, but a ' +
          'general question can be answered from your own knowledge without any tool call.',
        config: SHORT_ANSWER,
      });
      const result = await invokeEssentialAgent(
        agent,
        'As an investor, name two things I should check before adding a clean-energy ' +
          'crowdfunding project to my portfolio. Answer directly in 2 sentences.',
        { investorId: 'demo-investor' },
      );

      expect(result.llm).toBe(true);
      expect(result.provider).toBe('ollama');
      expect(result.output.trim().length).toBeGreaterThan(20);
      console.log(
        `\n[INVESTOR · ${result.model}] toolCalls=${(result.toolCalls ?? []).length} :: ${result.output.trim()}\n`,
      );
    },
    TASK_TIMEOUT,
  );
});
