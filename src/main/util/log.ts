import { app } from 'electron';
import log from 'electron-log/node';
import path from 'node:path';

// The environment determines the log level: 'info' for development, 'warn' for production.
// NODE_ENV_ELECTRON_VITE is set to 'development' when running in development mode and 'production' otherwise, by electron-vite.
const level = process.env.NODE_ENV_ELECTRON_VITE === 'development' ? 'info' : 'warn';

log.transports.console.level = level;
log.transports.file.level = level;
log.transports.file.resolvePathFn = () => path.join(app.getPath('userData'), 'logs', 'main.log');

export default log;

/**
 * Formats an error for logging with name, message and stack, without serializing the
 * error object itself: provider errors can carry credentials or request data on
 * custom properties, so only the standard fields are ever written to the log.
 */
export function errorDetails(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  return [`${error.name}: ${error.message}`, error.stack].filter(Boolean).join('\n');
}
