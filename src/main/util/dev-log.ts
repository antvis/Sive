import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { App } from 'electron';
import log from 'electron-log/node';

declare const __SIVE_DEV__: boolean;

export let devLog: typeof log.functions | undefined;

export async function initializeDevLog(app: App) {
  if (
    typeof __SIVE_DEV__ === 'undefined' ||
    !__SIVE_DEV__ ||
    app.isPackaged ||
    process.env.SIVE_DEV_LOG === '0'
  )
    return;

  try {
    // Match the working directory used by @ai-sdk/devtools.
    const directory = path.join(process.cwd(), '.devtools');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const cutoff = Date.now() - 7 * 86400_000;
    for (const name of await readdir(directory)) {
      if (!/^sive(?:\.old|-\d{17}-\d+-\d+)?\.jsonl$/.test(name)) continue;
      const file = path.join(directory, name);
      if ((await stat(file)).mtimeMs < cutoff) await unlink(file);
    }

    const logger = log.create({ logId: 'sive-dev' });
    logger.transports.console.level = false;
    const file = logger.transports.file;
    file.setAppName(app.name);
    file.resolvePathFn = () => path.join(directory, 'sive.jsonl');
    file.maxSize = 10 * 1024 * 1024;
    file.writeOptions = { ...file.writeOptions, mode: 0o600 };
    file.transforms = [
      ({ message: { date, level }, data: [event, fields] }) =>
        JSON.stringify({ ts: date, level, event, ...fields }),
    ];
    devLog = logger.functions;
    devLog.info('app.start', { version: app.getVersion() });
    app.once('will-quit', () => devLog?.info('app.quit'));
  } catch {
    console.warn('[dev-log] Local logging disabled: unable to initialize log files.');
  }
}
