import { i18n } from '../../util/i18n';
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { AVA, sourceInputSchema } from '@antv/ava';
import type { DataSourceConfig as AvaSource, JavaScriptEngine } from '@antv/ava';
import { mcpConnectionInfo, openMcpSession } from '../../util/mcp';
import { createLanguageModel } from '../../ai/model';
import type { Repositories } from '../../db/repository';
import type { DBConnection } from '../../db/repository/db-connection';
import type { DatasetExtras, DatasetRow, SupabaseOAuthCredentials } from '../../db/schema/datasets';
import { required } from '../../util';
import { DEFAULT_PREVIEW_PAGE_SIZE, PREVIEW_PAGE_SIZES } from '@shared/api';
import type { DatasetPreviewOptions, Preferences } from '@shared/api';
import type { DataSourceConfig, DatasetSemantic } from '@shared/schema';
import { applyDatasetSemantic } from '../../util/ava';
import { checkLocalFile, localFilePath } from '../../util/localFile';
import { sourceEngine } from '../../util/engine';
import {
  connectGitHub,
  waitForGitHubConnect,
  cancelGitHubConnect,
  listGitHubRepositories,
} from '../../util/github/client';
import type { GitHubRepositoryListInput } from '@shared/github';
import { githubSourceSchema } from '@shared/github';
import type { ModelConfig } from '../model';
import { supabaseError } from '../../util/supabase/errors';
import { refreshSupabaseOAuth, startSupabaseOAuth } from '../../util/supabase/oauth';

const OAUTH_SESSION_TTL_MS = 10 * 60 * 1000;
const TOKEN_REFRESH_SKEW_MS = 60 * 1000;
const FILE_STAT_CONCURRENCY = 8;

type OAuthSession =
  | { type: 'supabase'; credentials: SupabaseOAuthCredentials; expiresAt: number }
  | { type: 'github'; token: string; login: string; expiresAt: number };

async function readFileSize(file: string) {
  try {
    return (await stat(file)).size;
  } catch {
    return undefined;
  }
}

type SummaryFile = { groupId?: string; size?: number };

function toSummary(row: DatasetRow, file?: SummaryFile) {
  const rowCount = row.profile.models.find((model) => model.name === row.schema.models[0]?.name)?.metrics
    .row_count;
  return {
    id: row.id,
    name: row.name,
    sourceType: row.sourceType,
    updatedAt: row.updatedAt,
    mcp: row.sourceConfig.type === 'mcp' ? mcpConnectionInfo(row.sourceConfig.options.json) : undefined,
    toolCount: row.extras?.mcpToolCount,
    fileSize: file?.size,
    fileGroupId: file?.groupId,
    localFile: Boolean(file),
    fileUnavailable: Boolean(file && file.size === undefined),
    tableCount: row.schema.models.length,
    rowCount: typeof rowCount === 'number' ? rowCount : undefined,
    columnCount: row.schema.models[0]?.columns.length ?? 0,
  };
}

export class DatasetService {
  private oauthAuthorizing = false;

  private oauthSessions = new Map<string, OAuthSession>();

  private oauthRefreshes = new Map<string, Promise<void>>();

  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  list() {
    return this.repositories.datasets.list();
  }

  async listSummaries() {
    // Share a single file check across repeated imports, without exposing paths.
    const files = new Map<string, SummaryFile>();
    const entries = this.list().map((row) => {
      const path = localFilePath(row.sourceConfig);
      if (!path) return { row };
      const file = files.get(path) ?? { groupId: row.id };
      files.set(path, file);
      return { row, file };
    });

    const pending = files.entries();

    const worker = async () => {
      for (const [file, info] of pending) info.size = await readFileSize(file);
    };

    await Promise.all(Array.from({ length: Math.min(files.size, FILE_STAT_CONCURRENCY) }, worker));
    return entries.map(({ row, file }) => toSummary(row, file));
  }

  get(id: string) {
    return this.repositories.datasets.get(id);
  }

