import { BaseAgentInputSchema } from '@fundos/validation';
import type { z } from 'zod';

export const InputSchema = BaseAgentInputSchema.extend({
  // TODO: Define specific input fields for agent-recommendation
});

export type Input = z.infer<typeof InputSchema>;
