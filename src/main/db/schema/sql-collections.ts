import { sql } from 'drizzle-orm';
import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const sqlCollections = sqliteTable(
  'sql_collections',
  {
    id: text('id').primaryKey(),

    datasetId: text('dataset_id').notNull(),

    name: text('name').notNull(),

    sql: text('sql').notNull(),

    createdAt: text('created_at').notNull(),

    updatedAt: text('updated_at').notNull(),

    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_sql_collections_dataset').on(
      table.datasetId,
      table.deletedAt,
      sql`${table.updatedAt} DESC`,
      table.id,
    ),
  ],
);
