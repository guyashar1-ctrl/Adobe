import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: () => ipcRenderer.invoke('open-file'),
  openMultipleFiles: () => ipcRenderer.invoke('open-multiple-files'),
  openImage: () => ipcRenderer.invoke('open-image'),
  saveFile: (data: Uint8Array, defaultName: string) =>
    ipcRenderer.invoke('save-file', data, defaultName),
  savePdfAs: (data: Uint8Array) =>
    ipcRenderer.invoke('save-pdf-as', data),
  pickDirectory: () => ipcRenderer.invoke('pick-directory'),
  saveFilesToDir: (dir: string, files: { name: string; data: Uint8Array }[]) =>
    ipcRenderer.invoke('save-files-to-dir', dir, files),
  getRecentFiles: () => ipcRenderer.invoke('recent-list'),
  openRecentFile: (filePath: string) => ipcRenderer.invoke('recent-open', filePath),
  clearRecentFiles: () => ipcRenderer.invoke('recent-clear'),
  openPath: (filePath: string) => ipcRenderer.invoke('open-path', filePath),
  /** Fires when Windows hands the app a PDF ("Open with", double click). */
  onOpenFilePath: (callback: (filePath: string) => void) => {
    const listener = (_event: unknown, filePath: string) => callback(filePath);
    ipcRenderer.on('open-file-path', listener);
    return () => { ipcRenderer.removeListener('open-file-path', listener); };
  },
});
