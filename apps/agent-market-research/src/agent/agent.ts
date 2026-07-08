import { createEssentialAgent } from '@fundos/mcp';
import { systemPrompt } from './prompts/system.prompt';
import { InputSchema } from './schemas/input.schema';
import { OutputSchema } from './schemas/output.schema';

export const agent = {
  name: 'agent-market-research',
  description: 'Enrich projects with external market context and comparables',
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  systemPrompt,
};

/** LLM-backed agent (Claude or Gemini) preloaded with the MCP essential tools. */
export const llmAgent = createEssentialAgent({
  name: 'agent-market-research',
  system: systemPrompt,
});

console.log('ADK Agent "agent-market-research" initialized');
