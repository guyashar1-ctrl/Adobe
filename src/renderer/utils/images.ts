/**
 * Image loading helpers for the "insert image" annotation.
 *
 * pdf-lib can only embed PNG and JPEG, so anything else (webp/gif/bmp) is
 * re-encoded to PNG through a canvas before it ever reaches an annotation.
 */

export interface PickedImage {
  /** Data URL — always image/png or image/jpeg. */
  dataUrl: string;
  format: 'png' | 'jpg';
  /** Natural pixel size, used to keep the aspect ratio when placing. */
  width: number;
  height: number;
  fileName: string;
}

const SUPPORTED_DIRECTLY = ['image/png', 'image/jpeg'];

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000; // avoid "too many arguments" on big files
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('לא ניתן לקרוא את קובץ התמונה'));
    img.src = src;
  });
}

/** Re-encode to PNG via canvas (used for webp/gif/bmp, which pdf-lib cannot embed). */
async function toPng(dataUrl: string): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadHtmlImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

/** Normalize raw image bytes into something that can be embedded in a PDF. */
export async function prepareImage(
  bytes: Uint8Array,
  mime: string,
  fileName: string
): Promise<PickedImage> {
  const rawUrl = bytesToDataUrl(bytes, mime);

  if (SUPPORTED_DIRECTLY.includes(mime)) {
    const img = await loadHtmlImage(rawUrl);
    return {
      dataUrl: rawUrl,
      format: mime === 'image/jpeg' ? 'jpg' : 'png',
      width: img.naturalWidth,
      height: img.naturalHeight,
      fileName,
    };
  }

  const converted = await toPng(rawUrl);
  return { ...converted, format: 'png', fileName };
}

/** Open the native picker and return a ready-to-place image (null if cancelled). */
export async function pickImage(): Promise<PickedImage | null> {
  const result = await window.electronAPI.openImage();
  if (!result) return null;
  const name = result.filePath.split(/[/\\]/).pop() || 'image';
  return prepareImage(new Uint8Array(result.data), result.mime, name);
}

/** Read a File (drag & drop) into a ready-to-place image. */
export async function prepareImageFile(file: File): Promise<PickedImage> {
  const buffer = await file.arrayBuffer();
  return prepareImage(new Uint8Array(buffer), file.type || 'image/png', file.name);
}

/** Decode a data URL back into bytes for pdf-lib embedding. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
