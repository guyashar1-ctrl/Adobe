import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { Annotation } from '../../shared/types';
import type { TextStyle, DrawStyle, ShapeStyle } from './Toolbar';
import type { PickedImage } from '../utils/images';

interface AnnotationLayerProps {
  annotations: Annotation[];
  pageIndex: number;
  scale: number;
  mode: string | null;
  textStyle: TextStyle;
  drawStyle: DrawStyle;
  shapeStyle: ShapeStyle;
  /** Image waiting to be placed on the page (image mode only). */
  pendingImage: PickedImage | null;
  selectedAnnotationId: string | null;
  onAdd: (annotation: Annotation) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Annotation>) => void;
  onSelectAnnotation: (id: string | null) => void;
  onImagePlaced: () => void;
}

/** Default width (page units) for an image dropped with a single click. */
const DEFAULT_IMAGE_WIDTH = 240;

const HEBREW_RE = /[\u0590-\u05FF]/;

const FONT_STACK: Record<TextStyle['fontFamily'], string> = {
  sans: "'Noto Sans Hebrew', 'Inter', 'Segoe UI', Arial, sans-serif",
  serif: "'Noto Sans Hebrew', 'Times New Roman', Georgia, serif",
  mono: "'Noto Sans Hebrew', 'Courier New', 'Consolas', monospace",
};

