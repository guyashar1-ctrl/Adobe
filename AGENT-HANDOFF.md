# AGENT HANDOFF — קובץ העברת ידע ויכולות

> **מה זה:** קובץ יחיד ועצמאי להעברה לפרויקט אחר.
> שים אותו בשורש הפרויקט החדש (עדיף בשם `CLAUDE.md`, או לצדו) — ומהרגע הזה
> הסוכן בפרויקט החדש יודע *איך לעבוד* ו*מה כבר נפתר*, בלי לפתח שוב מאפס.
>
> **מקור:** Adobe for desktop (`pdf-editor-pro`) · Guy Ashar · גרסה 1.0.0
> **תוכן:** כללי עבודה · מחסנית · קוד מוכן להעתקה · מלכודות שנפתרו · אינוונטר יכולות

---

## חלק א' — כללי עבודה של הסוכן (העתק ל‑CLAUDE.md)

```markdown
# Project Rules

## Workflow
After every code change:
1. Run the project (npm start / npm run dev)
2. Verify the result yourself
3. Do not ask the user to test before checking

## UI Validation
- If UI is involved, validate it visually
- Fix any visual or functional issues before responding

## Debugging
- Investigate errors independently
- Try at least 2 fixes before asking for help

## Independence
- Do not rely on the user for obvious validation
- Only ask the user if something is unclear or requires a decision

## Quality
- Provide complete working solutions
- Avoid partial fixes
- Always assume the code will be run immediately

## Mandatory Behavior
Before responding: run the app, check UI behavior, fix issues if found.
Never: ask the user to test something obvious, or return unverified code.
```

**כללי עבודה נוספים שהוכיחו את עצמם בפרויקט הזה:**

1. **RTL כברירת מחדל** — `dir="rtl"` על ה‑`<html>`, וכל טקסט ממשק בעברית.
2. **פעולות הפיכות** — כל פעולה שמשנה מסמך נכנסת למחסנית undo לפני הביצוע, לא אחריו.
3. **אף פעם לא לרסטר** — עדיף פתרון וקטורי (XObject, CropBox) על המרה לתמונה.
4. **המרה בכניסה, לא בשמירה** — פורמטים לא נתמכים (webp/gif/bmp) מומרים ברגע הטעינה,
   כך שכל שאר המערכת מטפלת רק ב‑PNG/JPEG.
5. **עבודה מול קואורדינטות PDF** — ה‑UI עובד ב‑Y יורד (מסך), PDF ב‑Y עולה.
   ההמרה `pdfY = pageHeight - y - height` מרוכזת במקום אחד ולא משוכפלת.

---

## חלק ב' — מחסנית טכנולוגית מדויקת

### תלויות ריצה (dependencies)

| חבילה | גרסה | תפקיד |
|-------|------|-------|
| `electron` | ^33.0.0 | מסגרת דסקטופ (devDependency) |
| `react` / `react-dom` | ^18.3.0 | UI |
| `typescript` | ^5.7.0 | טיפוסים |
| `pdf-lib` | ^1.17.1 | כתיבה/מניפולציה של PDF |
| `pdfjs-dist` | ^3.11.174 | רינדור ל‑Canvas + שכבת טקסט |
| `@pdf-lib/fontkit` | ^1.1.1 | הטבעת גופנים + subsetting (חובה לעברית) |
| `bidi-js` | ^1.0.3 | אלגוריתם Unicode דו‑כיווני |
| `@fontsource/noto-sans-hebrew` | ^5.2.8 | גופן עברי |
| `@dnd-kit/core` + `sortable` + `utilities` | ^6.3 / ^10 / ^3.2 | גרירה ושחרור |
| `lucide-react` | ^1.8.0 | אייקונים |
| `tailwindcss` | ^3.4.0 | עיצוב |
| `clsx` | ^2.1.1 | הרכבת class names |

### התקנה בפרויקט חדש

```bash
npm i pdf-lib pdfjs-dist@3.11.174 @pdf-lib/fontkit bidi-js @fontsource/noto-sans-hebrew lucide-react clsx @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
```

> **שים לב לגרסת `pdfjs-dist`:** נעולה על 3.11.174 בכוונה. גרסאות 4.x שינו את
> ה‑API של ה‑worker ואת אופן ייבוא ה‑ESM, ושוברות את הרינדור ב‑Electron.

### Webpack loaders שצריך (למקרה של Electron Forge + Webpack)

