import type SQLite from 'better-sqlite3';

export function addConversationDatasetIds(client: SQLite.Database) {
  client.exec('ALTER TABLE conversations ADD COLUMN dataset_ids TEXT');
}
