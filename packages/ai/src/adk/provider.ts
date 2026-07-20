/**
 * LLM provider selection — FundOS agents run on **Claude, Gemini, or an
 * open-source model** (Ollama / any OpenAI-compatible endpoint).
 *
 * The provider is resolved (in order) from:
 *   1. an explicit `provider` on the agent,
 *   2. the `LLM_PROVIDER` env var (`claude` | `gemini` | `ollama`),
 *   3. the model id prefix (`claude-*` → claude, `gemini-*` → gemini, else the
 *      known open-source families → ollama),
 *   4. a credential-based default: Claude if `ANTHROPIC_API_KEY`, else Ollama if
 *      an `OLLAMA_BASE_URL`/`OLLAMA_MODEL` is configured, otherwise Gemini.
 */
export type LlmProvider = 'claude' | 'gemini' | 'ollama';

export const DEFAULT_CLAUDE_MODEL = 'claude-opus-4-8';
/** Default open-source model served via Ollama (OpenAI-compatible API). */
export const DEFAULT_OLLAMA_MODEL = 'qwen2.5:7b';

/** Model-id prefixes that map to open-source models served over Ollama. */
const OSS_MODEL_PREFIXES = ['qwen', 'llama', 'llama3', 'mistral', 'gemma', 'phi', 'deepseek'];

export function resolveProvider(
  opts: { provider?: LlmProvider | undefined; model?: string | undefined } = {},
): LlmProvider {
  if (opts.provider) return opts.provider;

  const explicit = process.env.LLM_PROVIDER?.toLowerCase();
  if (explicit === 'claude' || explicit === 'anthropic') return 'claude';
  if (explicit === 'gemini' || explicit === 'google' || explicit === 'vertex') return 'gemini';
  if (explicit === 'ollama' || explicit === 'oss' || explicit === 'open-source') return 'ollama';

  const model = opts.model?.toLowerCase();
  if (model?.startsWith('claude')) return 'claude';
  if (model?.startsWith('gemini')) return 'gemini';
  if (model && OSS_MODEL_PREFIXES.some((p) => model.startsWith(p))) return 'ollama';

  if (process.env.ANTHROPIC_API_KEY) return 'claude';
  if (process.env.OLLAMA_BASE_URL || process.env.OLLAMA_MODEL) return 'ollama';
  return 'gemini';
}

/** Default model id for a provider, honoring the per-provider env override. */
export function defaultModelFor(provider: LlmProvider): string {
  if (provider === 'claude') {
    return process.env.CLAUDE_MODEL ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_CLAUDE_MODEL;
  }
  if (provider === 'ollama') {
    return process.env.OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL;
  }
  return process.env.GEMINI_MODEL ?? 'gemini-2.0-flash-001';
}
