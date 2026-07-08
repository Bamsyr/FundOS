import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { type EssentialTool, essentialTools } from './tools/registry.js';

export interface McpServerOptions {
  name?: string;
  version?: string;
  /** Tool set to expose; defaults to the full essential registry. */
  tools?: EssentialTool[];
}

/**
 * Build the FundOS MCP server, registering each essential tool. Tool results
 * are returned as a single JSON `text` content block — the standard MCP shape
 * an LLM (Claude or Gemini) consumes.
 */
export function createMcpServer(options: McpServerOptions = {}): McpServer {
  const server = new McpServer({
    name: options.name ?? 'fundos-mcp',
    version: options.version ?? '0.0.1',
  });

  for (const tool of options.tools ?? essentialTools) {
    server.tool(tool.name, tool.description, tool.schema.shape, async (args: unknown) => {
      const result = await tool.handler(args as never);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    });
  }

  return server;
}
