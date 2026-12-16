import path from 'node:path';
import type { App } from 'electron';
import log from 'electron-log/node';

declare const __SIVE_DEV__: boolean;

export let devLog: typeof log.functions | undefined;

export function initializeDevLog(app: App) {
  if (
    typeof __SIVE_DEV__ === 'undefined' ||
    !__SIVE_DEV__ ||
    app.isPackaged ||
    process.env.SIVE_DEV_LOG === '0'
  )
    return;

  log.transports.file.resolvePathFn = () => path.resolve('.devtools', 'sive.log');
  devLog = log.functions;
  devLog.info('app.start', { version: app.getVersion() });
  app.once('will-quit', () => devLog?.info('app.quit'));
}
