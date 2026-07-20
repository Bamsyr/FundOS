import { BaseAgentOutputSchema } from '@fundos/validation';
import type { z } from 'zod';

export const OutputSchema = BaseAgentOutputSchema.extend({
  // TODO: Define specific output fields for agent-profile
});

export type Output = z.infer<typeof OutputSchema>;
