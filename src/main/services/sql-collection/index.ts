import { i18n } from '../../util/i18n';
import { randomUUID } from 'node:crypto';
import { AVA, type DataSourceConfig as AvaSource } from '@antv/ava';
import {
  SQL_COLLECTION_MAX_BYTES,
  SQL_COLLECTION_MAX_ROWS,
  sqlCollectionExecuteInputSchema,
  sqlCollectionResultSchema,
} from '@shared/sql-collection';
import type {
  SqlCollectionGenerateInput,
  SqlCollectionExecuteInput,
  SqlCollectionInput,
} from '@shared/sql-collection';
import type { DuckDBEngineConfig, Preferences } from '@shared/api';
import type { ModelConfig } from '../model';
import { createLanguageModel } from '../../ai/model';
import type { DBConnection } from '../../db/repository/db-connection';
import type { Repositories } from '../../db/repository';
import { required } from '../../util';
import { applyDatasetSemantic } from '../../util/ava';
import { sourceEngine } from '../../util/engine';
import { checkLocalFile, localFilePath } from '../../util/localFile';

export class SqlCollectionService {
  private running = new Set<string>();

  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  async execute(input: SqlCollectionExecuteInput, engine: DuckDBEngineConfig) {
    const dataset = required(
      this.repositories.datasets.get(input.datasetId),
      i18n('errors.dataset.notFound'),
    );
    if (this.running.has(dataset.id)) throw new Error(i18n('errors.sqlCollection.running'));
    const ava = new AVA({ llm: { model: 'query-only' }, engine: sourceEngine(dataset.sourceConfig, engine) });
    this.running.add(dataset.id);
    try {
      const file = localFilePath(dataset.sourceConfig);
      if (file) await checkLocalFile(file);
      await ava.source(dataset.sourceConfig as AvaSource);
      // AVA validates a single read-only statement and enforces engine execution limits.
      const result = await ava.query(input.sql, {
        maxRows: SQL_COLLECTION_MAX_ROWS,
        maxResultBytes: SQL_COLLECTION_MAX_BYTES,
      });
      return sqlCollectionResultSchema.parse({
        ...input,
        executedAt: new Date().toISOString(),
        schema: result.schema,
        data: result.data,
        truncated: result.truncated === true,
      });
    } finally {
      try {
        await ava.dispose();
      } finally {
        this.running.delete(dataset.id);
      }
    }
  }

  async generate(input: SqlCollectionGenerateInput, model: ModelConfig, preferences: Preferences) {
    const dataset = required(
      this.repositories.datasets.get(input.datasetId),
      i18n('errors.dataset.notFound'),
    );
    const ava = new AVA({
      llm: { model: createLanguageModel(model, preferences.language), maxRetries: 0 },
      engine: sourceEngine(dataset.sourceConfig, preferences.engine),
    });
    try {
      const file = localFilePath(dataset.sourceConfig);
      if (file) await checkLocalFile(file);
      await ava.source(dataset.sourceConfig as AvaSource);
      const schema = await ava.schema();
      if (input.table && !schema.models.some((table) => table.name === input.table)) {
        throw new Error(i18n('errors.dataset.tableNotFound'));
      }
      await applyDatasetSemantic(ava, dataset);
      const prompt = input.table
        ? `Selected table: ${JSON.stringify(input.table)}. Other tables in this source may be joined if needed.\nRequest: ${input.prompt}`
        : input.prompt;
      return sqlCollectionExecuteInputSchema.shape.sql.parse(await ava.translate(prompt));
    } finally {
      await ava.dispose();
    }
  }

  list(datasetId: string) {
    required(this.repositories.datasets.get(datasetId), i18n('errors.dataset.notFound'));
    return this.repositories.sqlCollections.list(datasetId);
  }

  save(input: SqlCollectionInput) {
    return this.database.write(() => {
      required(this.repositories.datasets.get(input.datasetId), i18n('errors.dataset.notFound'));
      const existing = input.id
        ? required(
            this.repositories.sqlCollections.get(input.datasetId, input.id),
            i18n('errors.sqlCollection.notFound'),
          )
        : undefined;
      const now = new Date().toISOString();
      return this.repositories.sqlCollections.save({
        ...input,
        id: input.id ?? randomUUID(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });
    });
  }

  remove(datasetId: string, id: string) {
    this.database.write(() => this.repositories.sqlCollections.remove(datasetId, id));
  }
}
