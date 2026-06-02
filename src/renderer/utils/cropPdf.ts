import { PDFDocument, degrees } from 'pdf-lib';

/**
 * A rectangle in the source page's UNROTATED user space (origin bottom-left,
 * Y increases upward — PDF's native coordinate system).
 */
export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Set the CropBox of a single page to the given rectangle. The page's content
 * stream and rotation are untouched — only the displayed area changes. The
 * operation is fully reversible (re-loading the prior bytes restores the
 * original CropBox), and never rasterizes anything.
 */
export async function setCropBoxForPage(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rect: PdfRect,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
    throw new Error(`Invalid page index ${pageIndex}`);
  }
  const page = doc.getPage(pageIndex);

  // Clamp the rect to the MediaBox so a CropBox can never exceed the physical page.
  const mb = page.getMediaBox();
  const left = Math.max(mb.x, rect.x);
  const bottom = Math.max(mb.y, rect.y);
  const right = Math.min(mb.x + mb.width, rect.x + rect.width);
  const top = Math.min(mb.y + mb.height, rect.y + rect.height);

  const width = Math.max(1, right - left);
  const height = Math.max(1, top - bottom);

  page.setCropBox(left, bottom, width, height);
  // PDF/A and some viewers expect TrimBox/BleedBox to be within CropBox; sync them.
  page.setBleedBox(left, bottom, width, height);
  page.setTrimBox(left, bottom, width, height);

  return doc.save();
}

/**
 * Restore the CropBox of a single page to match its MediaBox (i.e. undo any
 * prior cropping). Kept as a helper so callers don't need to know the math.
 */
export async function resetCropBoxToMediaBox(
  pdfBytes: Uint8Array,
  pageIndex: number,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
    throw new Error(`Invalid page index ${pageIndex}`);
  }
  const page = doc.getPage(pageIndex);
  const mb = page.getMediaBox();
  page.setCropBox(mb.x, mb.y, mb.width, mb.height);
  page.setBleedBox(mb.x, mb.y, mb.width, mb.height);
  page.setTrimBox(mb.x, mb.y, mb.width, mb.height);
  return doc.save();
}

/**
 * Extract a rectangular region of one page as a brand-new PDF.
 *
 * Implementation: embed the source page as an XObject and clip it to the
 * selected bounding box, then place that XObject onto a brand-new page sized
 * to the rectangle. The result is fully vector — text remains searchable and
 * selectable, fonts stay embedded, and resolution is independent of zoom.
 *
 * Source page rotation is honored: the visible orientation of the extracted
 * region matches what the user saw on screen when they selected it.
 */
export async function extractRegionAsPdf(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rect: PdfRect,
): Promise<Uint8Array> {
  const sourceDoc = await PDFDocument.load(pdfBytes);
  if (pageIndex < 0 || pageIndex >= sourceDoc.getPageCount()) {
    throw new Error(`Invalid page index ${pageIndex}`);
  }
  const sourcePage = sourceDoc.getPage(pageIndex);
  const rotation = sourcePage.getRotation().angle % 360;

  // Clamp rect to the source page's MediaBox.
  const mb = sourcePage.getMediaBox();
  const left = Math.max(mb.x, rect.x);
  const bottom = Math.max(mb.y, rect.y);
  const right = Math.min(mb.x + mb.width, rect.x + rect.width);
  const top = Math.min(mb.y + mb.height, rect.y + rect.height);
  const w = Math.max(1, right - left);
  const h = Math.max(1, top - bottom);

  const newDoc = await PDFDocument.create();
  const embedded = await newDoc.embedPage(sourcePage, {
    left,
    bottom,
    right,
    top,
  });

  // Visual orientation: if the source has 90°/270° rotation, the on-screen
  // selection is conceptually a (h × w) box even though we describe it as
  // (w × h) in unrotated PDF space. Adding the same rotation tag to the new
  // page makes viewers swap the visible axes for us, so a (w × h) MediaBox
  // shows up as (h × w) on screen — matching what the user picked.
  const newPage = newDoc.addPage([w, h]);
  if (rotation !== 0) newPage.setRotation(degrees(rotation));

  newPage.drawPage(embedded, {
    x: 0,
    y: 0,
    width: embedded.width,
    height: embedded.height,
  });

  return newDoc.save();
}

/**
 * Convenience helper to suggest a filename for a cropped PDF.
 * "report.pdf" → "report-חיתוך.pdf"
 */
export function suggestCropFileName(originalName: string): string {
  const stem = originalName.replace(/\.pdf$/i, '') || 'document';
  return `${stem}-חיתוך.pdf`;
}
