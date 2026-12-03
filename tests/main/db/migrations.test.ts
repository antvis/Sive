import { dirname } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DBConnection } from '../../../src/main/db/repository/db-connection';
import { createTestDb } from '../../helpers/db';

describe('database migrations', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(() => testDb.close());

  it('sets the schema version when creating a database', () => {
    const client = testDb.database.connection.$client;

    expect(client.pragma('user_version', { simple: true })).toBe(1);
    expect(client.prepare('SELECT theme_id FROM snippets').columns()).toHaveLength(1);
  });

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
    client.exec('ALTER TABLE snippets DROP COLUMN theme_id; ALTER TABLE datasets DROP COLUMN semantic');
    client.pragma('user_version = 0');

    await expect(DBConnection.connect(dirname(client.name))).rejects.toThrow('no such column: semantic');
    expect(client.pragma('user_version', { simple: true })).toBe(0);
    expect(
      client.prepare("SELECT 1 FROM pragma_table_info('snippets') WHERE name = 'theme_id'").get(),
    ).toBeUndefined();
  });
});