  async getDetail(id: string) {
    const row = this.get(id);
    if (!row) return null;
    let sourceConfig = row.sourceConfig;
    switch (sourceConfig.type) {
      case 'mcp':
        sourceConfig = { type: 'mcp', options: { json: '' } };
        break;
      case 'csv-file':
      case 'json-file':
      case 'parquet':
        sourceConfig = structuredClone(sourceConfig);
        sourceConfig.options.headers = Object.fromEntries(
          Object.keys(sourceConfig.options.headers ?? {}).map((name) => [name, '']),
        );
        break;
      case 'mysql':
      case 'seekdb':
      case 'starrocks':
      case 'postgresql': {
        const { host, port, database, user } = sourceConfig.options;
        sourceConfig = {
          type: sourceConfig.type,
          options: {
            host,
            port,
            database,
            user,
            ...(sourceConfig.type === 'postgresql' ? { schema: sourceConfig.options.schema } : {}),
          },
        };
        break;
      }
      case 'sqlserver': {
        const { host, port, database, user, schema, encrypt, trustServerCertificate } =
          sourceConfig.options;
        sourceConfig = {
          type: 'sqlserver',
          options: {
            host,
            port,
            database,
            user,
            password: '',
            ...(schema ? { schema } : {}),
            ...(encrypt !== undefined ? { encrypt } : {}),
            ...(trustServerCertificate !== undefined ? { trustServerCertificate } : {}),
          },
        };
        break;
      }
      case 'mongodb': {
        const { host, port, database, user, authSource, tls, ssl } = sourceConfig.options;
        sourceConfig = {
          type: 'mongodb',
          options: { host, port, database, user, authSource, tls: tls || ssl },
        };
        break;
      }
      case 'clickhouse': {
        const { url, database, username } = sourceConfig.options;
        const address = new URL(required(url, i18n('errors.clickhouse.urlRequired')));
        address.username = '';
        address.password = '';
        address.search = '';
        address.hash = '';
        sourceConfig = {
          type: 'clickhouse',
          options: { url: address.toString(), database, username },
        };
        break;
      }
      case 'supabase': {
        const { projectRef } = sourceConfig.options;
        sourceConfig = { type: 'supabase', options: { projectRef, accessToken: '' } };
        break;
      }
      case 'github': {
        const { repository, since, maxRecords, timeoutMs } = sourceConfig.options;
        sourceConfig = { type: 'github', options: { repository, since, maxRecords, timeoutMs } };
        break;
      }
      case 'feishu-bitable': {
        const { url, appId } = sourceConfig.options;
        sourceConfig = { type: 'feishu-bitable', options: { url, appId } };
        break;
      }
    }
    const file = localFilePath(row.sourceConfig);
    return {
      ...toSummary(row, file ? { size: await readFileSize(file) } : undefined),
      sourceConfig,
      schema: row.schema,
      profile: row.profile,
      semantic: row.semantic,
    };
  }

  async oAuthStart(type: DataSourceConfig['type']) {
    if (this.oauthAuthorizing) throw new Error(i18n('errors.oauth.alreadyRunning'));
    this.oauthAuthorizing = true;
    try {
      switch (type) {
        case 'supabase': {
          const { credentials, projects } = await startSupabaseOAuth();
          const sessionId = randomUUID();
          this.oauthSessions.set(sessionId, {
            type: 'supabase',
            credentials,
            expiresAt: Date.now() + OAUTH_SESSION_TTL_MS,
          });
          return { sessionId, projects };
        }
        default:
          throw new Error(i18n('errors.oauth.unsupportedSource'));
      }
    } finally {
      this.oauthAuthorizing = false;
    }
  }

  connectGitHub(connectionId: string) {
    return connectGitHub(connectionId);
  }

  async waitForGitHubConnect(connectionId: string) {
    const session = await waitForGitHubConnect(connectionId);
    this.oauthSessions.set(connectionId, {
      type: 'github',
      ...session,
      expiresAt: Date.now() + OAUTH_SESSION_TTL_MS,
    });
    return { login: session.login };
  }

  cancelGitHubConnect(connectionId: string) {
    return cancelGitHubConnect(connectionId);
  }