- `ts-loader` · `css-loader` · `style-loader` · `postcss-loader`
- `raw-loader` — לטעינת קובץ הגופן TTF כ‑URL
- `node-loader` + `@vercel/webpack-asset-relocator-loader` — למודולים נייטיביים
- `copy-webpack-plugin` — להעתקת worker של pdf.js
- `fork-ts-checker-webpack-plugin` — בדיקת טיפוסים במקביל

---

## חלק ג' — קוד מוכן להעתקה

> כל המודולים כאן עצמאיים. העתק את הקובץ, התאם את נתיבי ה‑import, וזהו.

### ג.1 — עיבוד טקסט עברי דו‑כיווני (`textShaping.ts`)

**זו הבעיה הקשה ביותר בפרויקט וזה הפתרון שעובד.** אל תנסה לפתור אותה שוב.

```typescript
import bidiFactory from 'bidi-js';
import type { PDFFont, PDFPage, Color } from 'pdf-lib';

const bidi = bidiFactory();

// בלוק עברית + ליגטורות + צורות תצוגה + סימן שקל.
// כל מה שכאן מרונדר בגופן העברי; השאר בגופן הלטיני שהמשתמש בחר.
const HEBREW_RE = /[֐-׿יִ-ﭏ₪]/;

export interface FontPool {
  hebrew: PDFFont;
  sans: PDFFont;
  serif: PDFFont;
  mono: PDFFont;
}

export type LatinFamily = 'sans' | 'serif' | 'mono';

interface Run {
  isHebrew: boolean;
  text: string;
}

/**
 * מפעיל Bidi כדי לסדר תווים בסדר ויזואלי, ואז מפצל לריצות עברית/לא‑עברית.
 * ריצות עברית מוחזרות לסדר לוגי — כי fontkit מבצע היפוך RTL בעצמו,
 * ובלי ההיפוך החוזר היינו מקבלים היפוך כפול (טקסט הפוך).
 */
function getDrawableRuns(text: string): Run[] {
  if (!text) return [];
  const levels = bidi.getEmbeddingLevels(text, 'auto');
  const visual = bidi.getReorderedString(text, levels);

  const runs: Run[] = [];
  let current: Run | null = null;
  for (const ch of visual) {
    const isHebrew = HEBREW_RE.test(ch);
    if (!current || current.isHebrew !== isHebrew) {
      if (current) runs.push(current);
      current = { isHebrew, text: ch };
    } else {
      current.text += ch;
    }
  }
  if (current) runs.push(current);

  return runs.map(r => r.isHebrew
    ? { isHebrew: true, text: [...r.text].reverse().join('') }
    : r);
}

function fontFor(run: Run, fonts: FontPool, family: LatinFamily): PDFFont {
  return run.isHebrew ? fonts.hebrew : fonts[family];
}

/** מדידת רוחב שורה בכתב מעורב. */
export function measureMixedLine(
  text: string, size: number, fonts: FontPool, family: LatinFamily,
): number {
  return getDrawableRuns(text).reduce(
    (sum, r) => sum + fontFor(r, fonts, family).widthOfTextAtSize(r.text, size), 0,
  );
}

/** ציור שורה בכתב מעורב מ‑(x, y). מחזיר את הרוחב שצויר. */
export function drawMixedLine(
  page: PDFPage, text: string, x: number, y: number, size: number,
  fonts: FontPool, family: LatinFamily, color: Color,
): number {
  const runs = getDrawableRuns(text);
  let cursor = x;
  for (const r of runs) {
    const font = fontFor(r, fonts, family);
    const width = font.widthOfTextAtSize(r.text, size);
    page.drawText(r.text, { x: cursor, y, size, font, color });
    cursor += width;
  }
  return cursor - x;
}

export function hasHebrew(text: string): boolean {
  return HEBREW_RE.test(text);
}

/**
 * ציור בלוק רב‑שורתי. שורות בבסיס RTL מיושרות לימין של תיבת הגבול,
 * שורות LTR לשמאל. מחזיר את הגובה שצויר.
 */
export function drawMixedBlock(
  page: PDFPage,
  text: string,
  opts: {
    x: number;        // שפה שמאלית של התיבה (מרחב משתמש PDF)
    yTop: number;     // ראש התיבה (PDF — ערך גבוה = למעלה)
    boxWidth: number; // רוחב התיבה, לצורך יישור ימני
    size: number;
    lineHeight?: number;
    fonts: FontPool;
    family: LatinFamily;
    color: Color;
  },
): number {
  const { x, yTop, boxWidth, size, fonts, family, color } = opts;
  const lineHeight = opts.lineHeight ?? size * 1.3;
  const lines = text.split('\n');

  let yBaseline = yTop - size;
  for (const line of lines) {
    if (!line) { yBaseline -= lineHeight; continue; }
    const lineWidth = measureMixedLine(line, size, fonts, family);
    const drawX = hasHebrew(line) ? x + boxWidth - lineWidth : x;
    drawMixedLine(page, line, drawX, yBaseline, size, fonts, family, color);
    yBaseline -= lineHeight;
  }
  return lines.length * lineHeight;
}
```

