import { BaseAgentOutputSchema } from '@fundos/validation';
import { z } from 'zod';

export const IngestionOutputSchema = BaseAgentOutputSchema.extend({
  ingestedId: z.string().optional(),
  data: z.any().optional(),
});

export type IngestionOutput = z.infer<typeof IngestionOutputSchema>;
