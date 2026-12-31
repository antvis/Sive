import { AVA } from '@antv/ava';
import type { DuckDBEngineConfig } from '@shared/api';
import type { DataSourceConfig } from '@shared/schema';
import { datasetLabel } from '@shared/dataSource';
import {
  SQL_COLLECTION_MAX_BYTES,
  SQL_COLLECTION_MAX_ROWS,
  sqlCollectionResultSchema,
} from '@shared/sql-collection';
import { i18n } from './i18n';
import { sourceEngine } from './engine';
import { checkLocalFile, localFilePath } from './localFile';

export async function executeQuery(
  datasets: { id: string; sourceConfig: DataSourceConfig }[],
  sql: string,
  engine: DuckDBEngineConfig,
) {
  const multiple = datasets.length > 1;
  const files = datasets.map(({ sourceConfig }) => localFilePath(sourceConfig));
  if (multiple && (files.some((file) => !file) || new Set(files).size !== files.length)) {
    throw new Error(i18n('errors.analysis.localSourcesRequired'));
  }
  const sources = datasets.map(({ sourceConfig }, index) => {
    if (sourceConfig.type === 'mcp') throw new Error(i18n('snippet.run.sourceUnavailable'));
    return multiple ? { ...sourceConfig, name: datasetLabel(index) } : sourceConfig;
  });
  for (const file of files) if (file) await checkLocalFile(file);
  const ava = new AVA({ llm: { model: 'query-only' }, engine: sourceEngine(sources[0], engine) });
  try {
    await ava.source(multiple ? sources : sources[0]);
    // AVA validates a single read-only statement and enforces engine execution limits.
    const result = await ava.query(sql, {
      maxRows: SQL_COLLECTION_MAX_ROWS,
      maxResultBytes: SQL_COLLECTION_MAX_BYTES,
    });
    return sqlCollectionResultSchema.parse({
      datasetId: datasets[0].id,
      sql,
      executedAt: new Date().toISOString(),
      schema: result.schema,
      data: result.data,
      truncated: result.truncated === true,
    });
  } finally {
    await ava.dispose();
  }
}
