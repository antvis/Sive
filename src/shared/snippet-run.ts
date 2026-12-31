import { z } from 'zod';
import { sqlCollectionExecuteInputSchema } from './sql-collection';

const snippetQuerySchema = z.object({
  datasetIds: z.array(z.string().min(1)).min(1).max(100),
  sql: sqlCollectionExecuteInputSchema.shape.sql,
  parameters: z.record(z.string().max(64), z.string().max(512)),
});

export const snippetRunSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(4000),
  question: z.string().trim().min(1).max(16000),
  updatedAt: z.string().min(1),
  query: snippetQuerySchema,
  preview: z.boolean(),
});

export type SnippetQuery = z.infer<typeof snippetQuerySchema>;

export type SnippetRunInput = z.infer<typeof snippetRunSchema>;

export function parameterNames(sql: string) {
  return [...new Set(Array.from(sql.matchAll(/\{\{([\p{L}_][\p{L}\d_]{0,63})\}\}/gu), (m) => m[1]))].filter(
    (key) => !Object.hasOwn(Object.prototype, key),
  );
}

// A single-year file may have no year column. Only follow an explicit year
// label in a simple SELECT, never a filter, calculation, parameter or date.
export function alignYearProjection(sql: string, from?: string, to?: string) {
  if (!from || !to || from === to || !/^\d{4}$/.test(from) || !/^\d{4}$/.test(to)) return sql;
  if (/\b(?:union|intersect|except)\b/i.test(sql)) return sql;
  return sql.replace(
    /^(\s*select\s+(?:distinct\s+)?(?:[\w.\p{L}]+\s*,\s*)*'?)((?:19|20)\d{2})(?='?\s+as\s+(?:"(?:year|年份|年度)"|year|年份|年度)\s*(?:,|from\b))/iu,
    (text, prefix, year) => (year === from ? prefix + to : text),
  );
}

export function plainSnippetText(text: string) {
  return text.replace(
    /\[([^\]]+)\]\((?:metric_value|metric_name|delta_value|ratio_value|trend_desc|dim_value|time_desc)\)/g,
    '$1',
  );
}
