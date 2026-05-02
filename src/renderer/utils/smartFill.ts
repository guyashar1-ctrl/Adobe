import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import bidiFactory from 'bidi-js';
import hebrewFontUrl from '../assets/fonts/NotoSansHebrew-Regular.ttf';

const bidi = bidiFactory();
const HEBREW_RE = /[\u0590-\u05FF]/;

export type FieldType = 'text' | 'email' | 'phone' | 'date' | 'id' | 'company-id' | 'number' | 'name' | 'address' | 'signature';

export interface FillField {
  id: string;
  type: 'text' | 'checkbox';
  pageIndex: number;
  /** PDF user-space x (bottom-left origin) */
  x: number;
  /** PDF user-space y of baseline / bottom */
  y: number;
  width: number;
  height: number;
  source?: 'underscore' | 'rectangle' | 'underline';
  /** Detected label from nearby text */
  label?: string;
  /** Semantic field type inferred from label */
  fieldType?: FieldType;
  /** Detection confidence 0–1 */
  confidence?: number;
}

export interface FillDetection {
  fields: FillField[];
  /** pageIndex → page height (PDF user units) */
  pageHeights: Record<number, number>;
}

const UNDERSCORE_RE = /_{3,}/g;
const CHECKBOX_RE = /[\u2610\u2750\u25A1\u25A2\u25FB\u25FC\u2B1C\u2B1B\u274F\u274E\u2718]/g;
const SPACED_UNDERSCORE_RE = /(?:_\s){3,}_/g;
const DOT_LINE_RE = /(?:\.{5,}|\u2026{2,}|(?:\.\s){5,}\.?)/g;

interface VectorRect {
  x: number;
  y: number;
  w: number;
  h: number;
  stroked: boolean;
  filled: boolean;
}

/* ------------------------------------------------------------------
   Extract stroked rectangles from a page's operator list.
   We look at OPS.rectangle and at constructPath sub-commands that
   describe an axis-aligned rect, then check for a following stroke op.
   ------------------------------------------------------------------ */
async function extractVectorRects(page: PDFPageProxy): Promise<VectorRect[]> {
  const ops = await page.getOperatorList();
  const OPS: any = (pdfjsLib as any).OPS;
  const rects: VectorRect[] = [];

  // Collect raw rectangles from the path construction phase.
  const pending: VectorRect[] = [];

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];

    if (fn === OPS.rectangle) {
      // args: [x, y, w, h]
      const [x, y, w, h] = args;
      if (Math.abs(w) > 2 && Math.abs(h) > 2) {
        pending.push({
          x: Math.min(x, x + w),
          y: Math.min(y, y + h),
          w: Math.abs(w),
          h: Math.abs(h),
          stroked: false,
          filled: false,
        });
      }
    } else if (fn === OPS.constructPath) {
      // args: [ops[], coords[]]
      const subOps: number[] = args[0];
      const coords: number[] = args[1];
      let ci = 0;
      for (const sub of subOps) {
        if (sub === OPS.rectangle) {
          const x = coords[ci++], y = coords[ci++], w = coords[ci++], h = coords[ci++];
          if (Math.abs(w) > 2 && Math.abs(h) > 2) {
            pending.push({
              x: Math.min(x, x + w),
              y: Math.min(y, y + h),
              w: Math.abs(w),
              h: Math.abs(h),
              stroked: false,
              filled: false,
            });
          }
        } else if (sub === OPS.moveTo || sub === OPS.lineTo) {
          ci += 2;
        } else if (sub === OPS.curveTo) {
          ci += 6;
        } else if (sub === OPS.curveTo2 || sub === OPS.curveTo3) {
          ci += 4;
        }
      }
    } else if (
      fn === OPS.stroke ||
      fn === OPS.closeStroke ||
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      // All pending rects since the last paint op get marked as stroked.
      for (const r of pending) r.stroked = true;
      rects.push(...pending);
      pending.length = 0;
    } else if (
      fn === OPS.fill ||
      fn === OPS.eoFill
    ) {
      for (const r of pending) r.filled = true;
      rects.push(...pending);
      pending.length = 0;
    } else if (fn === OPS.endPath) {
      pending.length = 0;
    }
  }

  return rects;
}

/* ------------------------------------------------------------------
   Detect long horizontal line segments (underlines) drawn as vectors.
   ------------------------------------------------------------------ */
