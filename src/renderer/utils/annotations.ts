import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { Annotation } from '../../shared/types';
import hebrewFontUrl from '../assets/fonts/NotoSansHebrew-Regular.ttf';
import { FontPool, LatinFamily, drawMixedBlock } from './textShaping';
import { dataUrlToBytes } from './images';

let fontBytesCache: ArrayBuffer | null = null;
async function getFontBytes(): Promise<ArrayBuffer> {
  if (fontBytesCache) return fontBytesCache;
  const res = await fetch(hebrewFontUrl);
  fontBytesCache = await res.arrayBuffer();
  return fontBytesCache;
}

function hexToRgb(hex: string) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

async function buildFontPool(doc: PDFDocument): Promise<FontPool> {
  const hebrewBytes = await getFontBytes();
  const hebrew = await doc.embedFont(hebrewBytes, { subset: true });
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const mono = await doc.embedFont(StandardFonts.Courier);
  return { hebrew, sans, serif, mono };
}

function familyOf(value: unknown): LatinFamily {
  return value === 'serif' || value === 'mono' ? value : 'sans';
}

/** Burn annotations into the PDF bytes */
export async function applyAnnotations(
  pdfBytes: Uint8Array,
  annotations: Annotation[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);
  const pool = await buildFontPool(doc);

  // The same picture placed several times is embedded only once.
  const imageCache = new Map<string, import('pdf-lib').PDFImage>();
  const embedImage = async (dataUrl: string, format: 'png' | 'jpg') => {
    const cached = imageCache.get(dataUrl);
    if (cached) return cached;
    const bytes = dataUrlToBytes(dataUrl);
    const embedded = format === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    imageCache.set(dataUrl, embedded);
    return embedded;
  };

  for (const ann of annotations) {
    if (ann.pageIndex < 0 || ann.pageIndex >= doc.getPageCount()) continue;
    const page = doc.getPage(ann.pageIndex);
    const { height: pageHeight } = page.getSize();
    const color = hexToRgb(ann.color);

    const pdfY = pageHeight - ann.y - ann.height;

    switch (ann.type) {
      case 'text': {
        const raw = ann.content || '';
        if (!raw) break;
        const size = ann.fontSize || 14;
        const family = familyOf(ann.fontFamily);
        const lineHeight = size * 1.3;
        const yTop = pageHeight - ann.y;
        drawMixedBlock(page, raw, {
          x: ann.x, yTop, boxWidth: ann.width,
          size, lineHeight, fonts: pool, family, color,
        });
        if (ann.fontWeight === 'bold') {
          // Simulated bold: overstrike with tiny offset
          drawMixedBlock(page, raw, {
            x: ann.x + 0.5, yTop, boxWidth: ann.width,
            size, lineHeight, fonts: pool, family, color,
          });
        }
        break;
      }
      case 'image': {
        if (!ann.imageData) break;
        const embedded = await embedImage(ann.imageData, ann.imageFormat === 'jpg' ? 'jpg' : 'png');
        page.drawImage(embedded, {
          x: ann.x, y: pdfY, width: ann.width, height: ann.height,
        });
        break;
      }
      case 'highlight':
        page.drawRectangle({
          x: ann.x, y: pdfY, width: ann.width, height: ann.height,
          color, opacity: 0.35,
        });
        break;
      case 'rectangle':
        page.drawRectangle({
          x: ann.x, y: pdfY, width: ann.width, height: ann.height,
          borderColor: color, borderWidth: 2,
          ...(ann.fillColor ? { color: hexToRgb(ann.fillColor) } : {}),
        });
        break;
      case 'circle':
        page.drawEllipse({
          x: ann.x + ann.width / 2,
          y: pdfY + ann.height / 2,
          xScale: ann.width / 2,
          yScale: ann.height / 2,
          borderColor: color, borderWidth: 2,
          ...(ann.fillColor ? { color: hexToRgb(ann.fillColor) } : {}),
        });
        break;
      case 'line':
        page.drawLine({
          start: { x: ann.x, y: pageHeight - ann.y },
          end: { x: ann.x + ann.width, y: pageHeight - (ann.y + ann.height) },
          color, thickness: 2,
        });
        break;
      case 'draw': {
        const pts = ann.points || [];
        if (pts.length < 2) break;
        const thickness = ann.thickness || 2;
        for (let i = 1; i < pts.length; i++) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          page.drawLine({
            start: { x: ann.x + p0.x, y: pageHeight - (ann.y + p0.y) },
            end:   { x: ann.x + p1.x, y: pageHeight - (ann.y + p1.y) },
            color, thickness,
          });
        }
        break;
      }
      case 'checkmark': {
        const sw = Math.max(1.5, Math.min(ann.width, ann.height) * 0.1);
        // Checkmark: three points forming a V shape
        const x0 = ann.x + ann.width * 0.15;
        const y0 = pageHeight - ann.y - ann.height * 0.55;
        const x1 = ann.x + ann.width * 0.4;
        const y1 = pageHeight - ann.y - ann.height * 0.8;
        const x2 = ann.x + ann.width * 0.85;
        const y2 = pageHeight - ann.y - ann.height * 0.2;
        page.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, color, thickness: sw });
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness: sw });
        break;
      }
      case 'xmark': {
        const sw = Math.max(1.5, Math.min(ann.width, ann.height) * 0.1);
        const pad = 0.18;
        const x0 = ann.x + ann.width * pad;
        const x1 = ann.x + ann.width * (1 - pad);
        const yt = pageHeight - ann.y - ann.height * pad;
        const yb = pageHeight - ann.y - ann.height * (1 - pad);
        page.drawLine({ start: { x: x0, y: yt }, end: { x: x1, y: yb }, color, thickness: sw });
        page.drawLine({ start: { x: x1, y: yt }, end: { x: x0, y: yb }, color, thickness: sw });
        break;
      }
    }
  }

  return doc.save();
}
