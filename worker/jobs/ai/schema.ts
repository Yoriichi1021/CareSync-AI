import { z } from 'zod';

export const clinicalContextSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  reportedSymptoms: z.array(z.string().trim().min(1)).min(1).max(20),
  durationContext: z.string().trim().min(1).max(500).default('Not specified by patient'),
  urgencyIndicators: z.enum(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']).default('LOW'),
  suggestedQuestionsForDoctor: z.array(z.string().trim().min(1)).min(1).max(10),
  safetyNote: z.string().trim().min(1),
  provider: z.string().trim().min(1),
  model: z.string().trim().min(1),
  generatedAt: z.string().datetime(),
  processingStatus: z.enum(['COMPLETED', 'FAILED']).default('COMPLETED'),
});

export type ValidatedClinicalContext = z.infer<typeof clinicalContextSchema>;