async function extractUnderlines(page: PDFPageProxy): Promise<VectorRect[]> {
  const ops = await page.getOperatorList();
  const OPS: any = (pdfjsLib as any).OPS;
  const lines: VectorRect[] = [];

  const pending: { x1: number; y1: number; x2: number; y2: number }[] = [];
  let curX = 0;
  let curY = 0;

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];

    if (fn === OPS.constructPath) {
      const subOps: number[] = args[0];
      const coords: number[] = args[1];
      let ci = 0;
      for (const sub of subOps) {
        if (sub === OPS.moveTo) {
          curX = coords[ci++]; curY = coords[ci++];
        } else if (sub === OPS.lineTo) {
          const x2 = coords[ci++], y2 = coords[ci++];
          pending.push({ x1: curX, y1: curY, x2, y2 });
          curX = x2; curY = y2;
        } else if (sub === OPS.curveTo) {
          ci += 6;
        } else if (sub === OPS.curveTo2 || sub === OPS.curveTo3) {
          ci += 4;
        } else if (sub === OPS.rectangle) {
          ci += 4;
        }
      }
    } else if (
      fn === OPS.stroke ||
      fn === OPS.closeStroke ||
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      for (const seg of pending) {
        // keep horizontal segments longer than ~40pt with small vertical delta
        const dx = Math.abs(seg.x2 - seg.x1);
        const dy = Math.abs(seg.y2 - seg.y1);
        if (dx > 40 && dy < 2) {
          lines.push({
            x: Math.min(seg.x1, seg.x2),
            y: Math.min(seg.y1, seg.y2) - 1,
            w: dx,
            h: 14,
            stroked: true,
            filled: false,
          });
        }
      }
      pending.length = 0;
    } else if (fn === OPS.endPath) {
      pending.length = 0;
    }
  }
  return lines;
}

