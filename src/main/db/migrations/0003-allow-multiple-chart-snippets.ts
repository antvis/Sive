import type SQLite from 'better-sqlite3';

export function allowMultipleChartSnippets(client: SQLite.Database) {
  // Rebuild to remove the inline UNIQUE constraint on message_id. Unlike titles and
  // summaries, the chart spec is unchanged when a saved snippet is edited.
  client.exec(`
    CREATE TABLE snippets_new (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      tool_call_id TEXT,
      trace TEXT,
      question TEXT NOT NULL,
      intent TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      spec TEXT NOT NULL,
      tags TEXT NOT NULL,
      metrics TEXT NOT NULL,
      template_id TEXT NOT NULL DEFAULT 'default',
      theme_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      CONSTRAINT snippets_message_tool_call_unique UNIQUE (message_id, tool_call_id)
    );

    INSERT INTO snippets_new (
      id, message_id, tool_call_id, trace, question, intent, title, summary, spec,
      tags, metrics, template_id, theme_id, created_at, updated_at, deleted_at
    )
    SELECT s.id, s.message_id, (
      SELECT part.value ->> '$.toolCallId'
      FROM json_each(m.parts) AS part
      WHERE part.value ->> '$.type' = 'tool-visualize'
        AND part.value ->> '$.state' = 'output-available'
        AND part.value -> '$.output.spec' = json(s.spec)
        AND (s.trace ->> '$.toolCallId' IS NULL
          OR part.value ->> '$.input.analysisId' IS NULL
          OR part.value ->> '$.input.analysisId' = s.trace ->> '$.toolCallId')
      LIMIT 1
    ), s.trace, s.question, s.intent, s.title, s.summary, s.spec,
      s.tags, s.metrics, s.template_id, s.theme_id, s.created_at, s.updated_at, s.deleted_at
    FROM snippets AS s LEFT JOIN messages AS m ON m.id = s.message_id;

    DROP TABLE snippets;
    ALTER TABLE snippets_new RENAME TO snippets;
    CREATE INDEX idx_snippets_list ON snippets (deleted_at, updated_at DESC, id);
  `);
}
