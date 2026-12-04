import { app, BrowserWindow, dialog, ipcMain, nativeImage, screen, session, shell } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

// Handle Squirrel events for Windows installer
if (require('electron-squirrel-startup')) app.quit();

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

// Windows groups taskbar buttons and picks the jump-list icon by this id.
// Without it the taskbar shows the generic Electron icon.
const APP_ID = 'com.guyashar.adobe-for-desktop';
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

/**
 * Only one copy of the app may run at a time. Launching it again (double
 * clicking the shortcut twice, or while it is already open) now focuses the
 * window that is already there instead of starting a second one that fights
 * over the same user-data folder.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

/* ------------------------------------------------------------------ *
 * Small JSON store in the user-data folder
 * ------------------------------------------------------------------ */

function storePath(name: string) {
  return path.join(app.getPath('userData'), name);
}

function readStore<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(storePath(name), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeStore(name: string, value: unknown) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(storePath(name), JSON.stringify(value, null, 2));
  } catch {
    /* a failed write must never take the app down */
  }
}

/* ------------------------------------------------------------------ *
 * Recently opened documents
 * ------------------------------------------------------------------ */

const RECENT_FILE = 'recent-files.json';
const MAX_RECENT = 8;

export interface RecentFile {
  filePath: string;
  name: string;
  openedAt: number;
}

function getRecentFiles(): RecentFile[] {
  return readStore<RecentFile[]>(RECENT_FILE, []).filter((f) => f && typeof f.filePath === 'string');
}

function rememberRecentFile(filePath: string) {
  const entry: RecentFile = { filePath, name: path.basename(filePath), openedAt: Date.now() };
  const rest = getRecentFiles().filter((f) => f.filePath.toLowerCase() !== filePath.toLowerCase());
  writeStore(RECENT_FILE, [entry, ...rest].slice(0, MAX_RECENT));
  app.addRecentDocument(filePath); // Windows jump list
}

/* ------------------------------------------------------------------ *
 * Window size and position, remembered between runs
 * ------------------------------------------------------------------ */

const WINDOW_FILE = 'window-state.json';

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  maximized?: boolean;
}

const DEFAULT_WINDOW: WindowState = { width: 1400, height: 900 };

function loadWindowState(): WindowState {
  const saved = readStore<WindowState>(WINDOW_FILE, DEFAULT_WINDOW);
  const state: WindowState = {
    width: Math.max(900, Math.round(saved.width) || DEFAULT_WINDOW.width),
    height: Math.max(600, Math.round(saved.height) || DEFAULT_WINDOW.height),
    maximized: !!saved.maximized,
  };

  // Only restore the position if it still lands on a connected monitor —
  // otherwise the window would open off-screen after unplugging a display.
  if (typeof saved.x === 'number' && typeof saved.y === 'number') {
    const visible = screen.getAllDisplays().some((display) => {
      const b = display.workArea;
      return saved.x! >= b.x - 50 && saved.y! >= b.y - 50 &&
        saved.x! < b.x + b.width - 100 && saved.y! < b.y + b.height - 100;
    });
    if (visible) {
      state.x = Math.round(saved.x);
      state.y = Math.round(saved.y);
    }
  }
  return state;
}

function saveWindowState(win: BrowserWindow) {
  if (win.isDestroyed()) return;
  const bounds = win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds();
  writeStore(WINDOW_FILE, { ...bounds, maximized: win.isMaximized() });
}

/* ------------------------------------------------------------------ *
 * Files opened from outside the app (Explorer: "Open with", double
 * click, drag onto the icon, or a path on the command line)
 * ------------------------------------------------------------------ */

/** Picks the first existing .pdf path out of a process argument list. */
function pdfPathFromArgv(argv: string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('--') || arg === '.') continue;
    if (!/\.pdf$/i.test(arg)) continue;
    try {
      const resolved = path.resolve(arg);
      if (fs.existsSync(resolved)) return resolved;
    } catch {
      /* not a usable path */
    }
  }
  return null;
}

/** Held until the renderer is ready to receive it. */
let pendingOpenPath: string | null = pdfPathFromArgv(process.argv);

function deliverPendingOpen() {
  if (!mainWindow || mainWindow.isDestroyed() || !pendingOpenPath) return;
  const filePath = pendingOpenPath;
  pendingOpenPath = null;
  mainWindow.webContents.send('open-file-path', filePath);
}

function requestOpenPath(filePath: string | null) {
  if (!filePath) return;
  pendingOpenPath = filePath;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    deliverPendingOpen();
  }
}

/** Reads a PDF from disk and records it in the recent list. */
function readPdfAtPath(filePath: string) {
  if (typeof filePath !== 'string' || !fs.existsSync(filePath)) return null;
  const data = fs.readFileSync(filePath);
  rememberRecentFile(filePath);
  return { filePath, data: new Uint8Array(data) };
}