### ג.2 — צריבת הערות ל‑PDF (`annotations.ts`)

```typescript
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { Annotation } from './types';
import hebrewFontUrl from './assets/fonts/NotoSansHebrew-Regular.ttf';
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
  return rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );
}

async function buildFontPool(doc: PDFDocument): Promise<FontPool> {
  const hebrew = await doc.embedFont(await getFontBytes(), { subset: true });
  return {
    hebrew,
    sans:  await doc.embedFont(StandardFonts.Helvetica),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    mono:  await doc.embedFont(StandardFonts.Courier),
  };
}

function familyOf(value: unknown): LatinFamily {
  return value === 'serif' || value === 'mono' ? value : 'sans';
}

/** צריבת ההערות לתוך בתי ה‑PDF. */
export async function applyAnnotations(
  pdfBytes: Uint8Array,
  annotations: Annotation[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);          // חובה לפני embedFont של TTF
  const pool = await buildFontPool(doc);

  // אותה תמונה שמוצבת כמה פעמים מוטבעת פעם אחת בלבד.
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
    const pdfY = pageHeight - ann.y - ann.height;   // מסך (Y יורד) → PDF (Y עולה)

    switch (ann.type) {
      case 'text': {
        const raw = ann.content || '';
        if (!raw) break;
        const size = ann.fontSize || 14;
        const family = familyOf(ann.fontFamily);
        const opts = {
          x: ann.x, yTop: pageHeight - ann.y, boxWidth: ann.width,
          size, lineHeight: size * 1.3, fonts: pool, family, color,
        };
        drawMixedBlock(page, raw, opts);
        // מודגש מדומה: ציור חוזר בהיסט זעיר (אין וריאנט Bold מוטבע).
        if (ann.fontWeight === 'bold') drawMixedBlock(page, raw, { ...opts, x: ann.x + 0.5 });
        break;
      }
      case 'image': {
        if (!ann.imageData) break;
        const embedded = await embedImage(ann.imageData, ann.imageFormat === 'jpg' ? 'jpg' : 'png');
        page.drawImage(embedded, { x: ann.x, y: pdfY, width: ann.width, height: ann.height });
        break;
      }
      case 'highlight':
        page.drawRectangle({ x: ann.x, y: pdfY, width: ann.width, height: ann.height, color, opacity: 0.35 });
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
          x: ann.x + ann.width / 2, y: pdfY + ann.height / 2,
          xScale: ann.width / 2, yScale: ann.height / 2,
          borderColor: color, borderWidth: 2,
          ...(ann.fillColor ? { color: hexToRgb(ann.fillColor) } : {}),
        });
        break;
      case 'line':
        page.drawLine({
          start: { x: ann.x, y: pageHeight - ann.y },
          end:   { x: ann.x + ann.width, y: pageHeight - (ann.y + ann.height) },
          color, thickness: 2,
        });
        break;
      case 'draw': {
        const pts = ann.points || [];
        if (pts.length < 2) break;
        const thickness = ann.thickness || 2;
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: ann.x + pts[i - 1].x, y: pageHeight - (ann.y + pts[i - 1].y) },
            end:   { x: ann.x + pts[i].x,     y: pageHeight - (ann.y + pts[i].y) },
            color, thickness,
          });
        }
        break;
      }
      case 'checkmark': {
        const sw = Math.max(1.5, Math.min(ann.width, ann.height) * 0.1);
        const p = (fx: number, fy: number) =>
          ({ x: ann.x + ann.width * fx, y: pageHeight - ann.y - ann.height * fy });
        page.drawLine({ start: p(0.15, 0.55), end: p(0.4, 0.8),  color, thickness: sw });
        page.drawLine({ start: p(0.4,  0.8),  end: p(0.85, 0.2), color, thickness: sw });
        break;
      }
      case 'xmark': {
        const sw = Math.max(1.5, Math.min(ann.width, ann.height) * 0.1);
        const pad = 0.18;
        const p = (fx: number, fy: number) =>
          ({ x: ann.x + ann.width * fx, y: pageHeight - ann.y - ann.height * fy });
        page.drawLine({ start: p(pad, pad), end: p(1 - pad, 1 - pad), color, thickness: sw });
        page.drawLine({ start: p(1 - pad, pad), end: p(pad, 1 - pad), color, thickness: sw });
        break;
      }
    }
  }

  return doc.save();
}
```