  githubRepositories(input: GitHubRepositoryListInput) {
    const session = this.oauthSessions.get(input.connectionId);
    if (!session || session.type !== 'github' || session.expiresAt <= Date.now()) {
      this.oauthSessions.delete(input.connectionId);
      throw new Error(i18n('errors.github.sessionExpired'));
    }
    return listGitHubRepositories(input, session);
  }

  private withOAuthSession(sourceConfig: DataSourceConfig, sessionId?: string) {
    if (!sessionId || (sourceConfig.type !== 'supabase' && sourceConfig.type !== 'github')) {
      return { sourceConfig, extras: null };
    }
    const session = this.oauthSessions.get(sessionId);
    if (!session || session.expiresAt <= Date.now()) {
      this.oauthSessions.delete(sessionId);
      throw new Error(i18n('errors.oauth.sessionExpired'));
    }
    if (sourceConfig.type === 'github') {
      if (session.type !== 'github') throw new Error(i18n('errors.github.invalidSession'));
      return {
        sourceConfig: { ...sourceConfig, options: { ...sourceConfig.options, token: session.token } },
        extras: null,
      };
    }
    if (session.type !== 'supabase') throw new Error(i18n('errors.supabase.invalidSession'));
    const accessToken = required(session.credentials.tokens?.access_token, i18n('errors.oauth.tokenMissing'));
    return {
      sourceConfig: { ...sourceConfig, options: { ...sourceConfig.options, accessToken } },
      extras: { supabaseOAuth: session.credentials },
    };
  }

  private completeOAuth(sessionId?: string) {
    if (sessionId) this.oauthSessions.delete(sessionId);
  }

  async prepareOAuth(id: string): Promise<void> {
    const dataset = this.get(id);
    if (dataset?.sourceConfig.type !== 'supabase') return;
    const { accessToken } = dataset.sourceConfig.options;
    const oauth = dataset.extras?.supabaseOAuth;
    if (!oauth) return;
    if (accessToken && oauth.expiresAt && oauth.expiresAt - TOKEN_REFRESH_SKEW_MS > Date.now()) return;
    if (!oauth.tokens?.refresh_token) throw new Error(i18n('errors.supabase.authorizationExpired'));

    const existing = this.oauthRefreshes.get(id);
    if (existing) return existing;
    const refresh = this.refreshSupabase(id).finally(() => this.oauthRefreshes.delete(id));
    this.oauthRefreshes.set(id, refresh);
    return refresh;
  }

  private async refreshSupabase(id: string) {
    const dataset = required(this.get(id), i18n('errors.dataset.notFound'));
    if (dataset.sourceConfig.type !== 'supabase') return;
    const oauth = required(dataset.extras?.supabaseOAuth, i18n('errors.supabase.credentialsMissing'));
    const credentials = await refreshSupabaseOAuth(oauth);
    const current = required(this.get(id), i18n('errors.dataset.notFound'));
    if (current.sourceConfig.type !== 'supabase') return;
    if (current.extras?.supabaseOAuth?.tokens?.refresh_token !== oauth.tokens?.refresh_token) {
      throw new Error(i18n('errors.supabase.refreshCancelled'));
    }
    const sourceConfig = {
      ...current.sourceConfig,
      options: { ...current.sourceConfig.options, accessToken: credentials.tokens?.access_token ?? '' },
    };
    const extras: DatasetExtras = { ...current.extras, supabaseOAuth: credentials };
    this.database.write(() =>
      required(
        this.repositories.datasets.updateCredentials(id, { sourceConfig, extras }),
        i18n('errors.dataset.notFound'),
      ),
    );
  }

  async refresh(id: string) {
    await this.prepareOAuth(id);
    const original = required(this.get(id), i18n('errors.dataset.notFound'));
    const { values } = await this.readSource(original.sourceConfig, id);
    return this.database.write(() =>
      required(this.repositories.datasets.update(id, values), i18n('errors.dataset.notFound')),
    );
  }

  async test(sourceConfig: DataSourceConfig, authSessionId?: string) {
    const connection = this.withOAuthSession(sourceConfig, authSessionId);
    await this.readSource(connection.sourceConfig);
  }

