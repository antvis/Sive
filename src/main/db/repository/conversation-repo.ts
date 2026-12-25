import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { conversations, conversationSummaries } from '../schema';
import type { ConversationInsert, ConversationSummary, ConversationUpdate } from '../schema';
import type { DBConnection } from './db-connection';

export class ConversationRepo {
  constructor(private database: DBConnection) {}

  private get db() {
    return this.database.connection;
  }

  get(id: string) {
    return this.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), isNull(conversations.deletedAt)))
      .get();
  }

  getSummary(conversationId: string) {
    return this.db
      .select()
      .from(conversationSummaries)
      .where(eq(conversationSummaries.conversationId, conversationId))
      .get();
  }

  saveSummary({ conversationId, ...data }: ConversationSummary) {
    this.db
      .insert(conversationSummaries)
      .values({ conversationId, ...data })
      .onConflictDoUpdate({ target: conversationSummaries.conversationId, set: data })
      .run();
  }

  list() {
    return this.db
      .select()
      .from(conversations)
      .where(and(isNull(conversations.deletedAt), isNull(conversations.archivedAt)))
      .orderBy(desc(conversations.updatedAt), desc(conversations.id))
      .all();
  }

  listArchived() {
    return this.db
      .select()
      .from(conversations)
      .where(and(isNull(conversations.deletedAt), isNotNull(conversations.archivedAt)))
      .orderBy(desc(conversations.archivedAt), desc(conversations.id))
      .all();
  }

  insert(values: ConversationInsert) {
    return this.db.insert(conversations).values(values).returning().get();
  }

  update(id: string, values: ConversationUpdate) {
    return this.db
      .update(conversations)
      .set(values)
      .where(and(eq(conversations.id, id), isNull(conversations.deletedAt)))
      .returning()
      .get();
  }

  updateTitleIfCurrent(id: string, currentTitle: string, title: string) {
    const result = this.db
      .update(conversations)
      .set({ title })
      .where(
        and(eq(conversations.id, id), eq(conversations.title, currentTitle), isNull(conversations.deletedAt)),
      )
      .run();
    return result.changes > 0;
  }

  remove(id: string) {
    this.db.delete(conversations).where(eq(conversations.id, id)).run();
  }
}
