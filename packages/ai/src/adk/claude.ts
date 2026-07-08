import Anthropic from '@anthropic-ai/sdk';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { AdkAgent } from './agent.js';
import { DEFAULT_CLAUDE_MODEL } from './provider.js';
import type { AgentResult, RunContext } from './runner.js';

export interface ClaudeConfig {
  apiKey?: string; // default: process.env.ANTHROPIC_API_KEY
  model?: string; // default: process.env.CLAUDE_MODEL ?? 'claude-opus-4-8'
}

let cachedClient: Anthropic | undefined;

export function createClaudeClient(config: ClaudeConfig = {}): Anthropic {
  const apiKey = config.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY environment variable is required for the Claude provider');
  }
  if (!config.apiKey && cachedClient) return cachedClient;
  const client = new Anthropic({ apiKey });
  if (!config.apiKey) cachedClient = client;
  return client;
}

/** Map an AdkTool's zod schema to an Anthropic `input_schema` (JSON Schema). */
function toClaudeTool(tool: AdkAgent['tools'][number]): Anthropic.Tool {
  const schema = zodToJsonSchema(tool.schema, { target: 'openApi3' }) as Record<string, unknown>;
  // Anthropic expects a bare JSON-Schema object — drop the `$schema` wrapper key.
  // biome-ignore lint/performance/noDelete: one-time schema cleanup
  delete schema.$schema;
  return {
    name: tool.name,
    description: tool.description,
    input_schema: schema as Anthropic.Tool.InputSchema,
  };
}

/**
 * Run an agent on Claude with the standard tool-use loop.
 *
 * Each `tool_use` block is executed via the agent's tool handler and fed back
 * as a `tool_result`; the loop continues until Claude stops requesting tools.
 * Adaptive thinking is enabled (recommended on Opus 4.x) and the full assistant
 * content — including thinking blocks — is replayed unchanged each turn.
 */
export async function runClaudeAgent(
  agent: AdkAgent,
  input: string,
  ctx?: RunContext,
): Promise<AgentResult> {
  const client = createClaudeClient();
  const model = agent.model.startsWith('claude') ? agent.model : DEFAULT_CLAUDE_MODEL;

  const tools = agent.tools.map(toClaudeTool);
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: input }];
  const toolCalls: { tool: string; args: unknown; result: unknown }[] = [];

  // Bounded loop so a misbehaving model can't spin forever.
  for (let turn = 0; turn < 8; turn++) {
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: agent.config.maxOutputTokens,
      system: agent.system,
      ...(tools.length > 0 ? { tools } : {}),
      messages,
    };
    // Adaptive thinking is recommended on Opus 4.x but not typed in older SDKs;
    // attach it directly so the runner stays version-robust.
    (params as unknown as Record<string, unknown>).thinking = { type: 'adaptive' };
    const response = await client.messages.create(params);

    if (response.stop_reason === 'refusal') {
      return { text: 'The request was declined.', toolCalls };
    }

    const toolUses = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
    );

    if (response.stop_reason !== 'tool_use' || toolUses.length === 0) {
      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('');
      return { text, toolCalls };
    }

    // Preserve the full assistant turn (thinking + tool_use) before replying.
    messages.push({ role: 'assistant', content: response.content });

    const results = await Promise.all(
      toolUses.map(async (tc) => {
        const tool = agent.tools.find((t) => t.name === tc.name);
        let result: unknown;
        let isError = false;
        try {
          if (!tool) throw new Error(`Tool ${tc.name} not found`);
          result = await tool.handler(tc.input, { ...ctx });
        } catch (err) {
          isError = true;
          result = { error: err instanceof Error ? err.message : 'tool failed' };
        }
        toolCalls.push({ tool: tc.name, args: tc.input, result });
        return {
          type: 'tool_result' as const,
          tool_use_id: tc.id,
          content: JSON.stringify(result),
          ...(isError ? { is_error: true } : {}),
        };
      }),
    );

    messages.push({ role: 'user', content: results });
  }

  return { text: '', toolCalls };
}
