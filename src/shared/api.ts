import type { AnalysisStrategyConfig, EngineConfig, SuggestResult } from '@antv/ava';
import type { UIMessage, UIMessageChunk } from 'ai';
import { isTextUIPart, validateUIMessages } from 'ai';
import { z } from 'zod';
import { getMessages } from './i18n';
import type {
  SqlCollectionGenerateInput,
  SqlCollectionExecuteInput,
  SqlCollectionResult,
  SqlCollection,
  SqlCollectionInput,
} from './sql-collection';
import type { SnippetQuery, SnippetRunInput } from './snippet-run';
import type { GitHubDeviceAuthorization, GitHubRepositoryPage, GitHubRepositoryListInput } from './github';

import type {
  DataSourceConfig,
  DatasetSemantic,
  McpToolInfo,
  Profile,
  Schema,
  Snippet,
  SnippetSpec,
  SnippetContent,
  SnippetSaveInput,
  SnippetUpdateInput,
} from './schema';

export type { Snippet, SnippetContent, SnippetSaveInput, SnippetSpec, SnippetUpdateInput };

export type SnippetRunResult = SqlCollectionResult & {
  originalChart: SnippetSpec | null;
  title?: string;
  previewId?: string;
};

export type DuckDBEngineConfig = Extract<EngineConfig, { type: 'duckdb' }>;

export const PREVIEW_PAGE_SIZES = [50, 100, 200] as const;

export const DEFAULT_PREVIEW_PAGE_SIZE = 100;

export const INTERFACE_FONT_SIZES = { small: 13, default: 14, large: 15 } as const;

export type Preferences = {
  language: 'zh-CN' | 'en-US';
  theme: { mode: 'light' | 'dark' | 'system'; fontSize: number };
  agent: { maxSteps: number };
  strategy: AnalysisStrategyConfig;
  engine: DuckDBEngineConfig;
  diagnostics: { nativeCrashReporting: boolean };
  autoCheckUpdates: boolean;
};

export const DEFAULT_PREFERENCES = {
  language: 'zh-CN',
  theme: { mode: 'system', fontSize: INTERFACE_FONT_SIZES.default },
  agent: { maxSteps: 10 },
  strategy: { type: 'direct' },
  engine: {
    type: 'duckdb',
    memoryLimit: '1GB',
    threads: 1,
    queryTimeoutMs: 30000,
    maxTempDirectorySize: '1GB',
  },
  diagnostics: { nativeCrashReporting: false },
  autoCheckUpdates: true,
} satisfies Preferences;

export function analysisStrategy(
  type: 'direct' | 'loop',
  current: AnalysisStrategyConfig,
): AnalysisStrategyConfig {
  if (type === 'direct') return { type };
  return { type, maxSteps: current.type === 'loop' ? current.maxSteps : 12 };
}

export type CacheInfo = { path: string; usedBytes: number; freeBytes: number };

export type DataStorageInfo = { path: string; directory: string; sizeBytes: number };

export type StorageInfo = { cache: CacheInfo; data: DataStorageInfo };

export type UpdateResult = { currentVersion: string; latestVersion: string; hasUpdate: boolean };

export const snippetExportSchema = z.object({
  image: z.instanceof(Uint8Array),
  title: z.string(),
  target: z.enum(['clipboard', 'file']),
});

export type SnippetExportInput = z.infer<typeof snippetExportSchema>;

export type DatasetPreviewOptions = { offset: number; limit: number };

export type SupabaseOAuthResult = {
  sessionId: string;
  projects: { id: string; name: string }[];
};

export type ModelConnectionInput = {
  baseURL: string;
  apiKey?: string;
  credentialSourceId?: string;
};

export type ModelTestProgress = { completed: number; total: number; active: string[] };

export type ModelProfile = {
  id: string;
  name: string;
  model: string;
  modelIds: string[];
  baseURL: string;
  hasKey: boolean;
  updatedAt: string;
};

export type ModelInput = {
  id?: string;
  name: string;
  modelIds: string[];
  baseURL: string;
  apiKey?: string;
  credentialSourceId?: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
};

export type ChatMessage = UIMessage<{ createdAt: string; datasetIds?: string[] }>;

export type DatasetSummary = {
  id: string;
  name: string;
  sourceType: string;
  updatedAt: string;
  mcp?: { proxy: boolean; protocol: 'stdio' | 'SSE' | 'HTTP' };
  fileSize?: number;
  rowCount?: number;
  columnCount: number;
  tableCount?: number;
  toolCount?: number;
  localFile: boolean;
  fileGroupId?: string;
  fileUnavailable?: boolean;
};

export type DatasetDetail = DatasetSummary & {
  sourceConfig: DataSourceConfig;
  schema: Schema;
  profile: Profile;
  semantic: DatasetSemantic;
};

export const analysisStartSchema = z.object({
  chatId: z.string().min(1),
  datasetIds: z.array(z.string().min(1)),
  message: z.unknown().transform(async (value) => {
    const [message] = await validateUIMessages<ChatMessage>({ messages: [value] });
    if (message.role !== 'user' || !message.parts.every(isTextUIPart)) {
      throw new Error(getMessages('zh-CN')['errors.chat.userTextOnly']);
    }
    return message;
  }),
  strategy: z.discriminatedUnion('type', [
    z.object({ type: z.literal('direct'), maxRetries: z.number().int().nonnegative().optional() }),
    z.object({ type: z.literal('loop'), maxSteps: z.number().int().positive().optional() }),
  ]),
});

