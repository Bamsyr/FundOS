import { createEssentialAgent } from '@fundos/mcp';
import { systemPrompt } from './prompts/system.prompt';
import { InputSchema } from './schemas/input.schema';
import { OutputSchema } from './schemas/output.schema';

export const agent = {
  name: 'agent-profile',
  description: 'Derive investor profile snapshots and preferences',
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  systemPrompt,
};

/** LLM-backed agent (Claude or Gemini) preloaded with the MCP essential tools. */
export const llmAgent = createEssentialAgent({ name: 'agent-profile', system: systemPrompt });

console.log('ADK Agent "agent-profile" initialized');
