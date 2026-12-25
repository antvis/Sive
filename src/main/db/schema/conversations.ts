import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { messages } from './messages';

export const conversations = sqliteTable('conversations', {
  // Unique identifier of the conversation.
  id: text('id').primaryKey(),

  // Title of the conversation.
  title: text('title').notNull(),

  // Creation timestamp.
  createdAt: text('created_at').notNull(),

  // Timestamp of the last message addition.
  updatedAt: text('updated_at').notNull(),

  // Timestamp when the conversation was archived; cleared on restore.
  archivedAt: text('archived_at'),

  // Irreversible soft deletion timestamp.
  deletedAt: text('deleted_at'),
});

export type ConversationRow = typeof conversations.$inferSelect;

export type ConversationInsert = typeof conversations.$inferInsert;

export type ConversationUpdate = Partial<Omit<ConversationInsert, 'id' | 'createdAt'>>;

export const conversationSummaries = sqliteTable('conversation_summaries', {
  conversationId: text('conversation_id')
    .primaryKey()
    .references(() => conversations.id, { onDelete: 'cascade' }),

  // First user message not included in the summary, never a synthetic model message.
  resumeMessageId: text('resume_message_id')
    .notNull()
    .references(() => messages.id, { onDelete: 'cascade' }),

  scope: text('scope').notNull(),

  summary: text('summary').notNull(),

  partial: integer('partial', { mode: 'boolean' }).notNull(),
});

export type ConversationSummary = typeof conversationSummaries.$inferSelect;
