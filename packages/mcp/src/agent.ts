/**
 * Shared agent wiring — every FundOS agent runs on Claude or Gemini over the
 * MCP essential tools, with a uniform `/invoke` contract.
 *
 *   createEssentialAgent() → an AdkAgent preloaded with the essential MCP tools
 *                            (plus any domain-specific `extraTools`).
 *   invokeEssentialAgent() → runs the LLM when enabled, else returns a clear
 *                            "ready" payload so the service still responds.
 *
 * Provider (Claude vs Gemini) is resolved by @fundos/ai from
 * `LLM_PROVIDER` / model id / credentials. The real LLM path is gated by
 * `AGENT_USE_LLM=1` so agents are safe to run without keys configured.
 */
import { type AdkAgent, type AdkTool, type LlmProvider, createAgent, runAgent } from '@fundos/ai';
import { getEssentialTools } from './adk.js';

/** True when agents should use the real LLM (env flag + provider credentials). */
export function llmEnabled(): boolean {
  if (process.env.AGENT_USE_LLM !== '1') return false;
  const provider = (process.env.LLM_PROVIDER ?? '').toLowerCase();
  const hasClaude = !!process.env.ANTHROPIC_API_KEY;
  const hasGemini = !!process.env.GOOGLE_CLOUD_PROJECT;
  // Ollama (or any OpenAI-compatible open-source endpoint) needs no cloud
  // credential — a reachable base URL / model is enough. Default local Ollama
  // is assumed when the provider is selected explicitly.
  const hasOllama = true;
  if (provider === 'claude' || provider === 'anthropic') return hasClaude;
  if (provider === 'gemini' || provider === 'google' || provider === 'vertex') return hasGemini;
  if (provider === 'ollama' || provider === 'oss' || provider === 'open-source') return hasOllama;
  return hasClaude || hasGemini || !!process.env.OLLAMA_BASE_URL || !!process.env.OLLAMA_MODEL;
}

export function createEssentialAgent(opts: {
  name: string;
  system: string;
  /** Domain-specific tools merged after the shared essential tool set. */
  extraTools?: AdkTool[] | undefined;
  provider?: LlmProvider | undefined;
  model?: string | undefined;
  config?:
    | { temperature?: number | undefined; maxOutputTokens?: number | undefined; timeout?: number | undefined }
    | undefined;
}): AdkAgent {
  return createAgent({
    name: opts.name,
    provider: opts.provider,
    model: opts.model,
    system: opts.system,
    tools: [...getEssentialTools(), ...(opts.extraTools ?? [])],
    config: opts.config,
  });
}

export interface EssentialInvokeResult {
  agent: string;
  llm: boolean;
  provider?: string;
  model?: string;
  output: string;
  toolCalls?: unknown[] | undefined;
}

/**
 * Uniform `/invoke` handler body: runs the agent on its provider when the LLM is
 * enabled, otherwise returns a descriptive "ready" payload (no error).
 */
export async function invokeEssentialAgent(
  agent: AdkAgent,
  input: string,
  ctx?: Record<string, unknown>,
): Promise<EssentialInvokeResult> {
  if (!llmEnabled()) {
    return {
      agent: agent.name,
      llm: false,
      output: `Agent ${agent.name} is ready. Set AGENT_USE_LLM=1 with ANTHROPIC_API_KEY (Claude) or GOOGLE_CLOUD_PROJECT (Gemini) to enable reasoning over the MCP essential tools.`,
    };
  }
  const result = await runAgent(agent, input, ctx);
  return {
    agent: agent.name,
    llm: true,
    provider: agent.provider,
    model: agent.model,
    output: result.text,
    toolCalls: result.toolCalls,
  };
}