function rectsOverlap(a: FillField, b: FillField): boolean {
  if (a.pageIndex !== b.pageIndex) return false;
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

/* ------------------------------------------------------------------
   Main detection entry
   ------------------------------------------------------------------ */
export async function detectFillFields(pdfDoc: PDFDocumentProxy): Promise<FillDetection> {
  const fields: FillField[] = [];
  const pageHeights: Record<number, number> = {};

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    pageHeights[p - 1] = viewport.height;

    const content = await page.getTextContent();
    let idx = 0;

    for (const item of content.items as any[]) {
      const str: string = item.str ?? '';
      if (!str) continue;

      const trans: number[] = item.transform;
      const x = trans[4];
      const yBaseline = trans[5];
      const fontSize = Math.abs(trans[3]) || item.height || 12;
      const w = item.width ?? fontSize * str.length * 0.5;
      const avgCharW = str.length > 0 ? w / str.length : fontSize * 0.5;

      const patterns: RegExp[] = [UNDERSCORE_RE, SPACED_UNDERSCORE_RE, DOT_LINE_RE];
      for (const re of patterns) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(str)) !== null) {
          const startIdx = m.index;
          const runLen = m[0].length;
          const fx = x + startIdx * avgCharW;
          const fw = runLen * avgCharW;
          const fh = Math.max(fontSize * 1.3, 16);
          const fy = yBaseline - fontSize * 0.2;
          fields.push({
            id: `f-${p}-${idx++}`,
            type: 'text',
            pageIndex: p - 1,
            x: fx, y: fy, width: fw, height: fh,
            source: 'underscore',
          });
        }
      }

      CHECKBOX_RE.lastIndex = 0;
      let cm: RegExpExecArray | null;
      while ((cm = CHECKBOX_RE.exec(str)) !== null) {
        const cidx = cm.index;
        fields.push({
          id: `c-${p}-${idx++}`,
          type: 'checkbox',
          pageIndex: p - 1,
          x: x + cidx * avgCharW,
          y: yBaseline,
          width: fontSize,
          height: fontSize,
        });
      }
    }

    // Vector rectangles (stroked, not filled — likely form boxes)
    try {
      const rects = await extractVectorRects(page);

      // --- Filter out table grids ---
      // If many rectangles share the same Y position or same height, it's a table.
      const strokedRects = rects.filter(r => r.stroked && !r.filled && r.w > 10 && r.h > 5);
      const yBuckets = new Map<number, number>();
      const hBuckets = new Map<number, number>();
      for (const r of strokedRects) {
        const yKey = Math.round(r.y / 3) * 3; // bucket by ~3pt
        const hKey = Math.round(r.h / 2) * 2;
        yBuckets.set(yKey, (yBuckets.get(yKey) || 0) + 1);
        hBuckets.set(hKey, (hBuckets.get(hKey) || 0) + 1);
      }
      // If 3+ rects share the same Y → likely a table row
      const tableYs = new Set<number>();
      for (const [yKey, count] of yBuckets) {
        if (count >= 3) tableYs.add(yKey);
      }
      // If a common height has 5+ rects → all that height are table cells
      const tableHs = new Set<number>();
      for (const [hKey, count] of hBuckets) {
        if (count >= 5) tableHs.add(hKey);
      }

      for (const r of rects) {
        if (r.filled || !r.stroked) continue;

        // --- Strict filtering ---
        if (r.w < 30 || r.h < 8) continue;
        if (r.w > viewport.width * 0.6) continue;
        if (r.h > 45) continue;

        // Skip if part of a table grid
        const yKey = Math.round(r.y / 3) * 3;
        const hKey = Math.round(r.h / 2) * 2;
        if (tableYs.has(yKey)) continue;
        if (tableHs.has(hKey)) continue;

        // Checkbox-sized square
        const isCheckbox = Math.abs(r.w - r.h) < Math.min(r.w, r.h) * 0.4 && r.w < 28 && r.w > 8;

        // For text fields, must be wider than tall
        if (!isCheckbox && r.w < r.h * 1.5) continue;

        fields.push({
          id: `r-${p}-${idx++}`,
          type: isCheckbox ? 'checkbox' : 'text',
          pageIndex: p - 1,
          x: r.x,
          y: r.y,
          width: r.w,
          height: r.h,
          source: 'rectangle',
        });
      }

      const underlines = await extractUnderlines(page);
      for (const u of underlines) {
        // Skip lines that span almost the full page width (likely borders/separators)
        if (u.w > viewport.width * 0.7) continue;
        // Skip very short lines
        if (u.w < 40) continue;
        fields.push({
          id: `u-${p}-${idx++}`,
          type: 'text',
          pageIndex: p - 1,
          x: u.x,
          y: u.y,
          width: u.w,
          height: u.h,
          source: 'underline',
        });
      }
    } catch (err) {
      console.warn(`Vector detection failed on page ${p}:`, err);
    }
  }

  // Deduplicate overlapping fields (prefer rectangle sources over underscores).
  const sourcePriority: Record<string, number> = { rectangle: 3, underline: 2, underscore: 1 };
  const kept: FillField[] = [];
  for (const f of fields) {
    const dup = kept.find((k) => rectsOverlap(k, f));
    if (!dup) { kept.push(f); continue; }
    const pNew = sourcePriority[f.source || 'underscore'] ?? 0;
    const pOld = sourcePriority[dup.source || 'underscore'] ?? 0;
    if (pNew > pOld) {
      const i = kept.indexOf(dup);
      kept[i] = f;
    }
  }

  // --- Label detection & field type inference ---
  // Collect all text items per page for label matching
  const textItemsByPage: Map<number, { str: string; x: number; y: number; w: number; fontSize: number }[]> = new Map();
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const items: { str: string; x: number; y: number; w: number; fontSize: number }[] = [];
    for (const item of content.items as any[]) {
      const str: string = item.str ?? '';
      if (!str.trim()) continue;
      const trans: number[] = item.transform;
      const fontSize = Math.abs(trans[3]) || item.height || 12;
      items.push({
        str: str.trim(),
        x: trans[4],
        y: trans[5],
        w: item.width ?? fontSize * str.length * 0.5,
        fontSize,
      });
    }
    textItemsByPage.set(p - 1, items);
  }

  for (const field of kept) {
    if (field.type === 'checkbox') {
      field.confidence = 0.8;
      continue;
    }

    const items = textItemsByPage.get(field.pageIndex) || [];
    let bestLabel = '';
    let bestDist = Infinity;

    for (const item of items) {
      // Skip if the text item IS the field (underscores, dots)
      if (UNDERSCORE_RE.test(item.str) || DOT_LINE_RE.test(item.str)) continue;
      UNDERSCORE_RE.lastIndex = 0;
      DOT_LINE_RE.lastIndex = 0;

      // Look for text to the right of the field (RTL: label is to the right)
      // or to the left (LTR), or above
      const itemRight = item.x + item.w;
      const fieldRight = field.x + field.width;
      const sameLine = Math.abs(item.y - field.y) < field.height * 1.5;
      const above = item.y > field.y && (item.y - field.y) < field.height * 3;

      let dist = Infinity;

      if (sameLine) {
        // Text to the right of the field (Hebrew: label is on the right)
        if (item.x > fieldRight - 5) {
          dist = item.x - fieldRight;
        }
        // Text to the left of the field (English: label on the left)
        if (itemRight < field.x + 5) {
          dist = field.x - itemRight;
        }
      } else if (above) {
        // Text above the field
        const hOverlap = !(itemRight < field.x || item.x > fieldRight);
        if (hOverlap) {
          dist = (item.y - field.y) + 50; // penalty so same-line is preferred
        }
      }

      if (dist < bestDist && dist < 300) {
        bestDist = dist;
        bestLabel = item.str.replace(/:$/, '').trim();
      }
    }

    field.label = bestLabel || undefined;
    field.fieldType = inferFieldType(bestLabel);
    field.confidence = bestLabel ? (bestDist < 50 ? 0.9 : 0.7) : 0.5;
  }

  console.log(`[SmartFill] Detected ${kept.length} fields:`,
    kept.map(f => `${f.id} type=${f.type} source=${f.source} label=${f.label || '?'} fieldType=${f.fieldType || '?'} ${Math.round(f.width)}x${Math.round(f.height)} conf=${f.confidence}`));

  return { fields: kept, pageHeights };
}

