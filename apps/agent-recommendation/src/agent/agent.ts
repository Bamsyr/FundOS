import { createEssentialAgent } from '@fundos/mcp';
import { systemPrompt } from './prompts/system.prompt';
import { InputSchema } from './schemas/input.schema';
import { OutputSchema } from './schemas/output.schema';

export const agent = {
  name: 'agent-recommendation',
  description: 'Convert matches into explainable recommendation units',
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  systemPrompt,
};

/** LLM-backed agent (Claude or Gemini) preloaded with the MCP essential tools. */
export const llmAgent = createEssentialAgent({
  name: 'agent-recommendation',
  system: systemPrompt,
});

console.log('ADK Agent "agent-recommendation" initialized');