### ג.3 — טעינה והמרה של תמונות (`images.ts`)

```typescript
/**
 * pdf-lib מסוגל להטביע רק PNG ו‑JPEG, ולכן כל פורמט אחר (webp/gif/bmp)
 * מומר ל‑PNG דרך canvas עוד לפני שהוא נוגע בהערה.
 */
export interface PickedImage {
  dataUrl: string;            // תמיד image/png או image/jpeg
  format: 'png' | 'jpg';
  width: number;              // גודל פיקסלים טבעי — לשמירת יחס גובה‑רוחב
  height: number;
  fileName: string;
}

const SUPPORTED_DIRECTLY = ['image/png', 'image/jpeg'];

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;       // מונע "too many arguments" בקבצים גדולים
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

async function toPng(dataUrl: string) {
  const img = await loadHtmlImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

export async function prepareImage(
  bytes: Uint8Array, mime: string, fileName: string,
): Promise<PickedImage> {
  const rawUrl = bytesToDataUrl(bytes, mime);
  if (SUPPORTED_DIRECTLY.includes(mime)) {
    const img = await loadHtmlImage(rawUrl);
    return {
      dataUrl: rawUrl,
      format: mime === 'image/jpeg' ? 'jpg' : 'png',
      width: img.naturalWidth, height: img.naturalHeight, fileName,
    };
  }
  return { ...(await toPng(rawUrl)), format: 'png', fileName };
}

export async function prepareImageFile(file: File): Promise<PickedImage> {
  return prepareImage(new Uint8Array(await file.arrayBuffer()), file.type || 'image/png', file.name);
}

/** פענוח data URL חזרה לבתים עבור pdf-lib. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
```

### ג.4 — פעולות עמוד (`pdfOperations.ts`)

```typescript
import { PDFDocument, degrees } from 'pdf-lib';

/** מיזוג מספר קבצי PDF לאחד. */
export async function mergePdfs(pdfBuffers: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const buffer of pdfBuffers) {
    const doc = await PDFDocument.load(buffer);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach(p => merged.addPage(p));
  }
  return merged.save();
}

/** פיצול: חילוץ טווחי עמודים לקבצים נפרדים. */
export async function splitPdf(
  pdfBytes: Uint8Array,
  ranges: { start: number; end: number }[],
): Promise<Uint8Array[]> {
  const source = await PDFDocument.load(pdfBytes);
  const results: Uint8Array[] = [];
  for (const range of ranges) {
    const newDoc = await PDFDocument.create();
    const indices: number[] = [];
    for (let i = range.start; i <= range.end && i < source.getPageCount(); i++) indices.push(i);
    const pages = await newDoc.copyPages(source, indices);
    pages.forEach(p => newDoc.addPage(p));
    results.push(await newDoc.save());
  }
  return results;
}

/** סיבוב עמודים נבחרים (יחסי לסיבוב הקיים). */
export async function rotatePages(
  pdfBytes: Uint8Array, pageIndices: number[], angle: 0 | 90 | 180 | 270,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  for (const idx of pageIndices) {
    if (idx >= 0 && idx < doc.getPageCount()) {
      const page = doc.getPage(idx);
      page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    }
  }
  return doc.save();
}

/** מחיקת עמודים — בבנייה מחדש, לא בהסרה במקום. */
export async function deletePages(
  pdfBytes: Uint8Array, pageIndicesToDelete: number[],
): Promise<Uint8Array> {
  const source = await PDFDocument.load(pdfBytes);
  const newDoc = await PDFDocument.create();
  const keep = source.getPageIndices().filter(i => !pageIndicesToDelete.includes(i));
  if (keep.length === 0) throw new Error('לא ניתן למחוק את כל הדפים');
  const pages = await newDoc.copyPages(source, keep);
  pages.forEach(p => newDoc.addPage(p));
  return newDoc.save();
}
```

### ג.5 — חיתוך לא‑הרסני וחילוץ וקטורי (`cropPdf.ts`)

