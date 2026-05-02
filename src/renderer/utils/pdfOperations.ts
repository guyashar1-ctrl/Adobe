import { PDFDocument, degrees } from 'pdf-lib';

/** Merge multiple PDF byte arrays into one */
export async function mergePdfs(pdfBuffers: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const buffer of pdfBuffers) {
    const doc = await PDFDocument.load(buffer);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  return merged.save();
}

/** Split a PDF: extract given page ranges into separate PDFs */
export async function splitPdf(
  pdfBytes: Uint8Array,
  ranges: { start: number; end: number }[]
): Promise<Uint8Array[]> {
  const source = await PDFDocument.load(pdfBytes);
  const results: Uint8Array[] = [];

  for (const range of ranges) {
    const newDoc = await PDFDocument.create();
    const indices = [];
    for (let i = range.start; i <= range.end && i < source.getPageCount(); i++) {
      indices.push(i);
    }
    const pages = await newDoc.copyPages(source, indices);
    pages.forEach((page) => newDoc.addPage(page));
    results.push(await newDoc.save());
  }
  return results;
}

/** Rotate specific pages by a given angle (90, 180, 270) */
export async function rotatePages(
  pdfBytes: Uint8Array,
  pageIndices: number[],
  angle: 0 | 90 | 180 | 270
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  for (const idx of pageIndices) {
    if (idx >= 0 && idx < doc.getPageCount()) {
      const page = doc.getPage(idx);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + angle) % 360));
    }
  }
  return doc.save();
}

/** Delete specific pages from a PDF */
export async function deletePages(
  pdfBytes: Uint8Array,
  pageIndicesToDelete: number[]
): Promise<Uint8Array> {
  const source = await PDFDocument.load(pdfBytes);
  const newDoc = await PDFDocument.create();
  const keepIndices = source.getPageIndices().filter(
    (i) => !pageIndicesToDelete.includes(i)
  );
  if (keepIndices.length === 0) throw new Error('לא ניתן למחוק את כל הדפים');
  const pages = await newDoc.copyPages(source, keepIndices);
  pages.forEach((page) => newDoc.addPage(page));
  return newDoc.save();
}
