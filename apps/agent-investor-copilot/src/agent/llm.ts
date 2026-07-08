/**
 * Investor Copilot — real LLM path (Claude or Gemini) over the MCP essential tools.
 *
 * Enabled when `AGENT_USE_LLM=1` (and the chosen provider's credentials are set).
 * Falls back to the deterministic planner in `copilot.ts` otherwise, so the UI
 * works with or without an LLM. Either way the same `CopilotChunk` NDJSON
 * contract is emitted (tool_call → tool_result → token… → done).
 *
 * The agent picks its own tools and reasoning; we surface each tool call to the
 * UI and stream the synthesized answer token by token.
 */
import { createAgent, runAgent } from '@fundos/ai';
import { getEssentialTools, llmEnabled } from '@fundos/mcp';
import type { CopilotChunk, CopilotResource } from './copilot.js';
import { systemPrompt } from './prompts/system.prompt.js';

// Re-export the shared gate so copilot.ts keeps importing it from here.
export { llmEnabled };

const RESOURCE_OF: Record<string, CopilotResource> = {
  getPortfolio: 'portfolio',
  getMarketData: 'market',
  getConfidenceSignals: 'confidence',
  searchDocuments: 'vault',
  getWalletStatus: 'onchain',
  getComplianceStatus: 'compliance',
  listProjects: 'portfolio',
  findMatchingInvestors: 'market',
};

const LABEL_OF: Record<string, string> = {
  getPortfolio: 'Importing your holdings & weights',
  getMarketData: 'Pulling live sector momentum',
  getConfidenceSignals: 'Reading current confidence signals',
  searchDocuments: 'Scanning deal-room documents',
  getWalletStatus: 'Verifying connected wallets',
  getComplianceStatus: 'Checking KYC & accreditation',
  listProjects: 'Reading project context',
  findMatchingInvestors: 'Screening matching investors',
};

function tokenize(answer: string): string[] {
  return answer.split(' ').map((w, i) => (i === 0 ? w : ` ${w}`));
}

export async function* runCopilotLLMStream(
  message: string,
  opts: { investorId?: string | undefined } = {},
): AsyncGenerator<CopilotChunk> {
  const agent = createAgent({
    name: 'agent-investor-copilot',
    system: `${systemPrompt}\nGround every claim in tool results. Be concise and specific. Use the investor's portfolio, market data, confidence signals, documents, wallet and compliance tools as needed.`,
    tools: getEssentialTools(),
    config: { maxOutputTokens: 1024 },
  });

  // Pass the resolved investorId so DB-backed tools scope to the right investor.
  const prompt = opts.investorId ? `[investorId=${opts.investorId}] ${message}` : message;

  try {
    const result = await runAgent(agent, prompt, { investorId: opts.investorId });

    // Surface each tool the agent actually invoked.
    for (const call of result.toolCalls ?? []) {
      const tool = String(call.tool ?? '');
      yield {
        type: 'tool_call',
        tool,
        resource: RESOURCE_OF[tool] ?? 'portfolio',
        label: LABEL_OF[tool] ?? `Calling ${tool}`,
      };
      yield { type: 'tool_result', tool };
    }

    const text =
      result.text?.trim() ||
      "I'm connected to your portfolio, market data, the confidence engine, your documents and on-chain wallets — ask me anything about them.";
    for (const token of tokenize(text)) {
      yield { type: 'token', content: token };
    }
    yield { type: 'done' };
  } catch (err) {
    yield { type: 'error', message: err instanceof Error ? err.message : 'llm stream failed' };
  }
}
