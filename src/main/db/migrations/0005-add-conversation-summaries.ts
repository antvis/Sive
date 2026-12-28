import type SQLite from 'better-sqlite3';

export function addConversationSummaries(client: SQLite.Database) {
  client.exec(`
    CREATE TABLE IF NOT EXISTS conversation_summaries (
      conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
      resume_message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      scope TEXT NOT NULL,
      summary TEXT NOT NULL,
      partial INTEGER NOT NULL
    );
  `);
}
