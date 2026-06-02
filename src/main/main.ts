import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

// Handle Squirrel events for Windows installer
if (require('electron-squirrel-startup')) app.quit();

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

let mainWindow: BrowserWindow | null = null;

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

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Adobe for desktop',
    backgroundColor: '#f5f5f5',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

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
