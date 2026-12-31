import path from 'node:path';
import { z } from 'zod';
import {
  sqlCollectionGenerateInputSchema,
  sqlCollectionExecuteInputSchema,
  sqlCollectionInputSchema,
} from '@shared/sql-collection';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import type { WebContents } from 'electron';
import type { DataSourceConfig, DatasetSemantic, SnippetSaveInput, SnippetUpdateInput } from '@shared/schema';
import type { Services } from '../services';
import type {
  AnalysisStartInput,
  DatasetPreviewOptions,
  ModelConnectionInput,
  ModelInput,
  Preferences,
  SnippetExportInput,
  WorkspaceChanges,
} from '@shared/api';
import { snippetRunSchema } from '@shared/snippet-run';
import { FILE_SOURCES } from '@shared/dataSource';
import { analysisStartSchema } from '@shared/api';
import { githubRepositoryListSchema, githubConnectionIdSchema } from '@shared/github';
import { setLocale, i18n } from '../util/i18n';
import { localSource } from '../util/localFile';
import { getStorageInfo, systemOpen } from '../util/system';
import { exportSnippet } from '../util/snippetExport';
import { updateApplicationMenu } from '../menu';

export const WORKSPACE_CHANGED_CHANNEL = 'workspace:changed';

export function registerIpc(
  services: Services,
  settingsWindow: { open: () => Promise<void>; close: (sender: WebContents) => void },
) {
  let revision = 0;
  const lastChanged = { conversations: 0, datasets: 0, snippets: 0, models: 0, preferences: 0 };
  type Section = keyof typeof lastChanged;

  services.update.onUpdateAvailable(() => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    if (window && !window.isDestroyed()) window.webContents.send('about:update-available');
  });

  const changed = (...sections: Section[]) => {
    revision += 1;
    for (const section of sections) lastChanged[section] = revision;
    for (const { webContents } of BrowserWindow.getAllWindows()) {
      if (!webContents.isDestroyed()) webContents.send(WORKSPACE_CHANGED_CHANNEL, revision);
    }
  };

  services.analysis.onActivityChange = () => changed('conversations');

  ipcMain.handle('settingsOpen', () => settingsWindow.open());
  ipcMain.on('settingsClose', ({ sender }) => settingsWindow.close(sender));
  ipcMain.handle(
    'windowIsFullscreen',
    ({ sender }) => BrowserWindow.fromWebContents(sender)?.isFullScreen() ?? false,
  );

  ipcMain.handle('workspaceGetState', async (_event, value?: unknown) => {
    const since = z.int().min(0).max(revision).optional().parse(value) ?? -1;
    // Capture all sections at the same revision before yielding to file I/O.
    const state: WorkspaceChanges = { revision };
    if (lastChanged.conversations > since) {
      state.conversations = services.conversation.list();
      state.conversationActivities = services.analysis.getActivities();
      state.archivedConversations = services.conversation.listArchived();
    }
    if (lastChanged.snippets > since) state.snippets = services.snippet.list();
    if (lastChanged.models > since) {
      state.models = services.model.list();
      state.activeModelId = services.settings.getActiveModel().providerId;
    }
    if (lastChanged.preferences > since) state.preferences = services.settings.getPreferences();
    if (lastChanged.datasets > since) state.datasets = await services.dataset.listSummaries();
    return state;
  });

  ipcMain.handle('datasetSelectLocal', async (event, lastDirectory?: string) => {
    const extensions = FILE_SOURCES.flatMap<string>((source) => source.action.extensions);
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
      title: i18n('datasets.import.fileDialogTitle'),
      defaultPath: typeof lastDirectory === 'string' && lastDirectory ? lastDirectory : undefined,
      properties: ['openFile'],
      filters: [
        {
          name: i18n('datasets.import.allFilesFilter'),
          extensions,
        },
      ],
    });
    if (result.canceled) return null;
    const filePath = result.filePaths[0];
    return {
      name: path.basename(filePath, path.extname(filePath)).trim(),
      sourceConfig: localSource(filePath),
      directory: path.dirname(filePath),
    };
  });

  ipcMain.handle('datasetRefresh', async (_event, id: string) => {
    await services.analysis.beginDatasetUpdate(id);
    try {
      await services.dataset.refresh(id);
    } finally {
      services.analysis.endDatasetUpdate(id);
    }
    changed('datasets');
  });

  ipcMain.handle('datasetGet', (_event, id: string) => services.dataset.getDetail(id));

  ipcMain.handle('datasetListMcpTools', async (_event, id: unknown) => {
    const { tools, countChanged } = await services.dataset.listMcpTools(z.string().min(1).parse(id));
    if (countChanged) changed('datasets');
    return tools;
  });

  ipcMain.handle('datasetToggleMcpTool', (_event, id: unknown, name: unknown, enabled: unknown) => {
    const toggled = services.dataset.toggleMcpTool(
      z.string().min(1).parse(id),
      z.string().min(1).parse(name),
      z.boolean().parse(enabled),
    );
    if (toggled) changed('datasets');
  });

  ipcMain.handle('datasetTest', (_event, sourceConfig: DataSourceConfig, authSessionId?: string) =>
    services.dataset.test(sourceConfig, authSessionId),
  );

  ipcMain.handle('githubConnect', (_event, connectionId: unknown) =>
    services.dataset.connectGitHub(githubConnectionIdSchema.parse(connectionId)),
  );

  ipcMain.handle('githubConnectWait', (_event, connectionId: unknown) =>
    services.dataset.waitForGitHubConnect(githubConnectionIdSchema.parse(connectionId)),
  );

  ipcMain.handle('githubConnectCancel', (_event, connectionId: unknown) =>
    services.dataset.cancelGitHubConnect(githubConnectionIdSchema.parse(connectionId)),
  );

  ipcMain.handle('githubRepositories', (_event, input: unknown) =>
    services.dataset.githubRepositories(githubRepositoryListSchema.parse(input)),
  );

  ipcMain.handle('oAuthStart', async (event, type: DataSourceConfig['type']) => {
    const result = await services.dataset.oAuthStart(type);
    if (process.platform === 'darwin') app.focus({ steal: true });
    const window = BrowserWindow.fromWebContents(event.sender);
    window?.show();
    window?.focus();
    return result;
  });

  ipcMain.handle('datasetExtractText', (_event, text: string) =>
    services.dataset.extractText(
      text,
      services.model.getDefaultModelConfig(),
      services.settings.getPreferences().language,
    ),
  );

  ipcMain.handle(
    'datasetSave',
    async (_event, name: string, sourceConfig: DataSourceConfig, id?: string, authSessionId?: string) => {
      if (id) await services.analysis.beginDatasetUpdate(id);
      try {
        const saved = await services.dataset.save(name, sourceConfig, id, authSessionId);
        changed('datasets');
        return saved;
      } finally {
        if (id) services.analysis.endDatasetUpdate(id);
      }
    },
  );

  ipcMain.handle('datasetPreview', (_event, id: string, table?: string, options?: DatasetPreviewOptions) =>
    services.dataset.preview(id, table, options),
  );

  ipcMain.handle('datasetSuggest', (_event, id: string) =>
    services.dataset.suggest(
      id,
      services.model.getDefaultModelConfig(),
      services.settings.getPreferences().language,
    ),
  );

  ipcMain.handle('sqlCollectionExecute', async (_event, value: unknown) => {
    const input = sqlCollectionExecuteInputSchema.parse(value);
    await services.dataset.prepareOAuth(input.datasetId);
    return services.sqlCollection.execute(input, services.settings.getPreferences().engine);
  });

  ipcMain.handle('sqlCollectionGenerate', async (_event, value: unknown) => {
    const input = sqlCollectionGenerateInputSchema.parse(value);
    const model = services.model.getDefaultModelConfig();
    await services.dataset.prepareOAuth(input.datasetId);
    return services.sqlCollection.generate(input, model, services.settings.getPreferences());
  });

  ipcMain.handle('sqlCollectionList', (_event, datasetId: unknown) =>
    services.sqlCollection.list(z.string().min(1).parse(datasetId)),
  );

  ipcMain.handle('sqlCollectionSave', (_event, value: unknown) =>
    services.sqlCollection.save(sqlCollectionInputSchema.parse(value)),
  );

  ipcMain.handle('sqlCollectionDelete', (_event, datasetId: unknown, id: unknown) =>
    services.sqlCollection.remove(z.string().min(1).parse(datasetId), z.string().min(1).parse(id)),
  );

  ipcMain.handle('datasetRename', (_event, id: string, name: string) => {
    services.dataset.rename(id, name);
    changed('datasets');
  });

  ipcMain.handle('datasetDelete', (_event, id: string) => {
    services.dataset.remove(id);
    changed('datasets');
  });

  ipcMain.handle('datasetSaveSemantic', (_event, id: string, semantic: DatasetSemantic) => {
    services.dataset.saveSemantic(id, semantic);
    changed('datasets');
  });

  ipcMain.handle('conversationRename', (_event, id: string, title: string) => {
    services.conversation.rename(id, title);
    changed('conversations');
  });

  ipcMain.handle('conversationArchive', async (_event, id: string) => {
    services.conversation.archive(id);
    await services.analysis.disposeConversationAgents([id]);
    changed('conversations');
  });

  ipcMain.handle('conversationRestore', (_event, id: string) => {
    services.conversation.restore(id);
    changed('conversations');
  });

  ipcMain.handle('conversationPurge', async (_event, ids: string[]) => {
    services.conversation.purge(ids);
    for (const id of ids) services.analysis.cancel(id);
    await services.analysis.disposeConversationAgents(ids);
    changed('conversations', 'snippets');
  });

  ipcMain.handle('analysisStart', async ({ sender }, input: AnalysisStartInput, subscriptionId: string) => {
    input = await analysisStartSchema.parseAsync(input);
    if (input.datasetIds.length === 1) await services.dataset.prepareOAuth(input.datasetIds[0]);
    const titleUpdate = services.analysis.start(
      input,
      services.model.getDefaultModelConfig(),
      services.settings.getPreferences(),
      (chunk) => {
        if (!sender.isDestroyed()) sender.send('analysis:chunk', subscriptionId, input.message.id, chunk);
      },
    );
    void titleUpdate?.then((renamed) => {
      if (renamed) changed('conversations');
    });
  });

  ipcMain.handle('analysisReconnect', ({ sender }, conversationId: string, subscriptionId: string) => {
    return services.analysis.reconnect(conversationId, (messageId, chunk) => {
      if (!sender.isDestroyed()) sender.send('analysis:chunk', subscriptionId, messageId, chunk);
    });
  });

  ipcMain.handle('analysisCancel', (_event, conversationId: string) =>
    services.analysis.cancel(conversationId),
  );

  ipcMain.handle('analysisGetMessages', (_event, conversationId: string) =>
    services.analysis.getMessages(conversationId),
  );

  ipcMain.handle('analysisMarkRead', (_event, conversationId: string, messageId: string) => {
    if (typeof conversationId !== 'string' || !conversationId || typeof messageId !== 'string' || !messageId)
      throw new Error(i18n('errors.conversation.invalidReadStatus'));
    services.analysis.markRead(conversationId, messageId);
  });

  ipcMain.handle('snippetSave', (_event, input: SnippetSaveInput) => {
    z.string().min(1).parse(input.messageId);
    z.string().min(1).parse(input.toolCallId);
    const result = services.snippet.save(input);
    changed('snippets');
    return result;
  });

  ipcMain.handle('snippetQuery', (_event, id: unknown) =>
    services.snippet.query(z.string().min(1).parse(id)),
  );

  ipcMain.handle('snippetRun', async (_event, value: unknown) => {
    const input = snippetRunSchema.parse(value);
    for (const id of input.query.datasetIds) await services.dataset.prepareOAuth(id);
    const result = await services.snippet.run(input, services.settings.getPreferences().engine);
    if (!input.preview) changed('snippets');
    return result;
  });

  ipcMain.handle('snippetApplyPreview', (_event, previewId: unknown) => {
    services.snippet.applyPreview(z.uuid().parse(previewId));
    changed('snippets');
  });

  ipcMain.handle('snippetRemove', (_event, snippetId: string) => {
    services.snippet.remove(z.string().min(1).parse(snippetId));
    changed('snippets');
  });

  ipcMain.handle('snippetUpdate', (_event, snippetId: string, input: SnippetUpdateInput) => {
    z.string().min(1).nullable().optional().parse(input.themeId);
    services.snippet.update(z.string().min(1).parse(snippetId), input);
    changed('snippets');
  });

  ipcMain.handle('snippetExport', (event, input: SnippetExportInput) =>
    exportSnippet(input, BrowserWindow.fromWebContents(event.sender)!),
  );

  ipcMain.handle('settingsSavePreferences', (_event, preferences: Preferences) => {
    services.settings.savePreferences(preferences);
    services.update.setAutomatic(preferences.autoCheckUpdates);
    setLocale(preferences.language);
    updateApplicationMenu();
    changed('preferences');
  });

  ipcMain.handle('systemGetStorageInfo', () => getStorageInfo());

  ipcMain.handle('systemOpen', (_event, type: 'directory' | 'url', path: string) => systemOpen(type, path));

  ipcMain.handle('aboutGetVersion', () => app.getVersion());

  ipcMain.handle('aboutCheckUpdates', () => services.update.check());

  ipcMain.handle('aboutTakeUpdateNotification', () => services.update.takeNotification());

  ipcMain.handle('modelListAvailable', (_event, input: ModelConnectionInput) =>
    services.model.listAvailable(input),
  );

  ipcMain.handle('modelSave', async ({ sender }, input: ModelInput) => {
    await services.model.test(input, (progress) => {
      if (!sender.isDestroyed()) sender.send('model:test-progress', progress);
    });
    services.model.save(input);
    changed('models');
  });

  ipcMain.handle('modelActivate', (_event, id: string, model?: string) => {
    services.model.activate(id, model);
    changed('models');
  });

  ipcMain.handle('modelDelete', (_event, id: string) => {
    services.model.remove(id);
    changed('models');
  });
}
