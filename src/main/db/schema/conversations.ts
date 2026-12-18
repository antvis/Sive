import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const conversations = sqliteTable(
  'conversations',
  {
    // Unique identifier of the conversation.
    id: text('id').primaryKey(),

    // Logical foreign key: datasets.id.
    datasetId: text('dataset_id').notNull(),

    // Ordered selection at the last submission. Older conversations use datasetId.
    datasetIds: text('dataset_ids', { mode: 'json' }).$type<string[]>(),

    // Title of the conversation.
    title: text('title').notNull(),

    // Creation timestamp.
    createdAt: text('created_at').notNull(),

    // Timestamp of the last message addition or conversation update.
    updatedAt: text('updated_at').notNull(),

    // Timestamp when the conversation was archived; cleared on restore.
    archivedAt: text('archived_at'),

    // Irreversible soft deletion timestamp.
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_conversations_dataset').on(table.datasetId, table.createdAt, table.id)],
);

export type ConversationRow = typeof conversations.$inferSelect;

export type ConversationInsert = typeof conversations.$inferInsert;

export type ConversationUpdate = Partial<Omit<ConversationInsert, 'id' | 'createdAt'>>;
