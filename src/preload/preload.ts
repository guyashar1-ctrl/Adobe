import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: () => ipcRenderer.invoke('open-file'),
  openMultipleFiles: () => ipcRenderer.invoke('open-multiple-files'),
  saveFile: (data: Uint8Array, defaultName: string) =>
    ipcRenderer.invoke('save-file', data, defaultName),
  savePdfAs: (data: Uint8Array) =>
    ipcRenderer.invoke('save-pdf-as', data),
  pickDirectory: () => ipcRenderer.invoke('pick-directory'),
  saveFilesToDir: (dir: string, files: { name: string; data: Uint8Array }[]) =>
    ipcRenderer.invoke('save-files-to-dir', dir, files),
});
