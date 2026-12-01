import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const queries = sqliteTable('queries', {
  id: text('id').primaryKey(),

  datasetId: text('dataset_id').notNull(),

  name: text('name').notNull(),

  sql: text('sql').notNull(),

  updatedAt: text('updated_at').notNull(),

  deletedAt: text('deleted_at'),
});
