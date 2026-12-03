import type SQLite from 'better-sqlite3';
import { SchemaV1DDL } from '../ddl';

export function initializeWorkspace(client: SQLite.Database) {
  client.exec(SchemaV1DDL);

  const themeColumn = client
    .prepare("SELECT 1 FROM pragma_table_info('snippets') WHERE name = 'theme_id'")
    .get();
  if (!themeColumn) client.exec('ALTER TABLE snippets ADD COLUMN theme_id TEXT');

  client.exec("UPDATE datasets SET semantic = '{}' WHERE semantic = ''");
}
