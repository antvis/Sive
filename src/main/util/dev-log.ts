import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { App } from 'electron';
import { parseToolValue } from '@shared/tool-output';

declare const __SIVE_DEV__: boolean;

export type LogFields = Record<string, unknown>;

export function errorFields(error: unknown) {
  if (!(error instanceof Error)) return { code: 'unknown' };
  const known = [
    'AbortError',
    'TimeoutError',
    'ZodError',
    'AI_APICallError',
    'AI_RetryError',
    'AI_NoObjectGeneratedError',
    'AI_TypeValidationError',
    'SqliteError',
  ];
  return {
    code: known.includes(error.name) ? error.name : 'unknown',
    httpStatus: 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : undefined,
    retryable:
      'isRetryable' in error && typeof error.isRetryable === 'boolean' ? error.isRetryable : undefined,
    location: error.stack?.match(/^\s+at [^\n]*?\b(src[\\/]main[\\/][\w./\\-]+\.ts:\d+:\d+)/m)?.[1],
  };
}

export function excerpt(text: string, limit: number, head = Math.floor(limit / 3)) {
  if (text.length <= limit) return text;
  const marker = '[...]';
  return text.slice(0, head) + marker + text.slice(head + marker.length - limit);
}

function preview(value: unknown) {
  const seen = new WeakSet<object>();
  let truncated = false;
  const json = JSON.stringify(value, (key, item) => {
    if (key === 'providerMetadata' || key === 'providerOptions' || key === 'trace') return undefined;
    if (typeof item === 'bigint') return String(item);
    if (typeof item === 'string') {
      const parsed = item.length <= 32768 ? parseToolValue(item) : item;
      if (parsed !== item) return parsed;
      if (item.length <= 2048) return item;
      truncated = true;
      return excerpt(item, 2048);
    }
    if (!item || typeof item !== 'object') return item;
    if (seen.has(item)) return '[circular]';
    seen.add(item);
    if (ArrayBuffer.isView(item) || item instanceof ArrayBuffer) return '[binary]';
    if (['reasoning', 'reasoning-file', 'file', 'image'].includes(item.type)) return { type: item.type };
    // Sample tables before serializing, without shortening the list of agent tools.
    const limit = key === 'data' || key === 'rows' ? 3 : 64;
    if (Array.isArray(item) && item.length > limit) {
      truncated = true;
      return item.slice(0, limit);
    }
    return item;
  });
  if (Buffer.byteLength(json) > 6000) return { data: excerpt(json, 1600), truncated: true };
  return { data: JSON.parse(json), truncated };
}

export let devLog: { write(event: string, fields?: LogFields): void } | undefined;

export async function initializeDevLog(app: App) {
  if (
    typeof __SIVE_DEV__ === 'undefined' ||
    !__SIVE_DEV__ ||
    app.isPackaged ||
    process.env.SIVE_DEV_LOG === '0'
  )
    return;
  try {
    // The Node entry avoids registering Electron IPC listeners for a main-only log.
    const { default: log } = await import('electron-log/node');
    const directory = path.join(app.getAppPath(), 'logs');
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
    file.resolvePathFn = () => path.join(directory, 'sive.jsonl');
    file.maxSize = 10 * 1024 * 1024;
    file.writeOptions = { ...file.writeOptions, mode: 0o600 };
    file.transforms = [({ data }) => data[0]];
    let seq = 0;
    devLog = {
      write(event, fields = {}) {
        const level =
          fields.status === 'failed' || event === 'app.error'
            ? 'error'
            : fields.status === 'fallback'
              ? 'warn'
              : 'info';
        const base = { ts: new Date().toISOString(), seq: ++seq, level, event };
        try {
          const entry: LogFields = { ...base, ...fields };
          for (const key of ['input', 'output', 'proposedInput', 'translated']) {
            if (entry[key] === undefined) continue;
            const { data, truncated } = preview(entry[key]);
            entry[key] = data;
            if (truncated) entry[`${key}Truncated`] = true;
          }
          logger[level](JSON.stringify(entry));
        } catch {
          logger[level](JSON.stringify({ ...base, truncated: true }));
        }
      },
    };
    devLog.write('app.start', { version: app.getVersion() });
    app.once('will-quit', () => devLog?.write('app.quit'));
  } catch {
    console.warn('[dev-log] Local logging disabled: unable to initialize log files.');
  }
}
