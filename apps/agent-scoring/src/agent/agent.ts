import { createEssentialAgent } from '@fundos/mcp';
import { systemPrompt } from './prompts/system.prompt';
import { InputSchema } from './schemas/input.schema';
import { OutputSchema } from './schemas/output.schema';

export const agent = {
  name: 'agent-scoring',
  description: 'Compute structured project score from project + market + compliance signals',
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  systemPrompt,
};

/** LLM-backed agent (Claude or Gemini) preloaded with the MCP essential tools. */
export const llmAgent = createEssentialAgent({ name: 'agent-scoring', system: systemPrompt });

console.log('ADK Agent "agent-scoring" initialized');
