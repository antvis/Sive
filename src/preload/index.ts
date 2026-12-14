import '@sentry/electron/preload';
import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { ModelTestProgress, WorkbenchApi } from './api';

// The settings window can reopen the workspace before React has subscribed.
let pendingImport: string | undefined;
let openImport: ((id: string) => void) | undefined;
ipcRenderer.on('mcp:open-import', (_event, id: string) => {
  if (openImport) openImport(id);
  else pendingImport = id;
});

const api = {
  isMacOS: process.platform === 'darwin',
  windowIsFullscreen: () => ipcRenderer.invoke('windowIsFullscreen'),
  windowOnFullscreenChange: (callback) => {
    const listener = (_event: IpcRendererEvent, fullscreen: boolean) => callback(fullscreen);
    ipcRenderer.on('window:fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('window:fullscreen-changed', listener);
  },
  workspaceGetState: () => ipcRenderer.invoke('workspaceGetState'),
  workspaceOnChange: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('workspace:changed', listener);
    return () => ipcRenderer.removeListener('workspace:changed', listener);
  },
  datasetSelectLocal: (lastDirectory) => ipcRenderer.invoke('datasetSelectLocal', lastDirectory),
  datasetRefresh: (id) => ipcRenderer.invoke('datasetRefresh', id),
  datasetTest: (sourceConfig, authSessionId) =>
    ipcRenderer.invoke('datasetTest', sourceConfig, authSessionId),
  datasetExtractText: (text) => ipcRenderer.invoke('datasetExtractText', text),
  datasetSave: (name, sourceConfig, id, authSessionId) =>
    ipcRenderer.invoke('datasetSave', name, sourceConfig, id, authSessionId),
  oAuthStart: (type) => ipcRenderer.invoke('oAuthStart', type),
  githubConnect: (connectionId) => ipcRenderer.invoke('githubConnect', connectionId),
  githubConnectWait: (connectionId) => ipcRenderer.invoke('githubConnectWait', connectionId),
  githubConnectCancel: (connectionId) => ipcRenderer.invoke('githubConnectCancel', connectionId),
  githubRepositories: (input) => ipcRenderer.invoke('githubRepositories', input),
  datasetGet: (id) => ipcRenderer.invoke('datasetGet', id),
  datasetPreview: (id, table, options) => ipcRenderer.invoke('datasetPreview', id, table, options),
  datasetSuggest: (id) => ipcRenderer.invoke('datasetSuggest', id),
  sqlCollectionExecute: (input) => ipcRenderer.invoke('sqlCollectionExecute', input),
  sqlCollectionGenerate: (input) => ipcRenderer.invoke('sqlCollectionGenerate', input),
  sqlCollectionList: (datasetId) => ipcRenderer.invoke('sqlCollectionList', datasetId),
  sqlCollectionSave: (input) => ipcRenderer.invoke('sqlCollectionSave', input),
  sqlCollectionDelete: (datasetId, id) => ipcRenderer.invoke('sqlCollectionDelete', datasetId, id),
  datasetSaveSemantic: (id, semantic) => ipcRenderer.invoke('datasetSaveSemantic', id, semantic),
  datasetRename: (id, name) => ipcRenderer.invoke('datasetRename', id, name),
  datasetDelete: (id) => ipcRenderer.invoke('datasetDelete', id),
  settingsOpen: () => ipcRenderer.invoke('settingsOpen'),
  settingsClose: () => ipcRenderer.send('settingsClose'),
  mcpList: () => ipcRenderer.invoke('mcpList'),
  mcpOpenImport: (id) => ipcRenderer.invoke('mcpOpenImport', id),
  mcpOnOpenImport: (callback) => {
    openImport = callback;
    if (pendingImport) callback(pendingImport);
    pendingImport = undefined;
    return () => {
      if (openImport === callback) openImport = undefined;
    };
  },
  mcpDataSources: () => ipcRenderer.invoke('mcpDataSources'),
  mcpDataTools: (id) => ipcRenderer.invoke('mcpDataTools', id),
  mcpDataClose: (id) => ipcRenderer.send('mcpDataClose', id),
  mcpFetchData: (id, tool, args) => ipcRenderer.invoke('mcpFetchData', id, tool, args),
  mcpImportJson: () => ipcRenderer.invoke('mcpImportJson'),
  mcpSave: (input) => ipcRenderer.invoke('mcpSave', input),
  mcpDelete: (id) => ipcRenderer.invoke('mcpDelete', id),
  mcpTest: (input) => ipcRenderer.invoke('mcpTest', input),
  mcpChooseProxy: () => ipcRenderer.invoke('mcpChooseProxy'),
  settingsSavePreferences: (preferences) => ipcRenderer.invoke('settingsSavePreferences', preferences),
  systemGetStorageInfo: () => ipcRenderer.invoke('systemGetStorageInfo'),
  systemOpen: (type, path) => ipcRenderer.invoke('systemOpen', type, path),
  aboutGetVersion: () => ipcRenderer.invoke('aboutGetVersion'),
  aboutCheckUpdates: () => ipcRenderer.invoke('aboutCheckUpdates'),
  aboutTakeUpdateNotification: () => ipcRenderer.invoke('aboutTakeUpdateNotification'),
  aboutOnUpdateAvailable: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('about:update-available', listener);
    return () => ipcRenderer.removeListener('about:update-available', listener);
  },
  modelListAvailable: (input) => ipcRenderer.invoke('modelListAvailable', input),
  modelSave: (input) => ipcRenderer.invoke('modelSave', input),
  modelOnTestProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: ModelTestProgress) => callback(progress);
    ipcRenderer.on('model:test-progress', listener);
    return () => ipcRenderer.removeListener('model:test-progress', listener);
  },
  modelActivate: (id, model) => ipcRenderer.invoke('modelActivate', id, model),
  modelDelete: (id) => ipcRenderer.invoke('modelDelete', id),
  analysisStart: (input, subscriptionId) => ipcRenderer.invoke('analysisStart', input, subscriptionId),
  analysisReconnect: (conversationId, subscriptionId) =>
    ipcRenderer.invoke('analysisReconnect', conversationId, subscriptionId),
  analysisCancel: (conversationId) => ipcRenderer.invoke('analysisCancel', conversationId),
  analysisGetMessages: (conversationId) => ipcRenderer.invoke('analysisGetMessages', conversationId),
  analysisMarkRead: (conversationId, messageId) =>
    ipcRenderer.invoke('analysisMarkRead', conversationId, messageId),
  analysisOnChunk: (callback) => {
    const listener = (_event: IpcRendererEvent, ...args: Parameters<typeof callback>) => callback(...args);
    ipcRenderer.on('analysis:chunk', listener);
    return () => ipcRenderer.removeListener('analysis:chunk', listener);
  },
  conversationRename: (id, title) => ipcRenderer.invoke('conversationRename', id, title),
  conversationArchive: (id) => ipcRenderer.invoke('conversationArchive', id),
  snippetSave: (input) => ipcRenderer.invoke('snippetSave', input),
  snippetUpdate: (messageId, input) => ipcRenderer.invoke('snippetUpdate', messageId, input),
  snippetRemove: (messageId) => ipcRenderer.invoke('snippetRemove', messageId),
  snippetExport: (input) => ipcRenderer.invoke('snippetExport', input),
  conversationRestore: (id) => ipcRenderer.invoke('conversationRestore', id),
  conversationPurge: (ids) => ipcRenderer.invoke('conversationPurge', ids),
} satisfies WorkbenchApi;

contextBridge.exposeInMainWorld('workbench', api);
