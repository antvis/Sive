import { i18n } from './util/i18n';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, screen } from 'electron';
import type { BrowserWindowConstructorOptions, Rectangle, WebContents } from 'electron';
import { z } from 'zod';

type AppWindow = 'workspace' | 'settings';

export const appIconPath = path.join(__dirname, '../assets/sive.png');

const windowDefaults = {
  icon: appIconPath,
  show: false,
  autoHideMenuBar: true,
  backgroundColor: '#f5f6f8',
  webPreferences: {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  },
} satisfies BrowserWindowConstructorOptions;

const windowDefinitions: Record<AppWindow, { options: BrowserWindowConstructorOptions; hash?: string }> = {
  workspace: {
    options: {
      title: 'Sive',
      width: 1280,
      height: 800,
      minWidth: 900,
      minHeight: 600,
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
      titleBarOverlay: process.platform === 'darwin',
      trafficLightPosition: { x: 16, y: 16 },
    },
  },
  settings: {
    hash: 'settings',
    options: {
      get title() {
        return i18n('settings.title');
      },
      width: 864,
      height: 640,
      minWidth: 600,
      minHeight: 420,
      frame: process.platform === 'darwin',
      ...(process.platform === 'darwin' && {
        titleBarStyle: 'hidden',
        trafficLightPosition: { x: 16, y: 14 },
      }),
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
    },
  },
};

const windows = new Map<AppWindow, BrowserWindow>();

const boundsSchema = z.object({
  x: z.int(),
  y: z.int(),
  width: z.int().positive(),
  height: z.int().positive(),
});

export function isAppWindowOpen(kind: AppWindow) {
  return windows.has(kind);
}

export function closeAppWindow(kind: AppWindow, sender: WebContents) {
  const window = windows.get(kind);
  if (window?.webContents.id === sender.id) window.close();
}

function loadRenderer(window: BrowserWindow, hash?: string) {
  if (process.env.ELECTRON_RENDERER_URL) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL);
    if (hash) url.hash = hash;
    return window.loadURL(url.href);
  }

  return window.loadFile(path.join(__dirname, '../dist/index.html'), { hash });
}

function readWindowBounds(file: string) {
  try {
    return boundsSchema.safeParse(JSON.parse(readFileSync(file, 'utf8'))).data;
  } catch {
    return undefined;
  }
}

function fitWindowBounds(
  bounds: Rectangle,
  { minWidth = 0, minHeight = 0 }: BrowserWindowConstructorOptions,
) {
  const { workArea } = screen.getDisplayMatching(bounds);
  const width = Math.max(minWidth, Math.min(bounds.width, workArea.width));
  const height = Math.max(minHeight, Math.min(bounds.height, workArea.height));
  return {
    x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width)),
    y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height)),
    width,
    height,
  };
}

export async function openAppWindow(kind: AppWindow) {
  const existing = windows.get(kind);
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return;
  }

  const { options, hash } = windowDefinitions[kind];
  const boundsFile =
    kind === 'workspace' ? path.join(app.getPath('userData'), 'workspace-window.json') : undefined;
  const savedBounds = boundsFile ? readWindowBounds(boundsFile) : undefined;
  const bounds = savedBounds && fitWindowBounds(savedBounds, options);
  const window = new BrowserWindow({ ...windowDefaults, ...options, ...bounds });
  windows.set(kind, window);
  window.once('ready-to-show', () => window.show());
  window.once('closed', () => windows.delete(kind));

  if (boundsFile) {
    window.on('close', () => {
      try {
        const tempFile = `${boundsFile}.${process.pid}.tmp`;
        writeFileSync(tempFile, JSON.stringify(window.getNormalBounds()));
        renameSync(tempFile, boundsFile);
      } catch (error) {
        console.error('Failed to save the workspace window bounds.', error);
      }
    });
  }

  const { webContents } = window;

  const sendFullscreen = (fullscreen: boolean) => {
    if (!webContents.isDestroyed()) webContents.send('window:fullscreen-changed', fullscreen);
  };

  window.on('enter-full-screen', () => sendFullscreen(true));
  window.on('leave-full-screen', () => sendFullscreen(false));

  try {
    await loadRenderer(window, hash);
  } catch (cause) {
    if (!window.isDestroyed()) window.destroy();
    throw cause;
  }
}
