import { zodToJsonSchema } from 'zod-to-json-schema';
import type { AdkAgent } from './agent.js';
import { DEFAULT_OLLAMA_MODEL } from './provider.js';
import type { AgentResult, RunContext } from './runner.js';

/**
 * Open-source model provider — talks to any **OpenAI-compatible** chat endpoint,
 * primarily [Ollama](https://ollama.com) serving a local open-weights model
 * (default `qwen2.5:7b`). Ollama exposes `/v1/chat/completions` with native
 * `tools` / `tool_calls` support, so the FundOS tool-use loop works unchanged.
 *
 * This keeps the agents fully offline and free while remaining ADK-compatible
 * (ADK itself reaches Ollama through LiteLLM; here we speak the same wire API).
 */
export interface OllamaConfig {
  /** Base URL of the OpenAI-compatible API. Default: `OLLAMA_BASE_URL` or local. */
  baseUrl?: string;
  /** Model id (e.g. `qwen2.5:7b`, `llama3.1:8b`). Default: `OLLAMA_MODEL`. */
  model?: string;
  /** Optional bearer key (hosted OpenAI-compatible gateways). Default: `OLLAMA_API_KEY`. */
  apiKey?: string;
}

export function resolveOllamaBaseUrl(config: OllamaConfig = {}): string {
  const raw = config.baseUrl ?? process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434/v1';
  // Tolerate a bare host (no `/v1`) by appending it.
  return /\/v\d+$/.test(raw.replace(/\/$/, '')) ? raw.replace(/\/$/, '') : `${raw.replace(/\/$/, '')}/v1`;
}

interface OpenAiToolCall {
  id?: string;
  type?: string;
  function: { name: string; arguments: string };
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

/** Map an AdkTool's zod schema to an OpenAI `function` tool definition. */
function toOpenAiTool(tool: AdkAgent['tools'][number]) {
  const schema = zodToJsonSchema(tool.schema, { target: 'openApi3' }) as Record<string, unknown>;
  // biome-ignore lint/performance/noDelete: one-time schema cleanup
  delete schema.$schema;
  return {
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: schema,
    },
  };
}

/** Optional per-token callback for real-time streaming to the caller. */
export interface OllamaRunOptions {
  onToken?: (token: string) => void;
}

interface StreamedTurn {
  content: string;
  toolCalls: OpenAiToolCall[];
}

/**
 * Stream one chat-completions turn and accumulate the assistant reply.
 *
 * Streaming (`stream: true`) is used deliberately: a slow local model on CPU
 * can take minutes to produce a full non-streamed response, which trips Node's
 * undici `headersTimeout` (default 300s). With streaming the 200 arrives
 * immediately and tokens flow, so neither the headers nor the body timeout
 * fires — and the caller can render tokens live via `onToken`.
 */
async function streamTurn(
  baseUrl: string,
  apiKey: string | undefined,
  body: Record<string, unknown>,
  onToken?: (t: string) => void,
): Promise<StreamedTurn> {
  // Overall per-turn deadline so a stuck/hung stream can't block forever.
  // Generous by default because local CPU inference is slow (see OLLAMA_TIMEOUT_MS).
  const timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS) || 300_000;
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Ollama request failed (${res.status}): ${detail.slice(0, 300)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  // Accumulate streamed tool-call deltas by their `index`.
  const toolAcc: { id?: string; name: string; args: string }[] = [];

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (payload === '' || payload === '[DONE]') return;
    let chunk: {
      choices?: { delta?: { content?: string; tool_calls?: (OpenAiToolCall & { index?: number })[] } }[];
    };
    try {
      chunk = JSON.parse(payload);
    } catch {
      return;
    }
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;
    if (delta.content) {
      content += delta.content;
      onToken?.(delta.content);
    }
    for (const tc of delta.tool_calls ?? []) {
      const idx = tc.index ?? 0;
      const slot = (toolAcc[idx] ??= { name: '', args: '' });
      if (tc.id) slot.id = tc.id;
      if (tc.function?.name) slot.name = tc.function.name;
      if (tc.function?.arguments) slot.args += tc.function.arguments;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    // SSE events are newline-delimited; process complete lines only.
    while ((nl = buffer.indexOf('\n')) !== -1) {
      handleLine(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  if (buffer) handleLine(buffer);

  const toolCalls: OpenAiToolCall[] = toolAcc
    .filter((t) => t?.name)
    .map((t) => ({
      ...(t.id ? { id: t.id } : {}),
      type: 'function',
      function: { name: t.name, arguments: t.args },
    }));
  return { content, toolCalls };
}

/**
 * Run an agent on an open-source model with the standard tool-use loop.
 *
 * Each `tool_calls` entry is executed via the agent's tool handler and fed back
 * as a `role: "tool"` message; the loop continues until the model stops
 * requesting tools (bounded so a misbehaving model can't spin forever).
 */
export async function runOllamaAgent(
  agent: AdkAgent,
  input: string,
  ctx?: RunContext,
  options?: OllamaRunOptions,
): Promise<AgentResult> {
  const baseUrl = resolveOllamaBaseUrl();
  const model = agent.model || process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL;
  const apiKey = process.env.OLLAMA_API_KEY;

  const tools = agent.tools.map(toOpenAiTool);
  const messages: OpenAiMessage[] = [
    { role: 'system', content: agent.system },
    { role: 'user', content: input },
  ];
  const toolCalls: { tool: string; args: unknown; result: unknown }[] = [];

  for (let turn = 0; turn < 8; turn++) {
    const { content, toolCalls: requested } = await streamTurn(
      baseUrl,
      apiKey,
      {
        model,
        messages,
        ...(tools.length > 0 ? { tools } : {}),
        temperature: agent.config.temperature,
        max_tokens: agent.config.maxOutputTokens,
      },
      options?.onToken,
    );

    if (requested.length === 0) {
      return { text: content, toolCalls };
    }

    // Preserve the assistant turn (with its tool_calls) before replying.
    messages.push({ role: 'assistant', content, tool_calls: requested });

    for (const tc of requested) {
      const tool = agent.tools.find((t) => t.name === tc.function.name);
      let result: unknown;
      let args: unknown = {};
      try {
        args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        args = {};
      }
      try {
        if (!tool) throw new Error(`Tool ${tc.function.name} not found`);
        result = await tool.handler(args, { ...ctx });
      } catch (err) {
        result = { error: err instanceof Error ? err.message : 'tool failed' };
      }
      toolCalls.push({ tool: tc.function.name, args, result });
      messages.push({
        role: 'tool',
        tool_call_id: tc.id ?? tc.function.name,
        name: tc.function.name,
        content: JSON.stringify(result),
      });
    }
  }

  return { text: '', toolCalls };
}
