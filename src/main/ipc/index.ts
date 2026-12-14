import path from 'node:path';
import { z } from 'zod';
import {
  sqlCollectionGenerateInputSchema,
  sqlCollectionExecuteInputSchema,
  sqlCollectionInputSchema,
} from '@shared/sql-collection';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { mcpConnectionInput } from '@shared/mcp';
import type { DataSourceConfig, Semantic } from '@antv/ava';
import type { SnippetSaveInput, SnippetUpdateInput } from '@shared/schema';
import type { Services } from '../services';
import type {
  AnalysisStartInput,
  DatasetPreviewOptions,
  ModelConnectionInput,
  ModelInput,
  Preferences,
  SnippetExportInput,
} from '@shared/api';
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
  settingsWindow: {
    open: () => Promise<void>;
    close: (sender: WebContents) => void;
    openMcpImport: (id: string) => Promise<void>;
  },
) {
  let revision = 0;

  services.update.onUpdateAvailable(() => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    if (window && !window.isDestroyed()) window.webContents.send('about:update-available');
  });

  const changed = () => {
    revision += 1;
    for (const { webContents } of BrowserWindow.getAllWindows()) {
      if (!webContents.isDestroyed()) webContents.send(WORKSPACE_CHANGED_CHANNEL);
    }
  };

  services.analysis.onActivityChange = changed;

  ipcMain.handle('settingsOpen', () => settingsWindow.open());
  ipcMain.on('settingsClose', ({ sender }) => settingsWindow.close(sender));

  const parseMcp = (input: unknown) => {
    const parsed = mcpConnectionInput.safeParse(input);
    if (!parsed.success) throw new Error(i18n('errors.mcp.invalid'));
    return parsed.data;
  };

  const confirmAction = async (
    event: IpcMainInvokeEvent,
    message: string,
    detail: string,
    confirmLabel = i18n('mcpData.continue'),
  ) => {
    const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender)!, {
      type: 'question',
      message,
      detail,
      buttons: [i18n('common.actions.cancel'), confirmLabel],
      defaultId: 0,
      cancelId: 0,
    });
    return response === 1;
  };

  ipcMain.handle('mcpList', () => services.mcp.list());

  ipcMain.handle('mcpOpenImport', (_event, id: unknown) => settingsWindow.openMcpImport(z.uuid().parse(id)));

  ipcMain.handle('mcpDataSources', () => services.mcp.listSources());

  const importWindows = new WeakSet<WebContents>();
  ipcMain.handle('mcpDataTools', (event, id: unknown) => {
    const sender = event.sender;
    const owner = sender.id;
    if (!importWindows.has(sender)) {
      const close = () => services.mcp.closeImport(owner);
      sender.once('destroyed', close);
      sender.on('render-process-gone', close);
      sender.on('did-start-loading', close);
      importWindows.add(sender);
    }
    return services.mcp.listTools(z.uuid().parse(id), {
      owner,
      version: app.getVersion(),
      confirmProxy: (file, url) => confirmAction(event, i18n('mcpData.startProxy'), `${file}\n${url}`),
    });
  });

  ipcMain.on('mcpDataClose', (event, id: unknown) => {
    const parsed = z.uuid().safeParse(id);
    if (parsed.success) services.mcp.closeImport(event.sender.id, parsed.data);
  });

  ipcMain.handle('mcpFetchData', (event, id: unknown, name: unknown, json: unknown) => {
    const tool = z.string().min(1).max(256).parse(name);
    return services.mcp.fetchData(
      z.uuid().parse(id),
      tool,
      z.string().max(32768).parse(json),
      event.sender.id,
      (source, args) =>
        confirmAction(event, i18n('mcpData.unverified'), `${source}\n${tool}\n${JSON.stringify(args)}`),
    );
  });

  ipcMain.handle('mcpImportJson', async (event) => {
    const { filePaths, canceled } = await dialog.showOpenDialog(
      BrowserWindow.fromWebContents(event.sender)!,
      {
        title: i18n('settings.mcp.importJson'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile', 'showHiddenFiles'],
      },
    );
    return canceled || !filePaths[0] ? null : services.mcp.importConfig(filePaths[0]);
  });

  ipcMain.handle('mcpSave', (_event, input: unknown) => services.mcp.save(parseMcp(input)));

  ipcMain.handle('mcpDelete', (_event, id: unknown) => services.mcp.remove(z.uuid().parse(id)));

  ipcMain.handle('mcpTest', (event, input: unknown) => {
    const parsed = parseMcp(input);
    return services.mcp.test(parsed, app.getVersion(), (file) =>
      confirmAction(
        event,
        i18n('settings.mcp.confirmProxy'),
        i18n('settings.mcp.proxyDetails', [file, parsed.url]),
        i18n('connections.actions.test'),
      ),
    );
  });

  ipcMain.handle('mcpChooseProxy', async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
      title: i18n('settings.mcp.chooseProxy'),
      properties: ['openFile', 'showHiddenFiles'],
    });
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle(
    'windowIsFullscreen',
    ({ sender }) => BrowserWindow.fromWebContents(sender)?.isFullScreen() ?? false,
  );

  ipcMain.handle('workspaceGetState', () => {
    const preferences = services.settings.getPreferences();
    return {
      conversations: services.conversation.list(),
      conversationActivities: services.analysis.getActivities(),
      archivedConversations: services.conversation.listArchived(),
      datasets: services.dataset.listSummaries(),
      snippets: services.snippet.list(),
      models: services.model.list(),
      activeModelId: services.settings.getActiveModel().providerId,
      preferences,
      revision,
    };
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
    changed();
  });

  ipcMain.handle('datasetGet', (_event, id: string) => services.dataset.getDetail(id));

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
      let savedId: string;
      try {
        savedId = (await services.dataset.save(name, sourceConfig, id, authSessionId)).id;
      } finally {
        if (id) services.analysis.endDatasetUpdate(id);
      }
      changed();
      return savedId;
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
    changed();
  });

  ipcMain.handle('datasetDelete', (_event, id: string) => {
    services.dataset.remove(id);
    changed();
  });

  ipcMain.handle('datasetSaveSemantic', (_event, id: string, semantic: Semantic) => {
    services.dataset.saveSemantic(id, semantic);
    changed();
  });

  ipcMain.handle('conversationRename', (_event, id: string, title: string) => {
    services.conversation.rename(id, title);
    changed();
  });

  ipcMain.handle('conversationArchive', (_event, id: string) => {
    services.conversation.archive(id);
    changed();
  });

  ipcMain.handle('conversationRestore', (_event, id: string) => {
    services.conversation.restore(id);
    changed();
  });

  ipcMain.handle('conversationPurge', (_event, ids: string[]) => {
    services.conversation.purge(ids);
    changed();
  });

  ipcMain.handle('analysisStart', async ({ sender }, input: AnalysisStartInput, subscriptionId: string) => {
    input = await analysisStartSchema.parseAsync(input);
    await services.dataset.prepareOAuth(input.datasetId);
    const titleUpdate = services.analysis.start(
      input,
      services.model.getDefaultModelConfig(),
      services.settings.getPreferences(),
      (chunk) => {
        if (!sender.isDestroyed()) sender.send('analysis:chunk', subscriptionId, input.message.id, chunk);
      },
    );
    void titleUpdate?.then((renamed) => {
      if (renamed) changed();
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
    const result = services.snippet.save(input);
    changed();
    return result;
  });

  ipcMain.handle('snippetRemove', (_event, messageId: string) => {
    services.snippet.remove(messageId);
    changed();
  });

  ipcMain.handle('snippetUpdate', (_event, messageId: string, input: SnippetUpdateInput) => {
    z.string().min(1).nullable().optional().parse(input.themeId);
    services.snippet.update(messageId, input);
    changed();
  });

  ipcMain.handle('snippetExport', (event, input: SnippetExportInput) =>
    exportSnippet(input, BrowserWindow.fromWebContents(event.sender)!),
  );

  ipcMain.handle('settingsSavePreferences', (_event, preferences: Preferences) => {
    services.settings.savePreferences(preferences);
    services.update.setAutomatic(preferences.autoCheckUpdates);
    setLocale(preferences.language);
    updateApplicationMenu();
    changed();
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
    changed();
  });

  ipcMain.handle('modelActivate', (_event, id: string, model?: string) => {
    services.model.activate(id, model);
    changed();
  });

  ipcMain.handle('modelDelete', (_event, id: string) => {
    services.model.remove(id);
    changed();
  });
}
