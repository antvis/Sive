import { createRepositories } from '../db/repository';
import type { DBConnection } from '../db/repository/db-connection';
import { AnalysisService } from './analysis';
import { ChartService } from './chart';
import { ConversationService } from './conversation';
import { DatasetService } from './dataset';
import { ModelService } from './model';
import { SettingsService } from './settings';
import { SnippetService } from './snippet';
import { UpdateService } from './update';
import { SqlCollectionService } from './sql-collection';

export function createServices(database: DBConnection) {
  const repositories = createRepositories(database);

  const analysis = new AnalysisService(database, repositories);
  const chart = new ChartService(database, repositories);
  const dataset = new DatasetService(database, repositories);
  const conversation = new ConversationService(database, repositories);
  const snippet = new SnippetService(database, repositories);
  const settings = new SettingsService(database, repositories);
  const model = new ModelService(database, repositories);
  const update = new UpdateService();
  const sqlCollection = new SqlCollectionService(database, repositories);

  return { dataset, conversation, analysis, chart, snippet, settings, model, update, sqlCollection };
}

export type Services = ReturnType<typeof createServices>;
