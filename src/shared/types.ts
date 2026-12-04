export interface PdfPageInfo {
  pageIndex: number;
  width: number;
  height: number;
  rotation: number;
}

export interface Annotation {
  id: string;
  type: 'text' | 'highlight' | 'rectangle' | 'circle' | 'line' | 'draw' | 'checkmark' | 'xmark' | 'image';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  content?: string;
  color: string;
  fontSize?: number;
  fontFamily?: 'sans' | 'serif' | 'mono';
  fontWeight?: 'regular' | 'bold';
  /** Freehand draw points in page-space units, relative to (x,y). Used for draw type. */
  points?: { x: number; y: number }[];
  /** Stroke thickness in page-space units. Used for draw type. */
  thickness?: number;
  /** Fill color for rectangle/circle (hex). null/undefined = no fill (transparent). */
  fillColor?: string | null;
  /** Data URL of the embedded image (image type only). */
  imageData?: string;
  /** Encoding of imageData — pdf-lib can only embed PNG or JPEG. */
  imageFormat?: 'png' | 'jpg';
}

export interface RecentFile {
  filePath: string;
  name: string;
  openedAt: number;
}

export interface ElectronAPI {
  openFile: () => Promise<{ filePath: string; data: Uint8Array } | null>;
  openMultipleFiles: () => Promise<{ filePath: string; data: Uint8Array }[] | null>;
  openImage: () => Promise<{ filePath: string; data: Uint8Array; mime: string } | null>;
  saveFile: (data: Uint8Array, defaultName: string) => Promise<string | null>;
  savePdfAs: (data: Uint8Array) => Promise<string | null>;
  pickDirectory: () => Promise<string | null>;
  saveFilesToDir: (dir: string, files: { name: string; data: Uint8Array }[]) => Promise<string[]>;
  getRecentFiles: () => Promise<RecentFile[]>;
  openRecentFile: (filePath: string) => Promise<{ filePath: string; data: Uint8Array } | null>;
  clearRecentFiles: () => Promise<boolean>;
  openPath: (filePath: string) => Promise<{ filePath: string; data: Uint8Array } | null>;
  onOpenFilePath: (callback: (filePath: string) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