/** Infer semantic field type from a Hebrew/English label */
function inferFieldType(label: string): FieldType {
  if (!label) return 'text';
  const l = label.toLowerCase();

  // Email
  if (/אימייל|דוא"?ל|מייל|email|e-mail/.test(l)) return 'email';

  // Phone
  if (/טלפון|נייד|פלאפון|סלולר|טל[.:]|phone|tel|mobile|פקס|fax/.test(l)) return 'phone';

  // Date
  if (/תאריך|date|יום|חודש|שנה/.test(l)) return 'date';

  // Israeli ID
  if (/ת\.?ז\.?|תעודת זהות|מספר זהות|ת"ז|id.?number/.test(l)) return 'id';

  // Company ID
  if (/ח\.?פ\.?|חברה פרטית|ע\.?מ\.?|עוסק מורשה|ח"פ|ע"מ|company/.test(l)) return 'company-id';

  // Number
  if (/מספר|מס[.']|number|#|כמות|סכום|amount/.test(l)) return 'number';

  // Name
  if (/שם|name|פרטי|משפחה|first|last/.test(l)) return 'name';

  // Address
  if (/כתובת|רחוב|עיר|מיקוד|address|street|city|zip/.test(l)) return 'address';

  // Signature
  if (/חתימה|signature|sign/.test(l)) return 'signature';

  return 'text';
}

/* ============================================================
   Burn fill values into PDF
   ============================================================ */

let fontBytesCache: ArrayBuffer | null = null;
async function getFontBytes(): Promise<ArrayBuffer> {
  if (fontBytesCache) return fontBytesCache;
  const res = await fetch(hebrewFontUrl);
  fontBytesCache = await res.arrayBuffer();
  return fontBytesCache;
}

function reshape(text: string): string {
  if (!HEBREW_RE.test(text)) return text;
  const levels = bidi.getEmbeddingLevels(text, 'rtl');
  return bidi.getReorderedString(text, levels);
}

export async function applyFillFields(
  pdfBytes: Uint8Array,
  fields: FillField[],
  values: Record<string, string | boolean>
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);
  const fontBytes = await getFontBytes();
  const font = await doc.embedFont(fontBytes, { subset: true });

  for (const f of fields) {
    if (f.pageIndex < 0 || f.pageIndex >= doc.getPageCount()) continue;
    const page = doc.getPage(f.pageIndex);
    const val = values[f.id];
    if (val === undefined || val === null || val === '' || val === false) continue;

    if (f.type === 'text' && typeof val === 'string') {
      const size = Math.max(8, f.height * 0.6);
      const shaped = reshape(val);
      const textWidth = font.widthOfTextAtSize(shaped, size);
      const isRtl = HEBREW_RE.test(val);
      const drawX = isRtl ? f.x + f.width - textWidth - 2 : f.x + 2;
      page.drawText(shaped, {
        x: drawX,
        y: f.y + f.height * 0.22,
        size,
        font,
        color: rgb(0.07, 0.09, 0.15),
      });
    } else if (f.type === 'checkbox' && (val === true || val === 'check' || val === 'x')) {
      const pad = f.height * 0.15;
      const x = f.x + pad;
      const y = f.y + pad;
      const w = f.width - pad * 2;
      const h = f.height - pad * 2;
      const markColor = val === 'x' ? rgb(0.9, 0, 0) : rgb(0.08, 0.45, 0.9);
      const thickness = 2;

      if (val === 'x') {
        // Draw X
        page.drawLine({ start: { x, y }, end: { x: x + w, y: y + h }, color: markColor, thickness });
        page.drawLine({ start: { x, y: y + h }, end: { x: x + w, y }, color: markColor, thickness });
      } else {
        // Draw checkmark ✓
        page.drawLine({ start: { x, y: y + h * 0.45 }, end: { x: x + w * 0.4, y }, color: markColor, thickness });
        page.drawLine({ start: { x: x + w * 0.4, y }, end: { x: x + w, y: y + h }, color: markColor, thickness });
      }
    }
  }

  return doc.save();
}