```typescript
import { PDFDocument, degrees } from 'pdf-lib';

/** מלבן במרחב המשתמש הלא‑מסובב של עמוד המקור (מקור בפינה שמאלית‑תחתונה, Y עולה). */
export interface PdfRect { x: number; y: number; width: number; height: number; }

/**
 * קביעת CropBox לעמוד יחיד. תוכן העמוד והסיבוב לא נוגעים —
 * רק האזור המוצג משתנה. הפיך לחלוטין, ולא מרסטר כלום.
 */
export async function setCropBoxForPage(
  pdfBytes: Uint8Array, pageIndex: number, rect: PdfRect,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  if (pageIndex < 0 || pageIndex >= doc.getPageCount()) throw new Error(`Invalid page index ${pageIndex}`);
  const page = doc.getPage(pageIndex);

  // הצמדה ל‑MediaBox — CropBox לעולם לא יחרוג מהעמוד הפיזי.
  const mb = page.getMediaBox();
  const left   = Math.max(mb.x, rect.x);
  const bottom = Math.max(mb.y, rect.y);
  const right  = Math.min(mb.x + mb.width,  rect.x + rect.width);
  const top    = Math.min(mb.y + mb.height, rect.y + rect.height);
  const width  = Math.max(1, right - left);
  const height = Math.max(1, top - bottom);

  page.setCropBox(left, bottom, width, height);
  // PDF/A וחלק מהצופים מצפים ש‑TrimBox/BleedBox יהיו בתוך CropBox.
  page.setBleedBox(left, bottom, width, height);
  page.setTrimBox(left, bottom, width, height);
  return doc.save();
}

/** ביטול חיתוך: החזרת CropBox ל‑MediaBox. */
export async function resetCropBoxToMediaBox(
  pdfBytes: Uint8Array, pageIndex: number,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const page = doc.getPage(pageIndex);
  const mb = page.getMediaBox();
  page.setCropBox(mb.x, mb.y, mb.width, mb.height);
  page.setBleedBox(mb.x, mb.y, mb.width, mb.height);
  page.setTrimBox(mb.x, mb.y, mb.width, mb.height);
  return doc.save();
}

/**
 * חילוץ אזור מלבני מעמוד כ‑PDF חדש.
 * מימוש: הטבעת עמוד המקור כ‑XObject חתוך לתיבת הגבול, והנחתו על עמוד חדש
 * בגודל המלבן. התוצאה וקטורית לחלוטין — טקסט נשאר ניתן לחיפוש ולסימון.
 */
export async function extractRegionAsPdf(
  pdfBytes: Uint8Array, pageIndex: number, rect: PdfRect,
): Promise<Uint8Array> {
  const sourceDoc = await PDFDocument.load(pdfBytes);
  if (pageIndex < 0 || pageIndex >= sourceDoc.getPageCount()) throw new Error(`Invalid page index ${pageIndex}`);
  const sourcePage = sourceDoc.getPage(pageIndex);
  const rotation = sourcePage.getRotation().angle % 360;

  const mb = sourcePage.getMediaBox();
  const left   = Math.max(mb.x, rect.x);
  const bottom = Math.max(mb.y, rect.y);
  const right  = Math.min(mb.x + mb.width,  rect.x + rect.width);
  const top    = Math.min(mb.y + mb.height, rect.y + rect.height);
  const w = Math.max(1, right - left);
  const h = Math.max(1, top - bottom);

  const newDoc = await PDFDocument.create();
  const embedded = await newDoc.embedPage(sourcePage, { left, bottom, right, top });

  // אם למקור יש סיבוב 90°/270°, תיוג העמוד החדש באותו סיבוב גורם לצופה
  // להחליף את הצירים — כך ש‑MediaBox של (w × h) נראה כ‑(h × w), בדיוק
  // כמו מה שהמשתמש בחר על המסך.
  const newPage = newDoc.addPage([w, h]);
  if (rotation !== 0) newPage.setRotation(degrees(rotation));
  newPage.drawPage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });

  return newDoc.save();
}
```

### ג.6 — גשר Electron: main / preload / types

**`main.ts` — מטפלי IPC (כולל תיקון ה‑CSP שחובה ל‑pdf.js):**

