import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { captureException, flush } from '@sentry/electron/main';
import { registerTelemetry } from 'ai';
import { DBConnection } from './db';
import { registerIpc } from './ipc';
import { setLocale } from './util/i18n';
import log from './util/log';
import { errorDetails } from './util/log';
import { updateApplicationMenu } from './menu';
import { createServices } from './services';
import { initializeSentry } from './util/sentry';
import { initializeAnalytics } from './util/analytics';
import { appIconPath, closeAppWindow, isAppWindowOpen, openAppWindow } from './windows';

// Set both paths before Electron initializes sessions or opens the database.
if (!app.isPackaged) {
  const directory = path.join(app.getPath('appData'), 'Sive-dev');
  mkdirSync(directory, { recursive: true });
  app.setPath('userData', directory);
  app.setPath('sessionData', directory);
}

let database: DBConnection | undefined;

async function initialize() {
  log.info(`Starting Sive ${app.getVersion()}.`);
  if (import.meta.env.DEV && import.meta.env.MODE === 'agent-devtools' && !app.isPackaged) {
    try {
      const { DevToolsTelemetry } = await import('@ai-sdk/devtools');
      registerTelemetry(DevToolsTelemetry());
      log.info('AI SDK DevTools tracing enabled.');
    } catch (error) {
      log.warn('Failed to enable AI SDK DevTools.', errorDetails(error));
    }
  }
  if (process.platform === 'darwin') app.dock?.setIcon(appIconPath);
  database = await DBConnection.connect(app.getPath('userData'));

  const services = createServices(database);
  app.on('window-all-closed', () => services.dataset.clearPreviews());
  app.once('before-quit', () => services.dataset.clearPreviews());
  const preferences = services.settings.getPreferences();
  // Initialize the locale before creating the window to ensure that the UI is displayed in the correct language.
  setLocale(preferences.language);
  updateApplicationMenu();
  // Initialize Sentry after the locale is set to ensure that any error messages are localized.
  initializeSentry(preferences.diagnostics.nativeCrashReporting);
  // Initialize PostHog analytics after the locale is set to ensure that any error messages are localized.
  initializeAnalytics();
  registerIpc(services, {
    open: () => openAppWindow('settings'),
    close: (sender) => closeAppWindow('settings', sender),
  });
  await openAppWindow('workspace');
  services.update.setAutomatic(preferences.autoCheckUpdates);
  log.info('Main process ready.');
}

void app
  .whenReady()
  .then(initialize)
  .catch((error: unknown) => {
    log.error('Main process initialization failed.', errorDetails(error));
    captureException(error);
    void flush(2000).finally(() => app.quit());
  });

app.on('activate', () => {
  if (database && !isAppWindowOpen('workspace')) void openAppWindow('workspace').catch(captureException);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  log.info('Main process quitting.');
  database?.close();
  database = undefined;
});
