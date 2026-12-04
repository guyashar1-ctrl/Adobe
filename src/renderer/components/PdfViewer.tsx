import React, { useRef, useEffect, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { renderTextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { Annotation } from '../../shared/types';
import AnnotationLayer from './AnnotationLayer';
import SmartFillLayer from './SmartFillLayer';
import CropOverlay from './CropOverlay';
import type { FillField } from '../utils/smartFill';
import type { TextStyle, DrawStyle, ShapeStyle } from './Toolbar';
import type { PdfRect } from '../utils/cropPdf';
import type { PickedImage } from '../utils/images';

interface PdfViewerProps {
  pdfDoc: PDFDocumentProxy | null;
  totalPages: number;
  currentPage: number;
  zoom: number;
  annotations: Annotation[];
  annotationMode: string | null;
  cropMode: boolean;
  textStyle: TextStyle;
  drawStyle: DrawStyle;
  shapeStyle: ShapeStyle;
  pendingImage: PickedImage | null;
  onImagePlaced: () => void;
  smartFillActive: boolean;
  fillFields: FillField[];
  pageHeights: Record<number, number>;
  fillValues: Record<string, string | boolean>;
  onFillChange: (id: string, v: string | boolean) => void;
  onPageChange: (page: number) => void;
  onZoomChange: (zoom: number) => void;
  onAddAnnotation: (annotation: Annotation) => void;
  onRemoveAnnotation: (id: string) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>) => void;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onCropPage: (pageIndex: number, rect: PdfRect) => void;
  onSaveSelectionAsPdf: (pageIndex: number, rect: PdfRect) => void;
  onExitCropMode: () => void;
}

const PdfViewer: React.FC<PdfViewerProps> = ({
  pdfDoc, totalPages, currentPage, zoom,
  annotations, annotationMode, cropMode, textStyle, drawStyle, shapeStyle,
  pendingImage, onImagePlaced,
  smartFillActive, fillFields, pageHeights, fillValues, onFillChange,
  onPageChange, onZoomChange, onAddAnnotation, onRemoveAnnotation, onUpdateAnnotation,
  selectedAnnotationId, onSelectAnnotation,
  onCropPage, onSaveSelectionAsPdf, onExitCropMode,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderTasks = useRef<Map<number, RenderTask>>(new Map());
  const renderedKey = useRef<Map<number, string>>(new Map());
  /** Key of the render currently in flight for a page (set before any await). */
  const inFlightKey = useRef<Map<number, string>>(new Map());
  /** Bumped on every render request so stale async work can bail out. */
  const renderGeneration = useRef<Map<number, number>>(new Map());
  const scrollingFromClick = useRef(false);
  const scrollDrivenPage = useRef(false);

  const renderPage = useCallback(async (pageNum: number) => {
    if (!pdfDoc) return;
    const wrapper = pageRefs.current.get(pageNum);
    if (!wrapper) return;

    const dpr = window.devicePixelRatio || 1;
    const key = `${pageNum}-${zoom}-${dpr}`;
    if (renderedKey.current.get(pageNum) === key) return;

    // Identical render already running — pdf.js would throw "Cannot use the
    // same canvas during multiple render() operations".
    if (inFlightKey.current.get(pageNum) === key) return;

    const generation = (renderGeneration.current.get(pageNum) || 0) + 1;
    renderGeneration.current.set(pageNum, generation);
    const isStale = () => renderGeneration.current.get(pageNum) !== generation;
    inFlightKey.current.set(pageNum, key);

    const prev = renderTasks.current.get(pageNum);
    if (prev) { prev.cancel(); renderTasks.current.delete(pageNum); }

    try {
      const page = await pdfDoc.getPage(pageNum);
      if (isStale()) return;
      const viewport = page.getViewport({ scale: zoom });
      const w = Math.floor(viewport.width);
      const h = Math.floor(viewport.height);

      wrapper.style.width = `${w}px`;
      wrapper.style.height = `${h}px`;

      const canvas = wrapper.querySelector('canvas') as HTMLCanvasElement;
      if (!canvas) return;
      // pdf.js text layer positions its spans against this variable.
      wrapper.style.setProperty('--scale-factor', String(zoom));
      const ctx = canvas.getContext('2d')!;

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      const transform: [number, number, number, number, number, number] | null =
        dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;

      if (isStale()) return;
      const task = page.render({ canvasContext: ctx, viewport, transform: transform as any });
      renderTasks.current.set(pageNum, task);
      await task.promise;
      renderTasks.current.delete(pageNum);
      if (isStale()) return;

      const textLayerDiv = wrapper.querySelector('.textLayer') as HTMLDivElement;
      if (textLayerDiv) {
        textLayerDiv.innerHTML = '';
        textLayerDiv.style.width = `${w}px`;
        textLayerDiv.style.height = `${h}px`;

        const textContent = await page.getTextContent();
        const textRenderTask = renderTextLayer({
          textContentSource: textContent,
          container: textLayerDiv,
          viewport,
          textDivs: [],
        } as any);
        await textRenderTask.promise;
      }

      renderedKey.current.set(pageNum, key);
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error(`Render error page ${pageNum}:`, err);
      }
      renderTasks.current.delete(pageNum);
    } finally {
      if (inFlightKey.current.get(pageNum) === key) inFlightKey.current.delete(pageNum);
    }
  }, [pdfDoc, zoom]);

  useEffect(() => {
    if (!pdfDoc) return;
    renderTasks.current.forEach((t) => t.cancel());
    renderTasks.current.clear();
    renderedKey.current.clear();

    for (let i = currentPage - 2; i <= currentPage + 2; i++) {
      if (i >= 1 && i <= totalPages) renderPage(i);
    }
  }, [pdfDoc, zoom]);

  useEffect(() => {
    if (!pdfDoc) return;
    if (scrollDrivenPage.current) {
      scrollDrivenPage.current = false;
      for (let i = currentPage - 2; i <= currentPage + 2; i++) {
        if (i >= 1 && i <= totalPages) renderPage(i);
      }
      return;
    }
    const container = containerRef.current;
    const el = pageRefs.current.get(currentPage);
    if (!container || !el) return;

    scrollingFromClick.current = true;

    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const relTop = elRect.top - containerRect.top + container.scrollTop;
    const target = Math.max(0, relTop - (container.clientHeight - elRect.height) / 2);

    container.scrollTo({ top: target, behavior: 'smooth' });

    for (let i = currentPage - 2; i <= currentPage + 2; i++) {
      if (i >= 1 && i <= totalPages) renderPage(i);
    }

    let done = false;
    const clear = () => {
      if (done) return;
      done = true;
      scrollingFromClick.current = false;
      container.removeEventListener('scrollend', clear);
    };
    container.addEventListener('scrollend', clear, { once: true });
    const fallback = window.setTimeout(clear, 2500);
    return () => {
      window.clearTimeout(fallback);
      container.removeEventListener('scrollend', clear);
    };
  }, [currentPage]);

  const handleScroll = useCallback(() => {
    if (scrollingFromClick.current || !pdfDoc) return;
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const viewportCenter = containerRect.top + container.clientHeight / 2;

    for (let i = 1; i <= totalPages; i++) {
      const el = pageRefs.current.get(i);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (viewportCenter >= rect.top && viewportCenter < rect.bottom) {
        if (i !== currentPage) {
          scrollDrivenPage.current = true;
          onPageChange(i);
        }
        for (let j = i - 2; j <= i + 2; j++) {
          if (j >= 1 && j <= totalPages) renderPage(j);
        }
        break;
      }
    }
  }, [totalPages, currentPage, onPageChange, renderPage, pdfDoc]);

  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.15 : 0.15;
      onZoomChange(Math.max(0.25, Math.min(5, zoomRef.current + delta)));
    };
    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [pdfDoc, onZoomChange]);

  if (!pdfDoc) {
    return (
      <div className="flex-1 flex items-center justify-center bg-canvas">
        <div className="text-center">
          <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="mx-auto mb-4 text-slate-400">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
          </svg>
          <p className="text-slate-300 text-lg mb-2">אין קובץ פתוח</p>
          <p className="text-slate-400 text-sm">לחץ על &quot;פתח&quot; או גרור קובץ PDF לכאן</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-auto bg-canvas py-6"
      onScroll={handleScroll}
    >
      <div className="flex flex-col items-center gap-4 pb-8">
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
          <div
            key={pageNum}
            id={`pdf-page-${pageNum}`}
            className={`pdf-page-wrapper ${annotationMode || cropMode ? 'annotating' : ''}`}
            ref={(el) => {
              if (el) pageRefs.current.set(pageNum, el);
              else pageRefs.current.delete(pageNum);
            }}
          >
            <canvas />
            <div className="textLayer" />
            {!cropMode && (
              <AnnotationLayer
                annotations={annotations}
                pageIndex={pageNum - 1}
                scale={zoom}
                mode={annotationMode}
                textStyle={textStyle}
                drawStyle={drawStyle}
                shapeStyle={shapeStyle}
                pendingImage={pendingImage}
                onImagePlaced={onImagePlaced}
                onAdd={onAddAnnotation}
                onRemove={onRemoveAnnotation}
                onUpdate={onUpdateAnnotation}
                selectedAnnotationId={selectedAnnotationId}
                onSelectAnnotation={onSelectAnnotation}
              />
            )}
            {cropMode && pdfDoc && (
              <CropOverlay
                pdfDoc={pdfDoc}
                pageIndex={pageNum - 1}
                scale={zoom}
                onCropPage={onCropPage}
                onSaveSelection={onSaveSelectionAsPdf}
                onCancel={onExitCropMode}
              />
            )}
            {smartFillActive && pageHeights[pageNum - 1] !== undefined && (
              <SmartFillLayer
                fields={fillFields}
                pageIndex={pageNum - 1}
                pageHeight={pageHeights[pageNum - 1]}
                scale={zoom}
                values={fillValues}
                onChange={onFillChange}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default PdfViewer;
