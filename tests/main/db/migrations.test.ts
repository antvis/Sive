import { dirname } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeWorkspace } from '../../../src/main/db/migrations/0001-initialize-workspace';
import { addSnippetThemeId } from '../../../src/main/db/migrations/0002-add-snippet-theme-id';
import { migrateDatabase } from '../../../src/main/db/migrations';
import { DBConnection } from '../../../src/main/db/repository/db-connection';
import { SnippetRepo } from '../../../src/main/db/repository/snippet-repo';
import { createTestDb } from '../../helpers/db';

describe('database migrations', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(() => testDb.close());

  it('sets the schema version when creating a database', () => {
    const client = testDb.database.connection.$client;

    expect(client.pragma('user_version', { simple: true })).toBe(5);
    expect(client.prepare('SELECT theme_id, tool_call_id FROM snippets').columns()).toHaveLength(2);
  });

  it('upgrades v3 conversations and preserves the selected files when reopening v5', () => {
    const client = testDb.database.connection.$client;
    client.exec('DROP TABLE conversation_summaries; DROP TABLE messages; DROP TABLE conversations');
    initializeWorkspace(client);
    client.exec(`
      INSERT INTO conversations (id, dataset_id, title, created_at, updated_at)
      VALUES ('c', 'a', 'Title', 'created', 'updated');
      INSERT INTO messages (id, conversation_id, sequence, role, parts, analysis_options, created_at, updated_at)
      VALUES ('q', 'c', 0, 'user', '[]', '{"model":"test"}', 'created', 'updated'),
             ('r', 'c', 1, 'assistant', '[]', '{}', 'created', 'updated');
      PRAGMA user_version = 3;
    `);

    migrateDatabase(client);
    expect(client.pragma('user_version', { simple: true })).toBe(5);
    expect(client.prepare('SELECT * FROM conversation_summaries').all()).toEqual([]);
    expect(
      client
        .prepare('SELECT * FROM conversations')
        .columns()
        .map(({ name }) => name),
    ).not.toContain('dataset_id');
    expect(client.pragma('table_info(conversations)')).not.toContainEqual(
      expect.objectContaining({ name: 'dataset_ids' }),
    );
    expect(
      client.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'idx_conversations_dataset'").get(),
    ).toBeUndefined();

    migrateDatabase(client);
    expect(
      client.prepare('SELECT source_context, analysis_options FROM messages ORDER BY sequence').all(),
    ).toEqual([
      { source_context: '{"datasetIds":["a"]}', analysis_options: '{"model":"test"}' },
      { source_context: null, analysis_options: '{}' },
    ]);
  });

  it.each([
    { spec: { type: 'column', data: [] }, other: 'Other', trace: null },
    { spec: 'Summary', other: 'Other', trace: null },
    { spec: 'Summary', other: 'Summary', trace: { toolCallId: 'analysis-1' } },
  ])(
    'links a v2 snippet to the matching chart after editing and reopening: $spec',
    async ({ spec, other, trace }) => {
      const client = testDb.database.connection.$client;
      client.exec(
        'DROP TABLE conversation_summaries; DROP TABLE snippets; DROP TABLE messages; DROP TABLE conversations',
      );
      initializeWorkspace(client);
      addSnippetThemeId(client);
      client.pragma('user_version = 2');
      const parts = [other, spec].map((chart, index) => ({
        type: 'tool-visualize',
        state: 'output-available',
        toolCallId: `chart-${index}`,
        input: { analysisId: `analysis-${index}` },
        output: { title: 'Original', spec: chart },
      }));
      client
        .prepare(
          `
        INSERT INTO messages (id, conversation_id, sequence, role, parts, created_at, updated_at)
        VALUES ('m', 'c', 0, 'assistant', ?, 'created', 'updated')
      `,
        )
        .run(JSON.stringify(parts));
      client
        .prepare(
          `
        INSERT INTO snippets (id, message_id, question, intent, title, summary, spec, trace, tags, metrics,
          template_id, theme_id, created_at, updated_at)
        VALUES ('s', 'm', 'q', 'intent', 'Edited', 'summary', ?, ?, '[]', '[]', 'pop', 'midnight', 'created', 'updated')
      `,
        )
        .run(JSON.stringify(spec), trace && JSON.stringify(trace));

      migrateDatabase(client);
      const reopened = await DBConnection.connect(dirname(client.name));
      try {
        const repo = new SnippetRepo(reopened);
        const saved = repo.getByChart('m', 'chart-1');
        expect(saved).toMatchObject({
          id: 's',
          title: 'Edited',
          templateId: 'pop',
          themeId: 'midnight',
          spec,
        });
        repo.insert({ ...saved!, id: 's2', toolCallId: 'chart-0', spec: other });
        expect(repo.list()).toHaveLength(2);
      } finally {
        reopened.close();
      }
    },
  );

  it('rejects a database created with a newer schema version', async () => {
    const client = testDb.database.connection.$client;
    client.pragma('user_version = 999');

    await expect(DBConnection.connect(dirname(client.name))).rejects.toThrow(
      'Database schema version 999 is newer than supported version',
    );
    expect(client.pragma('user_version', { simple: true })).toBe(999);
  });

  it('rolls back schema changes and leaves the version unchanged when an upgrade fails', async () => {
    const client = testDb.database.connection.$client;
    client.exec(
      'DROP TABLE sql_collections; DROP TABLE conversations; ALTER TABLE datasets DROP COLUMN semantic',
    );
    client.pragma('user_version = 0');

    await expect(DBConnection.connect(dirname(client.name))).rejects.toThrow('no such column: semantic');
    expect(client.pragma('user_version', { simple: true })).toBe(0);
    expect(
      client.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'sql_collections'").get(),
    ).toBeUndefined();
  });
});
