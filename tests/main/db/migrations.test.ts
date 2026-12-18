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

    expect(client.pragma('user_version', { simple: true })).toBe(4);
    expect(client.prepare('SELECT dataset_ids FROM conversations').columns()).toHaveLength(1);
    expect(client.prepare('SELECT theme_id, tool_call_id FROM snippets').columns()).toHaveLength(2);
  });

  it('upgrades v3 conversations and preserves the selected files when reopening v4', () => {
    const client = testDb.database.connection.$client;
    client.exec(`
      ALTER TABLE conversations DROP COLUMN dataset_ids;
      INSERT INTO conversations (id, dataset_id, title, created_at, updated_at)
      VALUES ('c', 'a', 'Title', 'created', 'updated');
      PRAGMA user_version = 3;
    `);

    migrateDatabase(client);
    expect(client.pragma('user_version', { simple: true })).toBe(4);
    const row = client.prepare('SELECT dataset_id, dataset_ids FROM conversations');
    expect(row.get()).toEqual({ dataset_id: 'a', dataset_ids: null });

    const selection = JSON.stringify(['b', 'a']);
    client.prepare('UPDATE conversations SET dataset_ids = ?').run(selection);
    migrateDatabase(client);
    expect(row.get()).toEqual({ dataset_id: 'a', dataset_ids: selection });
  });

  it.each([
    { spec: { type: 'column', data: [] }, other: 'Other', trace: null },
    { spec: 'Summary', other: 'Other', trace: null },
    { spec: 'Summary', other: 'Summary', trace: { toolCallId: 'analysis-1' } },
  ])(
    'links a v2 snippet to the matching chart after editing and reopening: $spec',
    async ({ spec, other, trace }) => {
      const client = testDb.database.connection.$client;
      client.exec('DROP TABLE snippets; ALTER TABLE conversations DROP COLUMN dataset_ids');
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
    client.exec('DROP TABLE sql_collections; ALTER TABLE datasets DROP COLUMN semantic');
    client.pragma('user_version = 0');

    await expect(DBConnection.connect(dirname(client.name))).rejects.toThrow('no such column: semantic');
    expect(client.pragma('user_version', { simple: true })).toBe(0);
    expect(
      client.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'sql_collections'").get(),
    ).toBeUndefined();
  });
});