```typescript
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

if (require('electron-squirrel-startup')) app.quit();

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  // חובה: pdf.js מריץ את ה‑worker שלו מ‑blob:. בלי worker-src blob:
  // הרינדור נכשל בשקט עם שגיאת CSP בקונסול.
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; " +
          "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; " +
          "worker-src 'self' blob:; " +
          "connect-src 'self' ws://localhost:* http://localhost:*;",
        ],
      },
    });
  });

  mainWindow = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#f5f5f5',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,   // אבטחה: אין גישת Node מה‑renderer
      nodeIntegration: false,
    },
  });
  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.handle('open-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'פתח קובץ PDF',
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  return { filePath, data: new Uint8Array(fs.readFileSync(filePath)) };
});

ipcMain.handle('open-multiple-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר קבצי PDF למיזוג',
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
    properties: ['openFile', 'multiSelections'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths.map(filePath =>
    ({ filePath, data: new Uint8Array(fs.readFileSync(filePath)) }));
});

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
};

ipcMain.handle('open-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר תמונה להוספה',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  return {
    filePath,
    data: new Uint8Array(fs.readFileSync(filePath)),
    mime: IMAGE_MIME[path.extname(filePath).toLowerCase()] || 'image/png',
  };
});

ipcMain.handle('save-file', async (_e, data: Uint8Array, defaultName: string) => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: 'שמור קובץ PDF', defaultPath: defaultName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, Buffer.from(data));
  return result.filePath;
});

ipcMain.handle('pick-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'בחר תיקיית יעד', properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('save-files-to-dir', async (
  _e, dir: string, files: { name: string; data: Uint8Array }[],
) => {
  const saved: string[] = [];
  for (const f of files) {
    const safeName = f.name.replace(/[\\/]/g, '_');   // חיטוי: הסרת מפרידי נתיב
    const filePath = path.join(dir, safeName);
    fs.writeFileSync(filePath, Buffer.from(f.data));
    saved.push(filePath);
  }
  return saved;
});
```

**`preload.ts`:**

```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: () => ipcRenderer.invoke('open-file'),
  openMultipleFiles: () => ipcRenderer.invoke('open-multiple-files'),
  openImage: () => ipcRenderer.invoke('open-image'),
  saveFile: (data: Uint8Array, defaultName: string) => ipcRenderer.invoke('save-file', data, defaultName),
  savePdfAs: (data: Uint8Array) => ipcRenderer.invoke('save-pdf-as', data),
  pickDirectory: () => ipcRenderer.invoke('pick-directory'),
  saveFilesToDir: (dir: string, files: { name: string; data: Uint8Array }[]) =>
    ipcRenderer.invoke('save-files-to-dir', dir, files),
});
```

**`types.ts` — טיפוסים משותפים:**

```typescript
export interface PdfPageInfo {
  pageIndex: number; width: number; height: number; rotation: number;
}

export interface Annotation {
  id: string;
  type: 'text' | 'highlight' | 'rectangle' | 'circle' | 'line' | 'draw' | 'checkmark' | 'xmark' | 'image';
  pageIndex: number;
  x: number; y: number; width: number; height: number;
  content?: string;
  color: string;                               // hex, למשל "#ff0000"
  fontSize?: number;
  fontFamily?: 'sans' | 'serif' | 'mono';
  fontWeight?: 'regular' | 'bold';
  points?: { x: number; y: number }[];         // ציור חופשי, יחסית ל‑(x,y)
  thickness?: number;
  fillColor?: string | null;                   // null = שקוף
  imageData?: string;                          // data URL
  imageFormat?: 'png' | 'jpg';
}

export interface FillField {
  id: string;
  type: 'text' | 'checkbox';
  pageIndex: number;
  x: number; y: number; width: number; height: number;
  source?: 'underscore' | 'rectangle' | 'underline';
  label?: string;
  fieldType?: 'name' | 'id' | 'phone' | 'email' | 'signature' | 'date' | 'address' | 'other';
  confidence?: number;                         // 0–1
}

export interface ElectronAPI {
  openFile: () => Promise<{ filePath: string; data: Uint8Array } | null>;
  openMultipleFiles: () => Promise<{ filePath: string; data: Uint8Array }[] | null>;
  openImage: () => Promise<{ filePath: string; data: Uint8Array; mime: string } | null>;
  saveFile: (data: Uint8Array, defaultName: string) => Promise<string | null>;
  savePdfAs: (data: Uint8Array) => Promise<string | null>;
  pickDirectory: () => Promise<string | null>;
  saveFilesToDir: (dir: string, files: { name: string; data: Uint8Array }[]) => Promise<string[]>;
}

declare global {
  interface Window { electronAPI: ElectronAPI }
}
```

---

## חלק ד' — מלכודות שכבר נפתרו (אל תפתור שוב)