type HandlePos = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLES: HandlePos[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function handleCursor(h: HandlePos): string {
  const map: Record<HandlePos, string> = {
    nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize',
    se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize',
  };
  return map[h];
}

function handlePosition(h: HandlePos, w: number, ht: number): { left: number; top: number } {
  const mid = { x: w / 2, y: ht / 2 };
  const map: Record<HandlePos, { left: number; top: number }> = {
    nw: { left: 0, top: 0 }, n: { left: mid.x, top: 0 }, ne: { left: w, top: 0 },
    e: { left: w, top: mid.y }, se: { left: w, top: ht }, s: { left: mid.x, top: ht },
    sw: { left: 0, top: ht }, w: { left: 0, top: mid.y },
  };
  return map[h];
}

function genId(): string {
  return `ann_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  annotations, pageIndex, scale, mode, textStyle, drawStyle, shapeStyle,
  pendingImage, selectedAnnotationId, onAdd, onRemove, onUpdate, onSelectAnnotation,
  onImagePlaced,
}) => {
  const layerRef = useRef<HTMLDivElement>(null);

  // Drawing shapes/freehand
  const [drawing, setDrawing] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [currentPos, setCurrentPos] = useState({ x: 0, y: 0 });
  const [freehand, setFreehand] = useState<{ x: number; y: number }[] | null>(null);

  // Text box creation (drag to create)
  const [textDragging, setTextDragging] = useState(false);
  const [textStart, setTextStart] = useState({ x: 0, y: 0 });
  const [textEnd, setTextEnd] = useState({ x: 0, y: 0 });

  // Selection (selectedId is controlled by parent via selectedAnnotationId)
  const selectedId = selectedAnnotationId;
  const setSelectedId = onSelectAnnotation;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  // Anchor point for auto-sizing text (the exact click position)
  const anchorRef = useRef<{ x: number; y: number } | null>(null);
  const measureCanvas = useRef<HTMLCanvasElement | null>(null);

  // Moving
  const [moveDrag, setMoveDrag] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);

  // Resizing
  const [resizeDrag, setResizeDrag] = useState<{
    id: string; handle: HandlePos;
    origX: number; origY: number; origW: number; origH: number;
    mouseStartX: number; mouseStartY: number;
    keepAspect: boolean;
  } | null>(null);

  const active = !!mode;

  const getPos = useCallback((e: React.MouseEvent | MouseEvent) => {
    const rect = layerRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / scale,
      y: (e.clientY - rect.top) / scale,
    };
  }, [scale]);

  // --- Measure text and auto-resize annotation ---
  const measureAndResize = useCallback((text: string, annId: string) => {
    const ann = annotations.find((a) => a.id === annId);
    if (!ann || !anchorRef.current) return;

    if (!measureCanvas.current) {
      measureCanvas.current = document.createElement('canvas');
    }
    const ctx = measureCanvas.current.getContext('2d')!;
    const fontSize = ann.fontSize || 14;
    const weight = ann.fontWeight === 'bold' ? 'bold' : 'normal';
    const family = FONT_STACK[ann.fontFamily || 'sans'];
    ctx.font = `${weight} ${fontSize}px ${family}`;

    const lines = text.split('\n');
    const padding = 12; // 4px padding each side + buffer
    let maxLineWidth = 0;
    for (const line of lines) {
      const w = ctx.measureText(line || ' ').width;
      if (w > maxLineWidth) maxLineWidth = w;
    }

    const newWidth = Math.max(60, maxLineWidth + padding);
    const lineHeight = fontSize * 1.3;
    const newHeight = Math.max(fontSize * 1.5, lines.length * lineHeight + 8);

    const isRtl = HEBREW_RE.test(text);
    const anchor = anchorRef.current;

    if (isRtl) {
      // Hebrew: anchor is right edge, grow left
      const newX = anchor.x - newWidth;
      onUpdate(annId, { x: newX, width: newWidth, height: newHeight });
    } else {
      // English: anchor is left edge, grow right
      onUpdate(annId, { x: anchor.x, width: newWidth, height: newHeight });
    }
  }, [annotations, onUpdate]);

  // --- Commit text editing ---
  const commitEdit = useCallback(() => {
    if (!editingId) return;
    const trimmed = editText.trim();
    if (trimmed) {
      onUpdate(editingId, { content: trimmed });
    } else {
      onRemove(editingId);
    }
    setEditingId(null);
    setEditText('');
  }, [editingId, editText, onUpdate, onRemove]);

  // --- Mouse down ---
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    // If clicking on an annotation element, don't handle here (handled by annotation click)
    if ((e.target as HTMLElement).closest('[data-ann-id]')) return;

    // Click on empty space — deselect
    if (selectedId && !mode) {
      if (editingId) commitEdit();
      setSelectedId(null);
      setEditingId(null);
      return;
    }

    if (!mode) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = getPos(e);

    if (mode === 'text') {
      // If currently editing, commit first
      if (editingId) {
        commitEdit();
        setSelectedId(null);
        return;
      }
      // Start dragging to create text box
      setTextDragging(true);
      setTextStart(pos);
      setTextEnd(pos);
      return;
    }

    if (mode === 'checkmark' || mode === 'xmark') {
      const size = 16;
      const color = textStyle.color || (mode === 'checkmark' ? '#1473e6' : '#e60000');
      const id = genId();
      onAdd({
        id,
        type: mode as 'checkmark' | 'xmark',
        pageIndex,
        x: pos.x - size * 0.5,
        y: pos.y - size * 0.5,
        width: size,
        height: size,
        color,
      });
      setSelectedId(id);
      return;
    }

    if (mode === 'draw') {
      setFreehand([pos]);
      setDrawing(true);
      return;
    }

    setDrawing(true);
    setStartPos(pos);
    setCurrentPos(pos);
  }, [mode, getPos, selectedId, editingId, commitEdit, textStyle.fontSize, pageIndex, onAdd]);

  // --- Mouse move ---
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (textDragging) {
      setTextEnd(getPos(e));
      return;
    }
    if (!drawing) return;
    const pos = getPos(e);
    if (mode === 'draw') {
      setFreehand((prev) => (prev ? [...prev, pos] : [pos]));
      return;
    }
    setCurrentPos(pos);
  }, [drawing, textDragging, mode, getPos]);

  // --- Mouse up ---
  const handleMouseUp = useCallback(() => {
    // Text box creation
    if (textDragging) {
      setTextDragging(false);
      let width = Math.abs(textEnd.x - textStart.x);
      let height = Math.abs(textEnd.y - textStart.y);
      const wasDragged = width >= 10 || height >= 10;

      // Click position is the anchor point
      const clickX = textStart.x;
      const clickY = Math.min(textStart.y, textEnd.y);

      if (wasDragged) {
        // User dragged — use the dragged area
        const x = Math.min(textStart.x, textEnd.x);
        width = Math.max(width, 60);
        height = Math.max(height, textStyle.fontSize * 1.5);
        anchorRef.current = { x: clickX, y: clickY };
        const id = genId();
        onAdd({
          id, type: 'text', pageIndex,
          x, y: clickY, width, height,
          content: '', color: textStyle.color,
          fontSize: textStyle.fontSize, fontFamily: textStyle.fontFamily,
          fontWeight: textStyle.fontWeight,
        });
        setSelectedId(id);
        setEditingId(id);
        setEditText('');
      } else {
        // Just a click — create minimal auto-sizing box at click point
        const minW = 60;
        const minH = textStyle.fontSize * 1.5;
        anchorRef.current = { x: clickX, y: clickY };
        const id = genId();
        onAdd({
          id, type: 'text', pageIndex,
          x: clickX, y: clickY, width: minW, height: minH,
          content: '', color: textStyle.color,
          fontSize: textStyle.fontSize, fontFamily: textStyle.fontFamily,
          fontWeight: textStyle.fontWeight,
        });
        setSelectedId(id);
        setEditingId(id);
        setEditText('');
      }
      return;
    }

    if (!drawing || !mode) return;
    setDrawing(false);

    // Image placement: a click drops it at its natural aspect ratio,
    // a drag fits it inside the dragged box (aspect ratio preserved).
    if (mode === 'image') {
      if (!pendingImage) return;
      const aspect = pendingImage.width / pendingImage.height || 1;
      const dragW = Math.abs(currentPos.x - startPos.x);
      const dragH = Math.abs(currentPos.y - startPos.y);
      let x: number;
      let y: number;
      let width: number;
      let height: number;

      if (dragW < 10 || dragH < 10) {
        width = DEFAULT_IMAGE_WIDTH;
        height = width / aspect;
        x = startPos.x - width / 2;
        y = startPos.y - height / 2;
      } else {
        // Fit inside the drawn box without distorting the picture
        width = Math.min(dragW, dragH * aspect);
        height = width / aspect;
        x = Math.min(startPos.x, currentPos.x);
        y = Math.min(startPos.y, currentPos.y);
      }

      const id = genId();
      onAdd({
        id, type: 'image', pageIndex,
        x: Math.max(0, x), y: Math.max(0, y), width, height,
        color: '#000000',
        imageData: pendingImage.dataUrl,
        imageFormat: pendingImage.format,
      });
      setSelectedId(id);
      onImagePlaced();
      return;
    }

    if (mode === 'draw') {
      const pts = freehand || [];
      setFreehand(null);
      if (pts.length < 2) return;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      const normalized = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));
      onAdd({
        id: genId(), type: 'draw', pageIndex,
        x: minX, y: minY,
        width: Math.max(maxX - minX, 1), height: Math.max(maxY - minY, 1),
        points: normalized, color: drawStyle.color, thickness: drawStyle.thickness,
      });
      return;
    }

    const x = Math.min(startPos.x, currentPos.x);
    const y = Math.min(startPos.y, currentPos.y);
    const width = Math.abs(currentPos.x - startPos.x);
    const height = Math.abs(currentPos.y - startPos.y);
    if (width < 5 && height < 5) return;

    const colors: Record<string, string> = {
      highlight: '#fbbf24', rectangle: '#1473e6', circle: '#e60000', line: '#10b981',
    };
    const useShapeStyle = mode === 'rectangle' || mode === 'circle';
    onAdd({
      id: genId(), type: mode as Annotation['type'], pageIndex,
      x, y, width, height,
      color: useShapeStyle ? shapeStyle.strokeColor : (colors[mode] || '#1473e6'),
      ...(useShapeStyle ? { fillColor: shapeStyle.fillColor } : {}),
    });
  }, [textDragging, textStart, textEnd, drawing, mode, startPos, currentPos, freehand, pageIndex, onAdd, drawStyle, textStyle, shapeStyle, pendingImage, onImagePlaced]);

  // --- Global move/resize handlers ---
  useEffect(() => {
    if (!moveDrag && !resizeDrag) return;

    const onMove = (e: MouseEvent) => {
      const pos = getPos(e);

      if (moveDrag) {
        onUpdate(moveDrag.id, {
          x: pos.x - moveDrag.offsetX,
          y: pos.y - moveDrag.offsetY,
        });
      }

      if (resizeDrag) {
        const dx = (e.clientX - resizeDrag.mouseStartX) / scale;
        const dy = (e.clientY - resizeDrag.mouseStartY) / scale;
        const h = resizeDrag.handle;
        let { origX: nx, origY: ny, origW: nw, origH: nh } = resizeDrag;

        const minSize = 8;
        const isCorner = h.length === 2;

        if (resizeDrag.keepAspect && isCorner) {
          // Images resize from the corners without distortion
          const aspect = resizeDrag.origW / resizeDrag.origH || 1;
          nw = Math.max(minSize, h.includes('e') ? resizeDrag.origW + dx : resizeDrag.origW - dx);
          nh = Math.max(minSize, nw / aspect);
          nw = nh * aspect;
          nx = h.includes('w') ? resizeDrag.origX + (resizeDrag.origW - nw) : resizeDrag.origX;
          ny = h.includes('n') ? resizeDrag.origY + (resizeDrag.origH - nh) : resizeDrag.origY;
        } else {
          if (h.includes('e')) nw = Math.max(minSize, resizeDrag.origW + dx);
          if (h.includes('w')) { nw = Math.max(minSize, resizeDrag.origW - dx); nx = resizeDrag.origX + (resizeDrag.origW - nw); }
          if (h.includes('s')) nh = Math.max(minSize, resizeDrag.origH + dy);
          if (h.includes('n')) { nh = Math.max(minSize, resizeDrag.origH - dy); ny = resizeDrag.origY + (resizeDrag.origH - nh); }
        }

        onUpdate(resizeDrag.id, { x: nx, y: ny, width: nw, height: nh });
      }
    };

    const onUp = () => {
      setMoveDrag(null);
      setResizeDrag(null);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [moveDrag, resizeDrag, getPos, scale, onUpdate]);

  // --- Annotation click handler ---
  const handleAnnMouseDown = useCallback((e: React.MouseEvent, ann: Annotation) => {
    e.preventDefault();
    e.stopPropagation();

    if (editingId && editingId !== ann.id) {
      commitEdit();
    }

    if (selectedId === ann.id) {
      // Already selected — start moving
      const pos = getPos(e);
      setMoveDrag({ id: ann.id, offsetX: pos.x - ann.x, offsetY: pos.y - ann.y });
      return;
    }

    // Select
    setSelectedId(ann.id);
    setEditingId(null);
  }, [selectedId, editingId, getPos, commitEdit]);

  const handleAnnDoubleClick = useCallback((e: React.MouseEvent, ann: Annotation) => {
    e.preventDefault();
    e.stopPropagation();

    if (ann.type === 'text') {
      // Enter edit mode — set anchor based on text direction
      const isRtl = HEBREW_RE.test(ann.content || '');
      anchorRef.current = { x: isRtl ? ann.x + ann.width : ann.x, y: ann.y };
      setSelectedId(ann.id);
      setEditingId(ann.id);
      setEditText(ann.content || '');
    } else if (ann.type === 'image') {
      // Images are not deleted by a stray double-click — use Delete instead
      setSelectedId(ann.id);
    } else {
      // Non-text: delete on double-click
      onRemove(ann.id);
      setSelectedId(null);
    }
  }, [onRemove]);

  const handleResizeStart = useCallback((e: React.MouseEvent, ann: Annotation, handle: HandlePos) => {
    e.preventDefault();
    e.stopPropagation();
    setResizeDrag({
      id: ann.id, handle,
      origX: ann.x, origY: ann.y, origW: ann.width, origH: ann.height,
      mouseStartX: e.clientX, mouseStartY: e.clientY,
      keepAspect: ann.type === 'image',
    });
  }, []);

  // --- Keyboard for selected annotation ---
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (editingId) {
        if (e.key === 'Escape') {
          e.preventDefault();
          commitEdit();
          setEditingId(null);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onRemove(selectedId);
        setSelectedId(null);
      }
      if (e.key === 'Escape') {
        setSelectedId(null);
      }
      if (e.key === 'Enter' && annotations.find((a) => a.id === selectedId)?.type === 'text') {
        e.preventDefault();
        const ann = annotations.find((a) => a.id === selectedId);
        if (ann) {
          setEditingId(ann.id);
          setEditText(ann.content || '');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, editingId, annotations, onRemove, commitEdit]);

  // --- Render ---
  const pageAnnotations = annotations.filter((a) => a.pageIndex === pageIndex);

  const previewRect = drawing && mode !== 'draw' ? {
    x: Math.min(startPos.x, currentPos.x) * scale,
    y: Math.min(startPos.y, currentPos.y) * scale,
    width: Math.abs(currentPos.x - startPos.x) * scale,
    height: Math.abs(currentPos.y - startPos.y) * scale,
  } : null;

  const textPreviewRect = textDragging ? {
    x: Math.min(textStart.x, textEnd.x) * scale,
    y: Math.min(textStart.y, textEnd.y) * scale,
    width: Math.abs(textEnd.x - textStart.x) * scale,
    height: Math.abs(textEnd.y - textStart.y) * scale,
  } : null;

  // Ghost preview while placing an image — mirrors the sizing rules in handleMouseUp
  const imagePreview = (() => {
    if (!drawing || mode !== 'image' || !pendingImage) return null;
    const aspect = pendingImage.width / pendingImage.height || 1;
    const dragW = Math.abs(currentPos.x - startPos.x);
    const dragH = Math.abs(currentPos.y - startPos.y);
    if (dragW < 10 || dragH < 10) {
      const width = DEFAULT_IMAGE_WIDTH;
      const height = width / aspect;
      return {
        src: pendingImage.dataUrl,
        x: (startPos.x - width / 2) * scale,
        y: (startPos.y - height / 2) * scale,
        width: width * scale,
        height: height * scale,
      };
    }
    const width = Math.min(dragW, dragH * aspect);
    return {
      src: pendingImage.dataUrl,
      x: Math.min(startPos.x, currentPos.x) * scale,
      y: Math.min(startPos.y, currentPos.y) * scale,
      width: width * scale,
      height: (width / aspect) * scale,
    };
  })();

  const freehandPathPreview = freehand && freehand.length > 1
    ? freehand.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x * scale},${p.y * scale}`).join(' ')
    : null;

  const renderHandles = (ann: Annotation) => {
    if (selectedId !== ann.id || editingId === ann.id) return null;
    const w = ann.width * scale;
    const h = ann.height * scale;
    return HANDLES.map((hp) => {
      const pos = handlePosition(hp, w, h);
      return (
        <div
          key={hp}
          style={{
            position: 'absolute',
            left: pos.left - 4,
            top: pos.top - 4,
            width: 8,
            height: 8,
            background: 'white',
            border: '2px solid #1473e6',
            borderRadius: 1,
            cursor: handleCursor(hp),
            zIndex: 30,
          }}
          onMouseDown={(e) => handleResizeStart(e, ann, hp)}
        />
      );
    });
  };

  return (
    <div
      ref={layerRef}
      className={`annotation-layer ${active ? '' : 'inactive'}`}
      style={{
        cursor: mode === 'text' ? 'text' : mode ? 'crosshair' : 'default',
        pointerEvents: active || selectedId ? 'auto' : 'none',
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        if (drawing) handleMouseUp();
        if (textDragging) handleMouseUp();
      }}
    >
      {pageAnnotations.map((ann) => {
        const isSelected = selectedId === ann.id;
        const isEditing = editingId === ann.id;
        const style: React.CSSProperties = {
          position: 'absolute',
          left: ann.x * scale,
          top: ann.y * scale,
          width: ann.width * scale,
          height: ann.height * scale,
        };

        switch (ann.type) {
          case 'text': {
            const fontSize = (ann.fontSize || 14) * scale;
            const fontFamily = FONT_STACK[ann.fontFamily || 'sans'];
            const fontWeight = ann.fontWeight === 'bold' ? 700 : 400;
            const isRtl = HEBREW_RE.test(ann.content || editText || '');

            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  border: isSelected
                    ? '2px solid #1473e6'
                    : '1px solid transparent',
                  borderRadius: 2,
                  boxSizing: 'border-box',
                  cursor: isEditing ? 'text' : isSelected ? 'move' : 'pointer',
                  background: isEditing ? 'rgba(255,255,255,0.95)' : 'transparent',
                  zIndex: isSelected ? 20 : 10,
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
              >
                {isEditing ? (
                  <textarea
                    value={editText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditText(val);
                      measureAndResize(val, ann.id);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onBlur={() => commitEdit()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(); }
                      if (e.key === 'Escape') { e.preventDefault(); commitEdit(); }
                      e.stopPropagation();
                    }}
                    autoFocus
                    style={{
                      width: '100%',
                      height: '100%',
                      border: 'none',
                      outline: 'none',
                      resize: 'none',
                      background: 'transparent',
                      color: ann.color,
                      fontSize,
                      fontFamily,
                      fontWeight,
                      lineHeight: 1.3,
                      direction: HEBREW_RE.test(editText) ? 'rtl' : 'ltr',
                      unicodeBidi: 'plaintext' as any,
                      padding: '2px 4px',
                      boxSizing: 'border-box',
                    }}
                    placeholder="הקלד טקסט..."
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      overflow: 'hidden',
                      color: ann.color,
                      fontSize,
                      fontFamily,
                      fontWeight,
                      lineHeight: 1.3,
                      direction: isRtl ? 'rtl' : 'ltr',
                      unicodeBidi: 'plaintext' as any,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      padding: '2px 4px',
                      boxSizing: 'border-box',
                    }}
                  >
                    {ann.content}
                  </div>
                )}
                {renderHandles(ann)}
              </div>
            );
          }
          case 'image':
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  cursor: isSelected ? 'move' : 'pointer',
                  border: isSelected ? '2px solid #1473e6' : '1px solid transparent',
                  boxSizing: 'border-box',
                  zIndex: isSelected ? 20 : 10,
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
                title="גרור להזזה · פינות לשינוי גודל · Delete למחיקה"
              >
                <img
                  src={ann.imageData}
                  alt=""
                  draggable={false}
                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'fill', pointerEvents: 'none' }}
                />
                {renderHandles(ann)}
              </div>
            );
          case 'highlight':
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  backgroundColor: ann.color,
                  opacity: 0.35,
                  mixBlendMode: 'multiply',
                  border: isSelected ? '2px solid #1473e6' : 'none',
                  cursor: isSelected ? 'move' : 'pointer',
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
                title="לחיצה כפולה למחיקה"
              >
                {renderHandles(ann)}
              </div>
            );
          case 'rectangle':
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  border: isSelected ? '2px solid #1473e6' : `2px solid ${ann.color}`,
                  backgroundColor: ann.fillColor || 'transparent',
                  borderRadius: 2,
                  cursor: isSelected ? 'move' : 'pointer',
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
                title="לחיצה כפולה למחיקה"
              >
                {renderHandles(ann)}
              </div>
            );
          case 'circle':
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  border: isSelected ? '2px solid #1473e6' : `2px solid ${ann.color}`,
                  backgroundColor: ann.fillColor || 'transparent',
                  borderRadius: '50%',
                  cursor: isSelected ? 'move' : 'pointer',
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
                title="לחיצה כפולה למחיקה"
              >
                {renderHandles(ann)}
              </div>
            );
          case 'line':
            return (
              <svg
                key={ann.id}
                data-ann-id={ann.id}
                style={{ ...style, overflow: 'visible', cursor: isSelected ? 'move' : 'pointer' }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
              >
                <title>לחיצה כפולה למחיקה</title>
                <line x1="0" y1="0" x2={ann.width * scale} y2={ann.height * scale}
                      stroke={ann.color} strokeWidth="2" />
                {isSelected && (
                  <line x1="0" y1="0" x2={ann.width * scale} y2={ann.height * scale}
                        stroke="#1473e6" strokeWidth="1" strokeDasharray="4" />
                )}
              </svg>
            );
          case 'draw': {
            const pts = ann.points || [];
            if (pts.length < 2) return null;
            const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x * scale},${p.y * scale}`).join(' ');
            return (
              <svg
                key={ann.id}
                data-ann-id={ann.id}
                style={{ ...style, overflow: 'visible', cursor: isSelected ? 'move' : 'pointer' }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
              >
                <title>לחיצה כפולה למחיקה</title>
                <path d={d} stroke={ann.color} strokeWidth={(ann.thickness || 2) * scale}
                      fill="none" strokeLinecap="round" strokeLinejoin="round" />
                {isSelected && (
                  <rect x="0" y="0" width={ann.width * scale} height={ann.height * scale}
                        fill="none" stroke="#1473e6" strokeWidth="1" strokeDasharray="4" />
                )}
              </svg>
            );
          }
          case 'checkmark': {
            const w = ann.width * scale;
            const h = ann.height * scale;
            const sw = Math.max(2, Math.min(w, h) * 0.12);
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  cursor: isSelected ? 'move' : 'pointer',
                  border: isSelected ? '2px solid #1473e6' : '1px solid transparent',
                  boxSizing: 'border-box',
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
              >
                <svg width={w} height={h} viewBox="0 0 100 100" style={{ display: 'block' }}>
                  <polyline
                    points="15,55 40,80 85,20"
                    fill="none"
                    stroke={ann.color}
                    strokeWidth={sw / scale * 8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {renderHandles(ann)}
              </div>
            );
          }
          case 'xmark': {
            const w = ann.width * scale;
            const h = ann.height * scale;
            const sw = Math.max(2, Math.min(w, h) * 0.12);
            return (
              <div
                key={ann.id}
                data-ann-id={ann.id}
                style={{
                  ...style,
                  cursor: isSelected ? 'move' : 'pointer',
                  border: isSelected ? '2px solid #1473e6' : '1px solid transparent',
                  boxSizing: 'border-box',
                }}
                onMouseDown={(e) => handleAnnMouseDown(e, ann)}
                onDoubleClick={(e) => handleAnnDoubleClick(e, ann)}
              >
                <svg width={w} height={h} viewBox="0 0 100 100" style={{ display: 'block' }}>
                  <line x1="18" y1="18" x2="82" y2="82" stroke={ann.color} strokeWidth={sw / scale * 8} strokeLinecap="round" />
                  <line x1="82" y1="18" x2="18" y2="82" stroke={ann.color} strokeWidth={sw / scale * 8} strokeLinecap="round" />
                </svg>
                {renderHandles(ann)}
              </div>
            );
          }
          default:
            return null;
        }
      })}

      {/* Image placement preview — ghost of the picture at its real aspect ratio */}
      {imagePreview && (
        <img
          src={imagePreview.src}
          alt=""
          draggable={false}
          style={{
            position: 'absolute',
            left: imagePreview.x, top: imagePreview.y,
            width: imagePreview.width, height: imagePreview.height,
            opacity: 0.55,
            outline: '2px dashed #1473e6',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Shape preview */}
      {previewRect && mode && mode !== 'image' && (
        <div
          style={{
            position: 'absolute',
            left: previewRect.x, top: previewRect.y,
            width: previewRect.width, height: previewRect.height,
            border: mode === 'highlight'
              ? 'none'
              : (mode === 'rectangle' || mode === 'circle')
                ? `2px dashed ${shapeStyle.strokeColor}`
                : '2px dashed #1473e6',
            backgroundColor: mode === 'highlight'
              ? 'rgba(251, 191, 36, 0.35)'
              : (mode === 'rectangle' || mode === 'circle')
                ? (shapeStyle.fillColor || 'transparent')
                : 'transparent',
            borderRadius: mode === 'circle' ? '50%' : '2px',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Text box creation preview */}
      {textPreviewRect && (
        <div
          style={{
            position: 'absolute',
            left: textPreviewRect.x, top: textPreviewRect.y,
            width: textPreviewRect.width, height: textPreviewRect.height,
            border: '2px dashed #1473e6',
            backgroundColor: 'rgba(20, 115, 230, 0.05)',
            borderRadius: 2,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Freehand preview */}
      {freehandPathPreview && (
        <svg style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
          <path d={freehandPathPreview} stroke={drawStyle.color}
                strokeWidth={drawStyle.thickness * scale} fill="none"
                strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
};

export default AnnotationLayer;