  async extractText(text: string, config: ModelConfig, language: Preferences['language']) {
    const ava = new AVA({
      llm: { model: createLanguageModel(config, language), maxRetries: 0 },
      engine: { type: 'javascript' },
    });
    try {
      await ava.source({ type: 'text', options: { text } });
      const data: Record<string, unknown>[] = (ava.engine as JavaScriptEngine).getData() ?? [];
      sourceInputSchema.parse({ type: 'json', options: { data } });
      if (!data.length || !data.some((row) => Object.keys(row).length))
        throw new Error(i18n('errors.dataset.noExtractedData'));
      return data;
    } finally {
      await ava.dispose();
    }
  }

  async preview(
    id: string,
    table?: string,
    options: DatasetPreviewOptions = { offset: 0, limit: DEFAULT_PREVIEW_PAGE_SIZE },
  ) {
    await this.prepareOAuth(id);
    const dataset = required(this.get(id), i18n('errors.dataset.notFound'));
    const model = required(
      table === undefined
        ? dataset.schema.models[0]
        : dataset.schema.models.find((item) => item.name === table),
      i18n('errors.dataset.tableNotFound'),
    );
    const { offset, limit } = options;
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !PREVIEW_PAGE_SIZES.some((size) => size === limit) ||
      !Number.isSafeInteger(offset + limit + 1)
    )
      throw new Error(i18n('errors.dataset.invalidPagination'));

