import { type LlmProvider, defaultModelFor, resolveProvider } from './provider.js';
import type { AdkTool } from './tool.js';

export interface AdkAgent {
  name: string;
  /** Provider used to run the agent (`claude` | `gemini`). */
  provider: LlmProvider;
  /** Model id — a `claude-*` or `gemini-*` string. */
  model: string;
  system: string;
  tools: AdkTool[];
  config: {
    temperature: number;
    maxOutputTokens: number;
    timeout: number;
  };
}

export function createAgent(config: {
  name: string;
  /** Force a provider; otherwise inferred from `model`/`LLM_PROVIDER`/credentials. */
  provider?: LlmProvider | undefined;
  /** Optional model id; defaults to the resolved provider's default model. */
  model?: string | undefined;
  system: string;
  tools: AdkTool[];
  config?:
    | { temperature?: number | undefined; maxOutputTokens?: number | undefined; timeout?: number | undefined }
    | undefined;
}): AdkAgent {
  const provider = resolveProvider({ provider: config.provider, model: config.model });
  const model = config.model ?? defaultModelFor(provider);
  return {
    name: config.name,
    provider,
    model,
    system: config.system,
    tools: config.tools,
    config: {
      temperature: config.config?.temperature ?? 0.1,
      maxOutputTokens: config.config?.maxOutputTokens ?? 2048,
      timeout: config.config?.timeout ?? 10000,
    },
  };
}