| # | הבעיה | הפתרון |
|---|-------|--------|
| 1 | **עברית יוצאת הפוכה ב‑PDF** | `bidi-js` מחזיר סדר ויזואלי, ו‑fontkit הופך שוב → היפוך כפול. הפתרון: להחזיר ריצות עברית לסדר לוגי לפני `drawText`. ראה `getDrawableRuns`. |
| 2 | **עברית יוצאת ריבועים** | `StandardFonts` לא מכילים גליפים עבריים. חייבים `doc.registerFontkit(fontkit)` + `embedFont(ttfBytes, { subset: true })`. |
| 3 | **טקסט מעורב עברית‑אנגלית נשבר** | פיצול לריצות לפי סקריפט, וגופן נפרד לכל ריצה. אי אפשר לצייר שורה מעורבת בגופן אחד. |
| 4 | **אין Bold לגופן העברי** | ציור חוזר בהיסט 0.5pt (overstrike) — מדמה מודגש בלי גופן שני. |
| 5 | **pdf.js לא מרנדר ב‑Electron** | ה‑worker נטען מ‑`blob:` וה‑CSP חוסם. הוסף `worker-src 'self' blob:`. |
| 6 | **`pdfjs-dist` 4.x שובר הכל** | נעל על `3.11.174`. |
| 7 | **הערות ממוקמות במקום הלא נכון** | PDF הוא Y‑עולה, DOM הוא Y‑יורד. תמיד `pdfY = pageHeight - y - height`. |
| 8 | **חיתוך מרסטר את הטקסט** | אל תשתמש ב‑canvas. `embedPage` עם `{left,bottom,right,top}` שומר וקטורים וטקסט חיפושי. |
| 9 | **חיתוך של עמוד מסובב יוצא מסובב** | תייג את העמוד החדש באותו `setRotation` כמו המקור — הצופה מחליף צירים בעצמו. |
| 10 | **`btoa` נופל על תמונות גדולות** | המרה במקטעים של `0x8000` בתים (`String.fromCharCode` מוגבל בארגומנטים). |
| 11 | **pdf-lib לא מטביע webp/gif/bmp** | המרה ל‑PNG דרך canvas בזמן הטעינה, לא בזמן השמירה. |
| 12 | **קובץ מתנפח כשמשתמשים באותה תמונה** | `imageCache` לפי data URL — הטבעה אחת בלבד לכל תמונה ייחודית. |
| 13 | **מחיקת כל העמודים יוצרת PDF פגום** | חסימה מפורשת: `if (keep.length === 0) throw`. |
| 14 | **סידור עמודים בגרירה מקפיא את ה‑UI** | debounce של 600ms על כתיבת הסדר החדש חזרה ל‑PDF. |
| 15 | **CropBox חורג מהעמוד** | הצמדה ל‑MediaBox בשני הכיוונים לפני `setCropBox`. |

---

## חלק ה' — אינוונטר יכולות (50+)

### צפייה וניווט
פתיחת PDF (`Ctrl+O`, כולל מוצפנים) · שמירה עם צריבת הערות (`Ctrl+S`) · Save As ·
Drag & Drop לחלון · ניווט עמודים (קפיצה, הבא/קודם, מונה, חצים) ·
זום 25%–500% (כפתורים / `Ctrl+גלגלת` / איפוס)

### מניפולציית עמודים
בחירה (לחיצה, ריבוי, `Shift+Click` לטווח, `Ctrl+A`, `Esc`) · חיווי ויזואלי (אדום=נבחר, כחול=נוכחי) ·
סיבוב 90/180/270 · מחיקה (`Delete`) · סידור מחדש בגרירה

### מיזוג ופיצול
מיזוג: הוספת קבצים, סידור בגרירה, טווחי עמודים לכל קובץ (`"1-5, 10"`) ·
פיצול: 3 מצבים (טווחים מותאמים / כל N עמודים / נבחרים בלבד), תיקיית יעד, שמות אוטומטיים, שמירת אצווה

### הערות
טקסט (רב‑שורתי, RTL, גלישה) · ציור חופשי · הדגשה (35% שקיפות) · מלבן · עיגול · ✓ · ✗ · תמונה ·
עיצוב: גופן (sans/serif/mono), גודל 10–48pt, משקל, צבע (6 קבועים + מותאם) ·
עריכה: בחירה, שינוי גודל בידיות, הזזה, לחיצה כפולה, מחיקה, `Ctrl+C/X/V` (הדבקה בהיסט +15px)

