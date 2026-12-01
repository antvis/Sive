import { z } from 'zod';

export const QUERY_MAX_ROWS = 500;

export const QUERY_MAX_BYTES = 1024 * 1024;

export const queryInputSchema = z.object({
  datasetId: z.string().min(1),
  sql: z.string().trim().min(1).max(50000),
});

export const queryGenerateInputSchema = z.object({
  datasetId: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
  table: z.string().min(1).optional(),
});

export type QueryGenerateInput = z.infer<typeof queryGenerateInputSchema>;

export const savedQueryInputSchema = queryInputSchema.extend({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(100),
});

export const queryResultSchema = queryInputSchema.extend({
  executedAt: z.iso.datetime(),
  schema: z.array(z.object({ name: z.string(), type: z.string().optional() })),
  data: z.array(z.record(z.string(), z.json())).max(QUERY_MAX_ROWS),
  truncated: z.boolean(),
});

export type QueryInput = z.infer<typeof queryInputSchema>;

export type SavedQueryInput = z.infer<typeof savedQueryInputSchema>;

export type SavedQuery = SavedQueryInput & { id: string; createdAt: string; updatedAt: string };

export type QueryResult = z.infer<typeof queryResultSchema>;
