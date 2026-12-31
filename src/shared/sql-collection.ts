import { z } from 'zod';

export const SQL_COLLECTION_MAX_ROWS = 500;

export const SQL_COLLECTION_MAX_BYTES = 1024 * 1024;

export const SQL_MAX_LENGTH = 50000;

export const sqlCollectionExecuteInputSchema = z.object({
  datasetId: z.string().min(1),
  sql: z.string().trim().min(1).max(SQL_MAX_LENGTH),
});

export const sqlCollectionGenerateInputSchema = z.object({
  datasetId: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
  table: z.string().min(1).optional(),
});

export type SqlCollectionGenerateInput = z.infer<typeof sqlCollectionGenerateInputSchema>;

export const sqlCollectionResultSchema = sqlCollectionExecuteInputSchema.extend({
  executedAt: z.iso.datetime(),
  schema: z.array(z.object({ name: z.string(), type: z.string().optional() })),
  data: z.array(z.record(z.string(), z.json())).max(SQL_COLLECTION_MAX_ROWS),
  truncated: z.boolean(),
});

export type SqlCollectionExecuteInput = z.infer<typeof sqlCollectionExecuteInputSchema>;

export type SqlCollectionResult = z.infer<typeof sqlCollectionResultSchema>;

export const sqlCollectionInputSchema = sqlCollectionExecuteInputSchema.extend({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(100),
});

export type SqlCollectionInput = z.infer<typeof sqlCollectionInputSchema>;

export type SqlCollection = SqlCollectionInput & { id: string; createdAt: string; updatedAt: string };
