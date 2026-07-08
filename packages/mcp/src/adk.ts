import { type AdkTool, createTool } from '@fundos/ai';
import { type EssentialTool, essentialTools } from './tools/registry.js';

/**
 * In-process bridge: adapt the essential MCP tools into `@fundos/ai` AdkTools so
 * an agent can "retrieve the essential tools" without spinning up a transport.
 * This is the path agents use to call MCP tools directly (Claude/Gemini tool use).
 */
export function toAdkTool(tool: EssentialTool): AdkTool {
  return createTool({
    name: tool.name,
    description: tool.description,
    schema: tool.schema,
    handler: async (input) => tool.handler(input as never),
  });
}

export function getEssentialTools(): AdkTool[] {
  return essentialTools.map(toAdkTool);
}