### תמונות
בחירה מהדיאלוג · גרירה לחלון · מיקום בלחיצה (240pt ברירת מחדל) או בגרירת מלבן ·
שמירת יחס גובה‑רוחב · המרה אוטומטית WEBP/GIF/BMP → PNG · הטבעה יחידה לכל תמונה

### מילוי חכם
זיהוי אוטומטי: קווים תחתונים (`_____`), תיבות סימון (`☐☑☒`), דפוסי קו, מלבנים וקטוריים ·
ניתוח סמנטי של תוויות → סוג שדה (שם/ת״ז/טלפון/אימייל/חתימה/תאריך) עם ציון ביטחון 0–1 ·
עריכה inline, תיבות מחזוריות (ריק → ✓ → ✗), ניווט `Tab`

### חיתוך וחילוץ
overlay עם 8 ידיות · CropBox לא הרסני והפיך · שמירת האזור כ‑PDF חדש (וקטורי, טקסט חיפושי) ·
שם אוטומטי `document-חיתוך.pdf` · מודע לסיבוב

### Undo/Redo דו‑שכבתי
רמת הערות (50 מצבים) · רמת PDF (30 מצבים) · מחסניות נפרדות · `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` ·
איפוס בטעינת קובץ חדש

### סרגל צד
רשת/רשימה · שינוי גודל 200–500px · תמונות ממוזערות · פעולות לתמונה (קפיצה, בחירה, סיבוב, מחיקה, גרירה) ·
בחר הכל / נקה בחירה

### קיצורי מקלדת

| קיצור | פעולה |
|-------|-------|
| `Ctrl+O` | פתיחת PDF |
| `Ctrl+S` | שמירה עם הערות |
| `Ctrl+A` | בחירת כל העמודים |
| `Ctrl+Z` | ביטול |
| `Ctrl+Y` / `Ctrl+Shift+Z` | ביצוע חוזר |
| `Ctrl+C / X / V` | העתק / גזור / הדבק הערה |
| `Delete` | מחיקת הערה או עמודים |
| `Escape` | ניקוי בחירה / יציאה ממצב |
| חצים | ניווט בין עמודים |

---

## חלק ו' — מבנה תיקיות מומלץ

```
src/
├── main/main.ts                 # תהליך Electron ראשי + מטפלי IPC
├── preload/preload.ts           # context bridge מאובטח
├── renderer/
│   ├── App.tsx                  # רכיב שורש, תזמור יכולות
│   ├── index.tsx / index.html   # עיגון React (dir="rtl")
│   ├── components/
│   │   ├── Toolbar.tsx          # Ribbon + סרגלי סגנון מותנים
│   │   ├── PdfViewer.tsx        # רינדור Canvas + גלילה
│   │   ├── Sidebar.tsx          # תמונות ממוזערות + סידור
│   │   ├── AnnotationLayer.tsx  # עריכת הערות
│   │   ├── CropOverlay.tsx      # בחירת חיתוך
│   │   ├── SmartFillLayer.tsx   # שדות טופס
│   │   ├── MergeDialog.tsx / SplitDialog.tsx
│   │   └── PageThumbnail.tsx
│   ├── hooks/usePdfDocument.ts  # מצב מרכזי + undo/redo
│   ├── utils/                   # ← כל הקוד מחלק ג' נכנס לכאן
│   │   ├── pdfOperations.ts · annotations.ts · smartFill.ts
│   │   ├── cropPdf.ts · images.ts · textShaping.ts
│   └── assets/fonts/NotoSansHebrew-Regular.ttf
└── shared/types.ts
```

**להעתקה מהירה של הגופן:** אחרי `npm i @fontsource/noto-sans-hebrew`, קח את קובץ ה‑TTF מ‑
`node_modules/@fontsource/noto-sans-hebrew/files/` והנח ב‑`src/renderer/assets/fonts/`.
ודא שיש ל‑webpack כלל שמחזיר URL עבור `.ttf` (למשל `asset/resource` או `raw-loader`).

---

## חלק ז' — פרומפט פתיחה לפרויקט החדש

הדבק את זה בהודעה הראשונה שם:

> קרא את `AGENT-HANDOFF.md` בשורש הפרויקט. הוא מכיל את כללי העבודה שלי, את המחסנית,
> קוד מוכן לעריכת PDF עם תמיכה מלאה בעברית RTL, ורשימת מלכודות שכבר נפתרו.
> פעל לפי הכללים בחלק א', השתמש בקוד מחלק ג' כפי שהוא, ואל תפתור מחדש שום דבר מחלק ד'.
