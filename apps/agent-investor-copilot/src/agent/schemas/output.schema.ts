import { BaseAgentOutputSchema } from '@fundos/validation';
import type { z } from 'zod';

export const OutputSchema = BaseAgentOutputSchema.extend({
  // TODO: Define specific output fields for agent-investor-copilot
});

export type Output = z.infer<typeof OutputSchema>;
