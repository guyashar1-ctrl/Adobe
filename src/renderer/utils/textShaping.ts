import bidiFactory from 'bidi-js';
import type { PDFFont, PDFPage, Color } from 'pdf-lib';

const bidi = bidiFactory();

// Hebrew block + Hebrew ligatures + Hebrew presentation forms + ₪ shekel sign.
// Anything here is rendered with the Hebrew font; everything else uses the Latin font
// (which is what the user picked as sans/serif/mono).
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
 * Apply Unicode Bidi to put characters in visual order, then split into
 * Hebrew vs non-Hebrew runs. For Hebrew runs, the chars are reversed back
 * to logical order so that fontkit's own RTL shaping produces the correct
 * visual glyphs (otherwise we'd double-reverse).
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

  // Hebrew runs are currently in visual (reversed) order from bidi-js.
  // fontkit will reverse them again, so feed it the logical order.
  return runs.map(r => r.isHebrew
    ? { isHebrew: true, text: [...r.text].reverse().join('') }
    : r);
}

function fontFor(run: Run, fonts: FontPool, family: LatinFamily): PDFFont {
  return run.isHebrew ? fonts.hebrew : fonts[family];
}

/** Measure the total width of one line of mixed-script text. */
export function measureMixedLine(
  text: string,
  size: number,
  fonts: FontPool,
  family: LatinFamily,
): number {
  return getDrawableRuns(text).reduce(
    (sum, r) => sum + fontFor(r, fonts, family).widthOfTextAtSize(r.text, size),
    0,
  );
}

/** Draw one line of mixed-script text starting at (x, y). Returns the total width drawn. */
export function drawMixedLine(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  fonts: FontPool,
  family: LatinFamily,
  color: Color,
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

/** True if any character in text is in the Hebrew set we route to the Hebrew font. */
export function hasHebrew(text: string): boolean {
  return HEBREW_RE.test(text);
}

/**
 * Draw multi-line text (split on \n). For RTL-base lines, each line is
 * right-aligned to (x + boxWidth); for LTR lines it's left-aligned to x.
 * Returns the total height drawn.
 */
export function drawMixedBlock(
  page: PDFPage,
  text: string,
  opts: {
    x: number;            // left edge of the bounding box (PDF user space)
    yTop: number;         // top of the bounding box (PDF user space, large = up)
    boxWidth: number;     // width of the bounding box; used to right-align RTL lines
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
    if (!line) {
      yBaseline -= lineHeight;
      continue;
    }
    const lineWidth = measureMixedLine(line, size, fonts, family);
    const isRtl = hasHebrew(line);
    const drawX = isRtl ? x + boxWidth - lineWidth : x;
    drawMixedLine(page, line, drawX, yBaseline, size, fonts, family, color);
    yBaseline -= lineHeight;
  }
  return lines.length * lineHeight;
}
