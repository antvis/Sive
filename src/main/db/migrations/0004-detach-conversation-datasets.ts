import type SQLite from 'better-sqlite3';

export function detachConversationDatasets(client: SQLite.Database) {
  client.exec(`
    UPDATE messages AS m
    SET analysis_options = json_insert(m.analysis_options, '$.datasetIds', json_array(c.dataset_id))
    FROM conversations AS c
    WHERE m.conversation_id = c.id AND m.role = 'user';

    DROP INDEX idx_conversations_dataset;
    ALTER TABLE conversations DROP COLUMN dataset_id;
  `);
}
