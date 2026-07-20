import { z } from 'zod';

export const ConfidenceSignalSchema = z.object({
  campaignId: z.string(),
  score: z.number(),
  band: z.enum(['strong', 'moderate', 'weak', 'insufficient']),
  qualifiedCount: z.number(),
  hasLeadInvestor: z.boolean(),
  sectorAlignment: z.boolean(),
  freshness: z.number(),
  rationale: z.string(),
  updatedAt: z.string(),
  version: z.string(),
});

export const ConfidenceUpdatedEventSchema = z.object({
  campaignId: z.string(),
  signal: ConfidenceSignalSchema,
  timestamp: z.string(),
});

export type ConfidenceSignal = z.infer<typeof ConfidenceSignalSchema>;
export type ConfidenceUpdatedEvent = z.infer<typeof ConfidenceUpdatedEventSchema>;
