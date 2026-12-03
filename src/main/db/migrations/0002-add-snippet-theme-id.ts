import type SQLite from 'better-sqlite3';

export function addSnippetThemeId(client: SQLite.Database) {
  client.exec('ALTER TABLE snippets ADD COLUMN theme_id TEXT');
}
