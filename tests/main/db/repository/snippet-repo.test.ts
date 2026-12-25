import { dirname } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DBConnection } from '../../../../src/main/db/repository/db-connection';
import { SnippetRepo } from '../../../../src/main/db/repository/snippet-repo';
import { createTestDb } from '../../../helpers/db';

function makeSnippet(id: string, messageId: string, overrides = {}) {
  const now = new Date().toISOString();
  return {
    id,
    messageId,
    title: `snippet-${id}`,
    question: 'q',
    intent: '分类比较',
    summary: '收入为 [120万元](metric_value)。',
    spec: { type: 'column' as const, data: [{ category: '一月', value: 120 }] },
    tags: ['月度'],
    metrics: [{ label: '一月收入', value: '120', unit: '万元' }],
    templateId: 'default',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('SnippetRepo', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;
  let repo: SnippetRepo;

  beforeEach(async () => {
    testDb = await createTestDb();
    repo = new SnippetRepo(testDb.database);
  });

  afterEach(() => testDb.close());

  it('inserts and reads back a snippet', () => {
    const input = makeSnippet('s1', 'm1');
    repo.insert(input);

    expect(repo.get('s1')).toMatchObject(input);
    expect(repo.get('missing')).toBeUndefined();
  });

  it('preserves existing snippets without assigning a theme during migration', async () => {
    const input = makeSnippet('s1', 'm1', { templateId: 'circuit' });
    repo.insert(input);

    const client = testDb.database.connection.$client;
    client.exec(`
      ALTER TABLE snippets DROP COLUMN theme_id;
      DROP TABLE conversation_summaries;
      DROP TABLE messages;
      DROP TABLE conversations;
    `);
    client.pragma('user_version = 0');

    const upgraded = await DBConnection.connect(dirname(client.name));
    try {
      expect(upgraded.connection.$client.pragma('user_version', { simple: true })).toBe(5);
      expect(new SnippetRepo(upgraded).get(input.id)).toMatchObject({
        ...input,
        themeId: null,
        toolCallId: null,
      });
    } finally {
      upgraded.close();
    }
  });

  it('enforces uniqueness by message and visualize call together', () => {
    repo.insert(makeSnippet('s1', 'm1', { toolCallId: 'v1' }));
    repo.insert(makeSnippet('s2', 'm1', { toolCallId: 'v2' }));
    repo.insert(makeSnippet('s3', 'm2', { toolCallId: 'v1' }));

    expect(repo.getByChart('m1', 'v1')?.id).toBe('s1');
    expect(repo.getByChart('m1', 'v2')?.id).toBe('s2');
    expect(repo.getByChart('m2', 'v1')?.id).toBe('s3');
    expect(repo.getByChart('m2', 'v2')).toBeUndefined();
    expect(() => repo.insert(makeSnippet('s4', 'm1', { toolCallId: 'v1' }))).toThrow(/UNIQUE/);
  });

  it('keeps creation order when a template is updated', () => {
    repo.insert(makeSnippet('s1', 'm1', { createdAt: '2026-01-01T00:00:00.000Z' }));
    repo.insert(makeSnippet('s2', 'm2', { createdAt: '2026-02-01T00:00:00.000Z' }));

    repo.update('s1', { templateId: 'pop' });

    expect(repo.list().map((row) => row.id)).toEqual(['s2', 's1']);
  });

  it('lists ids by message ids and handles an empty input', () => {
    repo.insert(makeSnippet('s1', 'm1'));
    repo.insert(makeSnippet('s2', 'm2'));

    expect(repo.listIdsByMessageIds([])).toEqual([]);
    expect(repo.listIdsByMessageIds(['m1', 'm2', 'missing']).sort()).toEqual(['s1', 's2']);
  });

  it('updates fields and refreshes updatedAt', () => {
    repo.insert(makeSnippet('s1', 'm1', { updatedAt: '2026-01-01T00:00:00.000Z' }));

    const row = repo.update('s1', { title: 'renamed' });

    expect(row?.title).toBe('renamed');
    expect(row?.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
  });

  it('hard deletes a snippet', () => {
    repo.insert(makeSnippet('s1', 'm1'));

    repo.remove('s1');

    expect(repo.get('s1')).toBeUndefined();
  });
});