    const identifier = (name: string) => `"${name.replace(/"/g, '""')}"`;
    const keys =
      dataset.sourceType === 'github'
        ? ['number']
        : typeof model.primaryKey === 'string'
          ? [model.primaryKey]
          : (model.primaryKey ?? []);
    const order = keys.length ? ` ORDER BY ${keys.map(identifier).join(', ')}` : '';
    const ava = new AVA({
      llm: { model: 'preview-only' },
      engine: sourceEngine(dataset.sourceConfig),
    });
    try {
      const file = localFilePath(dataset.sourceConfig);
      if (file) await checkLocalFile(file);
      await ava.source(dataset.sourceConfig as AvaSource);
      const reference = model.tableReference;
      const tableName =
        dataset.sourceType === 'github' && reference
          ? [reference.schema, reference.table]
              .filter((part): part is string => Boolean(part))
              .map(identifier)
              .join('.')
          : identifier(model.name);
      const result = await ava.query(
        `SELECT * FROM ${tableName}${order} LIMIT ${limit + 1} OFFSET ${offset}`,
        { maxRows: limit + 1 },
      );
      return result.data;
    } finally {
      await ava.dispose();
    }
  }

  async suggest(id: string, config: ModelConfig, language: Preferences['language']) {
    await this.prepareOAuth(id);
    const dataset = required(this.get(id), i18n('errors.dataset.notFound'));
    if (dataset.sourceConfig.type === 'mcp') return [];
    const ava = new AVA({
      llm: { model: createLanguageModel(config, language) },
      engine: sourceEngine(dataset.sourceConfig),
    });
    try {
      const file = localFilePath(dataset.sourceConfig);
      if (file) await checkLocalFile(file);
      await ava.source(dataset.sourceConfig);
      await ava.schema({}, () => dataset.schema);
      await ava.profile({}, () => dataset.profile);
      await applyDatasetSemantic(ava, dataset);
      return await ava.suggest(3);
    } finally {
      await ava.dispose();
    }
  }

  private async readSource(sourceConfig: DataSourceConfig, id?: string) {
    if (sourceConfig.type === 'mcp') {
      const { json } = sourceConfig.options;
      const { name, tools, extras } = await this.inspectMcp(json, id);
      return {
        suggestedName: name,
        mcpTools: tools,
        values: {
          sourceConfig: { type: 'mcp' as const, options: { json } },
          extras,
          schema: { models: [] },
          profile: { models: [] },
        },
      };
    }
    const file = localFilePath(sourceConfig);
    if (file) await checkLocalFile(file);
    const ava = new AVA({
      llm: { model: 'data-loading-only' },
      engine: sourceEngine(sourceConfig),
    });
    try {
      await ava.source(sourceConfig);
      const schema = await ava.schema();
      const profile = await ava.profile({ metrics: ['row_count'] });
      if (!schema.models.length) throw new Error(i18n('errors.dataset.noReadableTables'));
      return { values: { sourceConfig, schema, profile } };
    } catch (error) {
      throw supabaseError(error);
    } finally {
      await ava.dispose();
    }
  }

  async save(name: string, sourceConfig: DataSourceConfig, id?: string, authSessionId?: string) {
    if (sourceConfig.type === 'github') sourceConfig = githubSourceSchema.parse(sourceConfig);
    const connection = this.withOAuthSession(sourceConfig, authSessionId);
    const { suggestedName, mcpTools, values: inspected } = await this.readSource(connection.sourceConfig, id);
    const now = new Date().toISOString();
    const values = {
      extras: connection.extras,
      ...inspected,
      name: name.trim() || suggestedName || '',
      sourceType: sourceConfig.type,
      updatedAt: now,
    };
    const result = this.database.write(() => {
      if (id) return required(this.repositories.datasets.update(id, values), i18n('errors.dataset.notFound'));
      return this.repositories.datasets.insert({
        ...values,
        id: randomUUID(),
        semantic: {},
        createdAt: now,
      });
    });
    this.completeOAuth(authSessionId);
    return { id: result.id, updatedAt: result.updatedAt, tools: mcpTools ?? [] };
  }

  rename(id: string, name: string) {
    this.database.write(() => {
      required(this.repositories.datasets.get(id), i18n('errors.dataset.notFound'));
      this.repositories.datasets.update(id, { name: name.trim() });
    });
  }

  remove(id: string) {
    this.database.write(() => {
      this.repositories.sqlCollections.removeByDatasetId(id);
      this.repositories.datasets.remove(id);
    });
  }

  private getMcpDataset(id: string) {
    const { sourceConfig, extras, updatedAt } = required(this.get(id), i18n('errors.dataset.notFound'));
    if (sourceConfig.type !== 'mcp') throw new Error(i18n('errors.mcp.config'));
    return { json: sourceConfig.options.json, extras, updatedAt };
  }

  private async inspectMcp(json: string, id?: string) {
    const session = await openMcpSession(json);
    await session.close();
    // The connection or its tool preferences may have changed while listing tools.
    const current = id ? this.getMcpDataset(id) : undefined;
    const disabled = new Set(current?.extras?.disabledMcpTools);
    const tools = session.tools.map(({ name, description }) => ({
      name,
      description: description?.trim() ?? '',
      enabled: !disabled.has(name),
    }));
    const mcpToolCount = tools.filter((tool) => tool.enabled).length;
    return { name: session.name, tools, extras: { ...current?.extras, mcpToolCount }, current };
  }

  async listMcpTools(id: string) {
    const { json } = this.getMcpDataset(id);
    const { current, tools, extras } = await this.inspectMcp(json, id);
    const countChanged = current?.json === json && current.extras?.mcpToolCount !== extras.mcpToolCount;
    if (countChanged) {
      this.database.write(() =>
        this.repositories.datasets.update(id, { extras, updatedAt: current.updatedAt }),
      );
    }
    return { tools, countChanged };
  }

  toggleMcpTool(id: string, name: string, enabled: boolean) {
    return this.database.write(() => {
      const { extras, updatedAt } = this.getMcpDataset(id);
      const disabled = new Set(extras?.disabledMcpTools);
      const wasEnabled = !disabled.has(name);
      if (wasEnabled === enabled) return false;
      if (enabled) disabled.delete(name);
      else disabled.add(name);
      const next = { ...extras, disabledMcpTools: [...disabled] };
      if (next.mcpToolCount !== undefined) next.mcpToolCount += enabled ? 1 : -1;
      // A preference change does not invalidate the connection's tool list.
      this.repositories.datasets.update(id, { extras: next, updatedAt });
      return true;
    });
  }

  saveSemantic(id: string, semantic: DatasetSemantic) {
    this.database.write(() => {
      required(this.repositories.datasets.get(id), i18n('errors.dataset.notFound'));
      this.repositories.datasets.update(id, { semantic });
    });
  }
}
