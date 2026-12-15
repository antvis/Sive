import { sql } from 'drizzle-orm';
import type { AnalysisTrace } from '@shared/analysis-trace';
import type { SnippetMetric, SnippetSpec } from '@shared/schema';
import { index, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

export const snippets = sqliteTable(
  'snippets',
  {
    // Unique identifier of the snippet.
    id: text('id').primaryKey(),

    // Logical foreign key: messages.id.
    messageId: text('message_id').notNull(),

    // The visualize call, not the analysis it used. Unmatched legacy snippets have no call ID.
    toolCallId: text('tool_call_id'),

    // Snapshot of the analysis that produced the chart.
    trace: text('trace', { mode: 'json' }).$type<AnalysisTrace>(),

    question: text('question').notNull(),

    intent: text('intent').notNull(),

    // Titles and summaries use T8 syntax.
    title: text('title').notNull(),

    summary: text('summary').notNull(),

    spec: text('spec', { mode: 'json' }).$type<SnippetSpec>().notNull(),

    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull(),

    metrics: text('metrics', { mode: 'json' }).$type<SnippetMetric[]>().notNull(),

    templateId: text('template_id').notNull().default('default'),

    themeId: text('theme_id'),

    // Timestamp when the snippet was generated after the reply completed.
    createdAt: text('created_at').notNull(),

    // Timestamp of the last save, rename, refresh, or soft deletion update.
    updatedAt: text('updated_at').notNull(),

    // Soft deletion timestamp.
    deletedAt: text('deleted_at'),
  },
  (table) => [
    unique('snippets_message_tool_call_unique').on(table.messageId, table.toolCallId),
    index('idx_snippets_list').on(table.deletedAt, sql`${table.updatedAt} DESC`, table.id),
  ],
);

export type SnippetRow = typeof snippets.$inferSelect;

export type SnippetInsert = typeof snippets.$inferInsert;

export type SnippetUpdate = Partial<Omit<SnippetInsert, 'id' | 'createdAt'>>;
