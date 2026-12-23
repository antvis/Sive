import type { MessageKey } from './i18n';

type DatasetSourceDefinition = {
  type: string;
  enable: boolean;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  color: string;
  logo: string;
  actionLabelKey: MessageKey;
  action: { type: 'file'; extensions: readonly string[] } | { type: 'connection' | 'import'; dialog: string };
};

export const DATA_SOURCE_GROUPS = [
  {
    titleKey: 'datasets.groups.files',
    icon: 'Files',
    sources: [
      {
        type: 'csv-file',
        enable: true,
        labelKey: 'datasets.sources.csv.label',
        descriptionKey: 'datasets.sources.csv.description',
        color: '#25804d',
        logo: './logos/csv.svg',
        action: { type: 'file', extensions: ['csv'] },
        actionLabelKey: 'datasets.actions.chooseFile',
      },
      {
        type: 'json-file',
        enable: true,
        labelKey: 'datasets.sources.json.label',
        descriptionKey: 'datasets.sources.json.description',
        color: '#8054b6',
        logo: './logos/json.svg',
        action: { type: 'file', extensions: ['json'] },
        actionLabelKey: 'datasets.actions.chooseFile',
      },
      {
        type: 'excel',
        enable: true,
        labelKey: 'datasets.sources.excel.label',
        descriptionKey: 'datasets.sources.excel.description',
        color: '#18734b',
        logo: './logos/excel.svg',
        action: { type: 'file', extensions: ['xlsx'] },
        actionLabelKey: 'datasets.actions.chooseFile',
      },
      {
        type: 'parquet',
        enable: true,
        labelKey: 'datasets.sources.parquet.label',
        descriptionKey: 'datasets.sources.parquet.description',
        color: '#a66a1c',
        logo: './logos/parquet.svg',
        action: { type: 'file', extensions: ['parquet'] },
        actionLabelKey: 'datasets.actions.chooseFile',
      },
      {
        type: 'text',
        enable: true,
        labelKey: 'datasets.sources.text.label',
        descriptionKey: 'datasets.sources.text.description',
        color: '#687682',
        logo: './logos/text.svg',
        action: { type: 'import', dialog: 'TextImportDialog' },
        actionLabelKey: 'datasets.textImport.extract',
      },
      {
        type: 'remote-file',
        enable: true,
        labelKey: 'datasets.sources.remoteFile.label',
        descriptionKey: 'datasets.sources.remoteFile.description',
        color: '#28769a',
        logo: './logos/remote-file.svg',
        action: { type: 'connection', dialog: 'RemoteFileDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
    ],
  },
  {
    titleKey: 'datasets.groups.databases',
    icon: 'Database',
    sources: [
      {
        type: 'mysql',
        enable: true,
        labelKey: 'datasets.sources.mysql.label',
        descriptionKey: 'datasets.sources.mysql.description',
        color: '#28769a',
        logo: './logos/mysql.svg',
        action: { type: 'connection', dialog: 'MySQLDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'seekdb',
        enable: true,
        labelKey: 'datasets.sources.seekdb.label',
        descriptionKey: 'datasets.sources.seekdb.description',
        color: '#0086f6',
        logo: './logos/seekdb.png',
        action: { type: 'connection', dialog: 'SeekDBDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'starrocks',
        enable: true,
        labelKey: 'datasets.sources.starrocks.label',
        descriptionKey: 'datasets.sources.starrocks.description',
        color: '#338393',
        logo: './logos/starrocks.svg',
        action: { type: 'connection', dialog: 'StarRocksDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'postgresql',
        enable: true,
        labelKey: 'datasets.sources.postgresql.label',
        descriptionKey: 'datasets.sources.postgresql.description',
        color: '#336791',
        logo: './logos/postgresql.svg',
        action: { type: 'connection', dialog: 'PostgreSQLDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'sqlite',
        enable: true,
        labelKey: 'datasets.sources.sqlite.label',
        descriptionKey: 'datasets.sources.sqlite.description',
        color: '#28769a',
        logo: './logos/sqlite.svg',
        action: { type: 'file', extensions: ['sqlite', 'sqlite3', 'db'] },
        actionLabelKey: 'datasets.actions.chooseFile',
      },
      {
        type: 'mongodb',
        enable: true,
        labelKey: 'datasets.sources.mongodb.label',
        descriptionKey: 'datasets.sources.mongodb.description',
        color: '#25804d',
        logo: './logos/mongodb.svg',
        action: { type: 'connection', dialog: 'MongoDBDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'clickhouse',
        enable: true,
        labelKey: 'datasets.sources.clickhouse.label',
        descriptionKey: 'datasets.sources.clickhouse.description',
        color: '#687682',
        logo: './logos/clickhouse.svg',
        action: { type: 'connection', dialog: 'ClickHouseDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'sqlserver',
        enable: true,
        labelKey: 'datasets.sources.sqlserver.label',
        descriptionKey: 'datasets.sources.sqlserver.description',
        color: '#cc3300',
        logo: './logos/sql-server.svg',
        action: { type: 'connection', dialog: 'SQLServerDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
    ],
  },
  {
    titleKey: 'datasets.groups.saas',
    icon: 'Stack',
    sources: [
      {
        type: 'mcp',
        enable: true,
        labelKey: 'datasets.sources.mcp.label',
        descriptionKey: 'datasets.sources.mcp.description',
        color: '#28769a',
        logo: './logos/mcp.svg',
        action: { type: 'connection', dialog: 'McpDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'github',
        enable: true,
        labelKey: 'datasets.sources.github.label',
        descriptionKey: 'datasets.sources.github.description',
        color: '#687682',
        logo: './logos/github.svg',
        action: { type: 'connection', dialog: 'GitHubDialog' },
        actionLabelKey: 'datasets.actions.connectRepository',
      },
      {
        type: 'supabase',
        enable: true,
        labelKey: 'datasets.sources.supabase.label',
        descriptionKey: 'datasets.sources.supabase.description',
        color: '#687682',
        logo: './logos/supabase.svg',
        action: { type: 'connection', dialog: 'SupabaseDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
      {
        type: 'feishu-bitable',
        enable: true,
        labelKey: 'datasets.sources.feishu.label',
        descriptionKey: 'datasets.sources.feishu.description',
        color: '#687682',
        logo: './logos/feishu-bitable.svg',
        action: { type: 'connection', dialog: 'FeishuBitableDialog' },
        actionLabelKey: 'datasets.actions.configureConnection',
      },
    ],
  },
] as const satisfies readonly {
  titleKey: MessageKey;
  icon: 'Files' | 'Database' | 'Stack';
  sources: readonly DatasetSourceDefinition[];
}[];

export type DatasetSource = (typeof DATA_SOURCE_GROUPS)[number]['sources'][number];

export type DatasetSourceAction = DatasetSource['action'];

const sources = DATA_SOURCE_GROUPS.flatMap<DatasetSource>((group) => group.sources);

export const FILE_SOURCES = sources.filter(
  (source): source is Extract<DatasetSource, { action: { type: 'file' } }> =>
    source.enable && source.action.type === 'file',
);

/**
 * Transform AVA source type to the appropriate dataset source type based on local file availability.
 */
export function inferDatasetSourceType(type: string, localFile?: boolean): string {
  if (['csv-file', 'json-file', 'parquet'].includes(type) && !localFile) {
    return 'remote-file';
  }
  return type;
}

export function findDatasetSource(type: string): DatasetSource | undefined {
  return sources.find((source) => source.type === (type === 'json' ? 'json-file' : type));
}

export function sameDatasetSelection(ids: string[], previous?: string[]): boolean {
  return ids.length === previous?.length && ids.every((id, index) => id === previous[index]);
}

// Match the selector labels with AVA's DuckDB namespaces: A ... Z, AA, AB ...
export function datasetLabel(index: number): string {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  }
  return label;
}
