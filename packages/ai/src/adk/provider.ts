/**
 * LLM provider selection — FundOS agents run on **Claude or Gemini**.
 *
 * The provider is resolved (in order) from:
 *   1. an explicit `provider` on the agent,
 *   2. the `LLM_PROVIDER` env var (`claude` | `gemini`),
 *   3. the model id prefix (`claude-*` → claude, `gemini-*` → gemini),
 *   4. a credential-based default: Claude if `ANTHROPIC_API_KEY` is set,
 *      otherwise Gemini (Vertex AI ADC).
 */
export type LlmProvider = 'claude' | 'gemini';

export const DEFAULT_CLAUDE_MODEL = 'claude-opus-4-8';

export function resolveProvider(
  opts: { provider?: LlmProvider | undefined; model?: string | undefined } = {},
): LlmProvider {
  if (opts.provider) return opts.provider;

  const explicit = process.env.LLM_PROVIDER?.toLowerCase();
  if (explicit === 'claude' || explicit === 'anthropic') return 'claude';
  if (explicit === 'gemini' || explicit === 'google' || explicit === 'vertex') return 'gemini';

  const model = opts.model?.toLowerCase();
  if (model?.startsWith('claude')) return 'claude';
  if (model?.startsWith('gemini')) return 'gemini';

  return process.env.ANTHROPIC_API_KEY ? 'claude' : 'gemini';
}

/** Default model id for a provider, honoring the per-provider env override. */
export function defaultModelFor(provider: LlmProvider): string {
  if (provider === 'claude') {
    return process.env.CLAUDE_MODEL ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_CLAUDE_MODEL;
  }
  return process.env.GEMINI_MODEL ?? 'gemini-2.0-flash-001';
}
