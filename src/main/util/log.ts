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