/** The icon lives next to the app in dev and inside the asar once packaged. */
function appIcon() {
  const file = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidates = [
    path.join(app.getAppPath(), 'assets', file),
    path.join(process.resourcesPath || '', 'assets', file),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const image = nativeImage.createFromPath(candidate);
        if (!image.isEmpty()) return image;
      }
    } catch {
      /* fall through to the next candidate */
    }
  }
  return undefined;
}

function createWindow() {
  // Allow blob: URLs for Workers (required by pdf.js)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; " +
          "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; " +
          "worker-src 'self' blob:; " +
          "connect-src 'self' ws://localhost:* http://localhost:*;"
        ],
      },
    });
  });

  const windowState = loadWindowState();

  mainWindow = new BrowserWindow({
    ...windowState,
    minWidth: 900,
    minHeight: 600,
    title: 'Adobe for desktop',
    icon: appIcon(),
    backgroundColor: '#525659',
    show: false,            // revealed on 'ready-to-show' so there is no white flash
    autoHideMenuBar: true,  // no stock Electron menu bar; Alt still reveals it
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  if (windowState.maximized) mainWindow.maximize();

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  // A blank window is the worst possible failure. If the renderer cannot be
  // loaded, say so instead of sitting there empty.
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) return; // aborted (e.g. a reload) — not a real failure
    mainWindow?.show();
    dialog.showErrorBox(
      'האפליקציה לא הצליחה להיטען',
      `כתובת: ${validatedURL}\nשגיאה: ${errorDescription} (${errorCode})`
    );
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason === 'clean-exit' || details.reason === 'killed') return;
    dialog.showErrorBox('האפליקציה קרסה', `סיבה: ${details.reason}`);
  });

  // External links open in the real browser, never inside the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  let saveTimer: NodeJS.Timeout | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => mainWindow && saveWindowState(mainWindow), 400);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('close', () => mainWindow && saveWindowState(mainWindow));

  mainWindow.webContents.on('did-finish-load', deliverPendingOpen);

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
  mainWindow.on('closed', () => { mainWindow = null; });
}

// A second launch focuses the window that is already open.
app.on('second-instance', (_event, argv) => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  requestOpenPath(pdfPathFromArgv(argv));
});

// macOS hands files over through this event instead of argv.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  requestOpenPath(filePath);
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

/* ------------------------------------------------------------------ *
 * IPC: recent documents
 * ------------------------------------------------------------------ */

ipcMain.handle('recent-list', async () => {
  // Drop entries whose file has been moved or deleted since.
  const existing = getRecentFiles().filter((f) => {
    try { return fs.existsSync(f.filePath); } catch { return false; }
  });
  writeStore(RECENT_FILE, existing);
  return existing;
});

ipcMain.handle('recent-open', async (_event, filePath: string) => readPdfAtPath(filePath));

// Used when Explorer (or the command line) hands us a file to open.
ipcMain.handle('open-path', async (_event, filePath: string) => readPdfAtPath(filePath));

ipcMain.handle('recent-clear', async () => {
  writeStore(RECENT_FILE, []);
  app.clearRecentDocuments();
  return true;
});


// IPC: Open a single PDF file
ipcMain.handle('open-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'פתח קובץ PDF',
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const data = fs.readFileSync(filePath);
  rememberRecentFile(filePath);
  return { filePath, data: new Uint8Array(data) };
});

// IPC: Open multiple PDF files (for merge)
ipcMain.handle('open-multiple-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר קבצי PDF למיזוג',
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
    properties: ['openFile', 'multiSelections'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths.map((filePath) => {
    const data = fs.readFileSync(filePath);
    return { filePath, data: new Uint8Array(data) };
  });
});

// IPC: Open a single image file (for "insert image")
const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

ipcMain.handle('open-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר תמונה להוספה',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const data = fs.readFileSync(filePath);
  const mime = IMAGE_MIME[path.extname(filePath).toLowerCase()] || 'image/png';
  return { filePath, data: new Uint8Array(data), mime };
});

// IPC: Save file with dialog
ipcMain.handle('save-file', async (_event, data: Uint8Array, defaultName: string) => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: 'שמור קובץ PDF',
    defaultPath: defaultName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, Buffer.from(data));
  return result.filePath;
});

// IPC: Save As
ipcMain.handle('save-pdf-as', async (_event, data: Uint8Array) => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: 'שמור בשם',
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, Buffer.from(data));
  return result.filePath;
});

// IPC: Pick a directory (for bulk split output)
ipcMain.handle('pick-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר תיקיית יעד',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// IPC: Save multiple files to a directory (used by split)
ipcMain.handle('save-files-to-dir', async (
  _event,
  dir: string,
  files: { name: string; data: Uint8Array }[]
) => {
  const savedPaths: string[] = [];
  for (const f of files) {
    // Sanitize file name — strip path separators
    const safeName = f.name.replace(/[\\/]/g, '_');
    const filePath = path.join(dir, safeName);
    fs.writeFileSync(filePath, Buffer.from(f.data));
    savedPaths.push(filePath);
  }
  return savedPaths;
});