export type AnalysisStartInput = z.infer<typeof analysisStartSchema>;

export type AnalysisStreamChunk = UIMessageChunk | 'replaced' | null;

export type ConversationActivity = {
  conversationId: string;
  messageId: string;
  status: 'running' | 'unread' | 'idle';
};

export type WorkspaceState = {
  conversations: Conversation[];
  conversationActivities: ConversationActivity[];
  archivedConversations: Conversation[];
  datasets: DatasetSummary[];
  snippets: Snippet[];
  models: ModelProfile[];
  activeModelId: string;
  preferences: Preferences;
  revision: number;
};

export type WorkspaceChanges = Partial<WorkspaceState> & { revision: number };

export type WorkbenchApi = {
  isMacOS: boolean;
  windowIsFullscreen(): Promise<boolean>;
  windowOnFullscreenChange(callback: (fullscreen: boolean) => void): () => void;
  workspaceGetState(): Promise<WorkspaceState>;
  workspaceGetState(since: number): Promise<WorkspaceChanges>;
  workspaceOnChange(callback: (revision: number) => void): () => void;
  datasetSelectLocal(
    lastDirectory?: string,
  ): Promise<{ name: string; sourceConfig: DataSourceConfig; directory: string } | null>;
  datasetRefresh(id: string): Promise<void>;
  datasetTest(sourceConfig: DataSourceConfig, authSessionId?: string): Promise<void>;
  datasetExtractText(text: string): Promise<Record<string, unknown>[]>;
  datasetSave(
    name: string,
    sourceConfig: DataSourceConfig,
    id?: string,
    authSessionId?: string,
  ): Promise<{ id: string; updatedAt: string; tools: McpToolInfo[] }>;
  oAuthStart(type: DataSourceConfig['type']): Promise<SupabaseOAuthResult>;
  githubConnect(connectionId: string): Promise<GitHubDeviceAuthorization>;
  githubConnectWait(connectionId: string): Promise<{ login: string }>;
  githubConnectCancel(connectionId: string): Promise<void>;
  githubRepositories(input: GitHubRepositoryListInput): Promise<GitHubRepositoryPage>;
  datasetGet(id: string): Promise<DatasetDetail | null>;
  datasetListMcpTools(id: string): Promise<McpToolInfo[]>;
  datasetToggleMcpTool(id: string, name: string, enabled: boolean): Promise<void>;
  // Returns up to limit + 1 rows so the preview can determine whether another page exists.
  datasetPreview(
    id: string,
    table?: string,
    options?: DatasetPreviewOptions,
  ): Promise<Record<string, unknown>[]>;
  datasetSuggest(id: string): Promise<SuggestResult[]>;
  sqlCollectionExecute(input: SqlCollectionExecuteInput): Promise<SqlCollectionResult>;
  sqlCollectionGenerate(input: SqlCollectionGenerateInput): Promise<string>;
  sqlCollectionList(datasetId: string): Promise<SqlCollection[]>;
  sqlCollectionSave(input: SqlCollectionInput): Promise<SqlCollection>;
  sqlCollectionDelete(datasetId: string, id: string): Promise<void>;
  datasetSaveSemantic(id: string, semantic: DatasetSemantic): Promise<void>;
  datasetRename(id: string, name: string): Promise<void>;
  datasetDelete(id: string): Promise<void>;
  settingsOpen(): Promise<void>;
  settingsClose(): void;
  settingsSavePreferences(preferences: Preferences): Promise<void>;
  systemGetStorageInfo(): Promise<StorageInfo>;
  systemOpen(type: 'directory' | 'url', path: string): Promise<void>;
  aboutGetVersion(): Promise<string>;
  aboutCheckUpdates(): Promise<UpdateResult>;
  aboutTakeUpdateNotification(): Promise<UpdateResult | null>;
  aboutOnUpdateAvailable(callback: () => void): () => void;
  modelListAvailable(input: ModelConnectionInput): Promise<string[]>;
  modelSave(input: ModelInput): Promise<void>;
  modelOnTestProgress(callback: (progress: ModelTestProgress) => void): () => void;
  modelActivate(id: string, model?: string): Promise<void>;
  modelDelete(id: string): Promise<void>;
  analysisStart(input: AnalysisStartInput, subscriptionId: string): Promise<void>;
  analysisReconnect(conversationId: string, subscriptionId: string): Promise<boolean>;
  analysisCancel(conversationId: string): Promise<void>;
  analysisGetMessages(conversationId: string): Promise<ChatMessage[]>;
  analysisMarkRead(conversationId: string, messageId: string): Promise<void>;
  analysisOnChunk(
    callback: (subscriptionId: string, messageId: string, chunk: AnalysisStreamChunk) => void,
  ): () => void;
  snippetSave(input: SnippetSaveInput): Promise<Snippet>;
  snippetQuery(id: string): Promise<SnippetQuery>;
  snippetRun(input: SnippetRunInput): Promise<SnippetRunResult>;
  snippetApplyPreview(previewId: string): Promise<void>;
  snippetUpdate(snippetId: string, input: SnippetUpdateInput): Promise<void>;
  snippetRemove(snippetId: string): Promise<void>;
  snippetExport(input: SnippetExportInput): Promise<boolean>;
  conversationRename(id: string, title: string): Promise<void>;
  conversationArchive(id: string): Promise<void>;
  conversationRestore(id: string): Promise<void>;
  conversationPurge(ids: string[]): Promise<void>;
};
