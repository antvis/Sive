import type SQLite from 'better-sqlite3';

export function detachConversationDatasets(client: SQLite.Database) {
  client.exec(`
    ALTER TABLE messages ADD COLUMN source_context TEXT;

    UPDATE messages AS m
    SET source_context = json_object('datasetIds', json_array(c.dataset_id))
    FROM conversations AS c
    WHERE m.conversation_id = c.id AND m.role = 'user';

    DROP INDEX idx_conversations_dataset;
    ALTER TABLE conversations DROP COLUMN dataset_id;
  `);
}
