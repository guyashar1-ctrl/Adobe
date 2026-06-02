import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Crop, Save, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfRect } from '../utils/cropPdf';

interface CropOverlayProps {
  pdfDoc: PDFDocumentProxy;
  pageIndex: number;        // 0-based
  scale: number;
  /** Called with the rect in the PDF page's user space (unrotated). */
  onCropPage: (pageIndex: number, rect: PdfRect) => void;
  onSaveSelection: (pageIndex: number, rect: PdfRect) => void;
  onCancel: () => void;
}

type HandlePos = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const HANDLES: HandlePos[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

interface ScreenRect {
  x: number;       // CSS pixels relative to layer top-left
  y: number;
  width: number;
  height: number;
}

const CropOverlay: React.FC<CropOverlayProps> = ({
  pdfDoc, pageIndex, scale, onCropPage, onSaveSelection, onCancel,
}) => {
  const layerRef = useRef<HTMLDivElement>(null);

  // Selection state. Coordinates are in CSS pixels relative to the page wrapper
  // (i.e. after scale). We convert to PDF user-space only when invoking the
  // action handlers — keeps mouse math simple and lets us re-use these values
  // for the visual overlay regardless of zoom.
  const [draftRect, setDraftRect] = useState<ScreenRect | null>(null);

  // Drawing (initial drag) state
  const [drawing, setDrawing] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);

  // Resizing (after release) state
  const [resizing, setResizing] = useState<{
    handle: HandlePos;
    origX: number; origY: number; origW: number; origH: number;
    mouseStartX: number; mouseStartY: number;
  } | null>(null);

  // Moving state
  const [moving, setMoving] = useState<{ offsetX: number; offsetY: number } | null>(null);

  const [unrotatedSize, setUnrotatedSize] = useState<{ width: number; height: number } | null>(null);

  // Resolve the unrotated viewport once per page so we know how large the
  // page is in unrotated CSS pixels (= the layer's full dimensions).
  // This is the same viewport pdfjs uses to render — gives us the canvas size.
  const pdfPageRef = useRef<any>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const page = await pdfDoc.getPage(pageIndex + 1);
      if (cancelled) return;
      pdfPageRef.current = page;
      const vp = page.getViewport({ scale: 1 });
      setUnrotatedSize({ width: vp.width, height: vp.height });
    })();
    return () => { cancelled = true; };
  }, [pdfDoc, pageIndex]);

  // Convert a screen-space rect to PDF user-space rect (origin bottom-left,
  // unrotated). Uses pdfjs's viewport.convertToPdfPoint so rotation is handled
  // transparently for the caller.
  const screenRectToPdf = useCallback((screen: ScreenRect): PdfRect | null => {
    const page = pdfPageRef.current;
    if (!page) return null;
    const vp = page.getViewport({ scale });
    const a = vp.convertToPdfPoint(screen.x, screen.y);
    const b = vp.convertToPdfPoint(screen.x + screen.width, screen.y + screen.height);
    const x = Math.min(a[0], b[0]);
    const y = Math.min(a[1], b[1]);
    const w = Math.abs(b[0] - a[0]);
    const h = Math.abs(b[1] - a[1]);
    return { x, y, width: w, height: h };
  }, [scale]);

  const getMousePos = useCallback((e: React.MouseEvent | MouseEvent) => {
    const rect = layerRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  // -------- start drawing on empty area --------
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (draftRect) return; // already drawn — clicks on background do nothing
    e.preventDefault();
    e.stopPropagation();
    const p = getMousePos(e);
    setDragStart(p);
    setDrawing(true);
    setDraftRect({ x: p.x, y: p.y, width: 0, height: 0 });
  }, [draftRect, getMousePos]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!drawing || !dragStart) return;
    const p = getMousePos(e);
    setDraftRect({
      x: Math.min(dragStart.x, p.x),
      y: Math.min(dragStart.y, p.y),
      width: Math.abs(p.x - dragStart.x),
      height: Math.abs(p.y - dragStart.y),
    });
  }, [drawing, dragStart, getMousePos]);

  const handleMouseUp = useCallback(() => {
    setDrawing(false);
    setDragStart(null);
    setDraftRect((r) => {
      // Discard rect if it ended up too small (< 8 px in either dim).
      if (r && (r.width < 8 || r.height < 8)) return null;
      return r;
    });
  }, []);

  // -------- global move/resize handlers --------
  useEffect(() => {
    if (!moving && !resizing) return;
    const onMove = (e: MouseEvent) => {
      if (!draftRect) return;
      const layer = layerRef.current;
      if (!layer) return;
      const layerRect = layer.getBoundingClientRect();
      const px = e.clientX - layerRect.left;
      const py = e.clientY - layerRect.top;

      if (moving) {
        const nx = Math.max(0, Math.min(layerRect.width - draftRect.width, px - moving.offsetX));
        const ny = Math.max(0, Math.min(layerRect.height - draftRect.height, py - moving.offsetY));
        setDraftRect({ ...draftRect, x: nx, y: ny });
      }
      if (resizing) {
        const dx = (e.clientX - resizing.mouseStartX);
        const dy = (e.clientY - resizing.mouseStartY);
        let { origX: nx, origY: ny, origW: nw, origH: nh } = resizing;
        const MIN = 8;
        if (resizing.handle.includes('e')) nw = Math.max(MIN, resizing.origW + dx);
        if (resizing.handle.includes('w')) { nw = Math.max(MIN, resizing.origW - dx); nx = resizing.origX + (resizing.origW - nw); }
        if (resizing.handle.includes('s')) nh = Math.max(MIN, resizing.origH + dy);
        if (resizing.handle.includes('n')) { nh = Math.max(MIN, resizing.origH - dy); ny = resizing.origY + (resizing.origH - nh); }
        // Clamp to layer
        nx = Math.max(0, nx);
        ny = Math.max(0, ny);
        nw = Math.min(nw, layerRect.width - nx);
        nh = Math.min(nh, layerRect.height - ny);
        setDraftRect({ x: nx, y: ny, width: nw, height: nh });
      }
    };
    const onUp = () => { setMoving(null); setResizing(null); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [moving, resizing, draftRect]);

  // -------- keyboard --------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (draftRect) setDraftRect(null);
        else onCancel();
      }
      if (e.key === 'Enter' && draftRect) {
        e.preventDefault();
        const pdfRect = screenRectToPdf(draftRect);
        if (pdfRect) onCropPage(pageIndex, pdfRect);
      }
      // Arrow keys nudge the rect
      if (draftRect && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        setDraftRect((r) => r ? { ...r, x: Math.max(0, r.x + dx), y: Math.max(0, r.y + dy) } : r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draftRect, screenRectToPdf, onCancel, onCropPage, pageIndex]);

  // -------- action handlers --------
  const handleCropPage = useCallback(() => {
    if (!draftRect) return;
    const pdfRect = screenRectToPdf(draftRect);
    if (!pdfRect) return;
    onCropPage(pageIndex, pdfRect);
  }, [draftRect, screenRectToPdf, onCropPage, pageIndex]);

  const handleSaveAs = useCallback(() => {
    if (!draftRect) return;
    const pdfRect = screenRectToPdf(draftRect);
    if (!pdfRect) return;
    onSaveSelection(pageIndex, pdfRect);
  }, [draftRect, screenRectToPdf, onSaveSelection, pageIndex]);

  // Action menu position — appears just below the selection
  const menuPos = useMemo(() => {
    if (!draftRect || !layerRef.current) return null;
    const layerRect = layerRef.current.getBoundingClientRect();
    const menuW = 280;
    const menuH = 44;
    // Centered under the selection; flip above if it would overflow page bottom
    const below = draftRect.y + draftRect.height + 8;
    const above = draftRect.y - menuH - 8;
    const fitsBelow = below + menuH < layerRect.height;
    const y = fitsBelow ? below : Math.max(8, above);
    const x = Math.max(8, Math.min(layerRect.width - menuW - 8, draftRect.x + draftRect.width / 2 - menuW / 2));
    return { x, y };
  }, [draftRect]);

  return (
    <div
      ref={layerRef}
      style={{
        position: 'absolute', inset: 0,
        cursor: draftRect ? 'default' : 'crosshair',
        // Tints unselected area; the "hole" inside the rect uses box-shadow trick.
        background: 'transparent',
        zIndex: 25,
        userSelect: 'none',
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => { if (drawing) handleMouseUp(); }}
    >
      {/* Dim overlay outside the selection. We use a single div with box-shadow
          to render a giant solid color and the selection rect as the "hole". */}
      {draftRect && (
        <div
          style={{
            position: 'absolute',
            left: draftRect.x,
            top: draftRect.y,
            width: draftRect.width,
            height: draftRect.height,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.42)',
            border: '2px solid #1473e6',
            borderRadius: 2,
            cursor: moving ? 'grabbing' : 'move',
            pointerEvents: 'auto',
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const p = getMousePos(e);
            setMoving({ offsetX: p.x - draftRect.x, offsetY: p.y - draftRect.y });
          }}
        >
          {/* 8 resize handles */}
          {HANDLES.map((h) => {
            const w = draftRect.width;
            const ht = draftRect.height;
            const mid = { x: w / 2, y: ht / 2 };
            const pos: Record<HandlePos, { left: number; top: number }> = {
              nw: { left: 0, top: 0 }, n: { left: mid.x, top: 0 }, ne: { left: w, top: 0 },
              e: { left: w, top: mid.y }, se: { left: w, top: ht }, s: { left: mid.x, top: ht },
              sw: { left: 0, top: ht }, w: { left: 0, top: mid.y },
            };
            const cursor: Record<HandlePos, string> = {
              nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize',
              se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize',
            };
            return (
              <div
                key={h}
                style={{
                  position: 'absolute',
                  left: pos[h].left - 5,
                  top: pos[h].top - 5,
                  width: 10, height: 10,
                  background: 'white',
                  border: '2px solid #1473e6',
                  borderRadius: 2,
                  cursor: cursor[h],
                  zIndex: 30,
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setResizing({
                    handle: h,
                    origX: draftRect.x, origY: draftRect.y,
                    origW: draftRect.width, origH: draftRect.height,
                    mouseStartX: e.clientX, mouseStartY: e.clientY,
                  });
                }}
              />
            );
          })}

          {/* Size badge (top-right corner inside rect) */}
          {(draftRect.width > 70 && draftRect.height > 24) && (
            <div
              style={{
                position: 'absolute',
                top: 4, right: 4,
                background: 'rgba(0,0,0,0.6)', color: 'white',
                fontSize: 11, fontVariantNumeric: 'tabular-nums',
                padding: '2px 6px', borderRadius: 3,
                pointerEvents: 'none', userSelect: 'none',
              }}
            >
              {Math.round(draftRect.width)} × {Math.round(draftRect.height)} px
            </div>
          )}
        </div>
      )}

      {/* Floating action menu under the selection */}
      {draftRect && menuPos && (
        <div
          style={{
            position: 'absolute',
            left: menuPos.x, top: menuPos.y,
            width: 280, height: 44,
            background: 'white',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.25), 0 0 0 1px rgba(15,23,42,0.08)',
            display: 'flex', alignItems: 'center', gap: 4,
            padding: '4px 6px',
            zIndex: 40,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleCropPage}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 10px', borderRadius: 5,
              background: '#1473e6', color: 'white', border: 'none',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
            title="חתוך את העמוד לאזור שנבחר (Enter, הפיך עם Ctrl+Z)"
          >
            <Crop size={14} />
            Crop Page
          </button>
          <button
            type="button"
            onClick={handleSaveAs}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 10px', borderRadius: 5,
              background: '#f1f5f9', color: '#0f172a', border: 'none',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
            title="שמור את האזור הנבחר כקובץ PDF חדש"
          >
            <Save size={14} />
            Save as PDF
          </button>
          <div style={{ flex: 1 }} />
          <button
            type="button"
            onClick={() => setDraftRect(null)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, borderRadius: 5,
              background: 'transparent', color: '#475569', border: 'none',
              cursor: 'pointer',
            }}
            title="ביטול בחירה (Esc)"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
};

export default CropOverlay;
