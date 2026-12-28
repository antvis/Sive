import type SQLite from 'better-sqlite3';
import { initializeWorkspace } from './0001-initialize-workspace';
import { addSnippetThemeId } from './0002-add-snippet-theme-id';
import { allowMultipleChartSnippets } from './0003-allow-multiple-chart-snippets';
import { detachConversationDatasets } from './0004-detach-conversation-datasets';
import { addConversationSummaries } from './0005-add-conversation-summaries';

const migrations = [
  initializeWorkspace,
  addSnippetThemeId,
  allowMultipleChartSnippets,
  detachConversationDatasets,
  addConversationSummaries,
];

export function migrateDatabase(client: SQLite.Database) {
  const latestVersion = migrations.length;

  const migratePending = client.transaction(() => {
    const version = client.pragma('user_version', { simple: true }) as number;
    if (version > latestVersion) {
      throw new Error(`Database schema version ${version} is newer than supported version ${latestVersion}.`);
    }
    if (version === latestVersion) return;

    for (const migrate of migrations.slice(version)) migrate(client);
    client.pragma(`user_version = ${latestVersion}`);
  });
  migratePending.immediate();
}
