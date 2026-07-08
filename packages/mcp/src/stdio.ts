/**
 * FundOS MCP server — stdio entrypoint.
 *
 * Run locally or wire into an external MCP client (e.g. Claude Desktop):
 *   { "command": "node", "args": ["packages/mcp/dist/stdio.js"] }
 *
 * Exposes the essential FundOS tools (portfolio, market, confidence, documents,
 * wallet, compliance, projects, matching) over the standard MCP stdio transport.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from './server.js';

async function main(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stderr only — stdout is the MCP wire.
  process.stderr.write('[fundos-mcp] essential tools ready on stdio\n');
}

main().catch((err) => {
  process.stderr.write(`[fundos-mcp] fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
