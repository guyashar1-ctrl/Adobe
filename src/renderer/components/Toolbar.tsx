import React, { useState, useRef, useEffect } from 'react';
import {
  FolderOpen, Save, GitMerge, Scissors, RotateCw, RotateCcw, Trash2,
  Type, Highlighter, Square, Circle, PenLine,
  ZoomIn, ZoomOut, ChevronRight, ChevronLeft, ChevronDown, FileText,
  Undo2, Redo2, Wand2, Bold, Check, X, FlipVertical, Crop, ImagePlus,
} from 'lucide-react';

export interface TextStyle {
  fontFamily: 'sans' | 'serif' | 'mono';
  fontSize: number;
  color: string;
  fontWeight: 'regular' | 'bold';
}

export interface DrawStyle {
  color: string;
  thickness: number;
}

export interface ShapeStyle {
  strokeColor: string;
  fillColor: string | null;
}

interface ToolbarProps {
  fileName: string;
  totalPages: number;
  currentPage: number;
  zoom: number;
  hasDocument: boolean;
  hasSelection: boolean;
  selectedCount: number;
  annotationMode: string | null;
  cropMode: boolean;
  smartFillActive: boolean;
  canUndo: boolean;
  canRedo: boolean;
  textStyle: TextStyle;
  drawStyle: DrawStyle;
  shapeStyle: ShapeStyle;
  hasSelectedTextAnnotation: boolean;
  hasSelectedShapeAnnotation: boolean;
  onTextStyleChange: (style: TextStyle) => void;
  onDrawStyleChange: (style: DrawStyle) => void;
  onShapeStyleChange: (style: ShapeStyle) => void;
  onOpen: () => void;
  onOpenMerge: () => void;
  onOpenSplit: () => void;
  onRotate: (angle: 90 | 180 | 270) => void;
  onRotateAll: (angle: 90 | 180 | 270) => void;
  onDelete: () => void;
  onSave: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetAnnotationMode: (mode: string | null) => void;
  onInsertImage: () => void;
  onToggleCropMode: () => void;
  onToggleSmartFill: () => void;
  onPageChange: (page: number) => void;
  onUndo: () => void;
  onRedo: () => void;
}

const COLOR_SWATCHES = [
  '#ffffff', '#000000', '#6b7280', '#e60000', '#f97316', '#f59e0b',
  '#facc15', '#22c55e', '#047857', '#06b6d4', '#0d66d0', '#1e3a8a',
  '#7c3aed', '#db2777',
];

const Toolbar: React.FC<ToolbarProps> = ({
  fileName, totalPages, currentPage, zoom,
  hasDocument, hasSelection, selectedCount, annotationMode, cropMode, smartFillActive,
  canUndo, canRedo,
  textStyle, drawStyle, shapeStyle, hasSelectedTextAnnotation, hasSelectedShapeAnnotation,
  onTextStyleChange, onDrawStyleChange, onShapeStyleChange,
  onOpen, onOpenMerge, onOpenSplit, onRotate, onRotateAll, onDelete, onSave,
  onZoomIn, onZoomOut, onSetAnnotationMode, onInsertImage, onToggleCropMode, onToggleSmartFill,
  onPageChange, onUndo, onRedo,
}) => {
  const showTextStyleBar = annotationMode === 'text' || hasSelectedTextAnnotation;
  const showMarkStyleBar = annotationMode === 'checkmark' || annotationMode === 'xmark';
  const showDrawStyleBar = annotationMode === 'draw';
  const showShapeStyleBar =
    annotationMode === 'rectangle' || annotationMode === 'circle' || hasSelectedShapeAnnotation;

  const [rotateMenuOpen, setRotateMenuOpen] = useState(false);
  const rotateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rotateMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (rotateMenuRef.current && !rotateMenuRef.current.contains(e.target as Node)) {
        setRotateMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [rotateMenuOpen]);

  const runRotate = (target: 'selected' | 'all', angle: 90 | 180 | 270) => {
    setRotateMenuOpen(false);
    if (target === 'selected') onRotate(angle);
    else onRotateAll(angle);
  };

  return (
    <>
      {/* ===== Title bar ===== */}
      <div className="titlebar">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-acrobat-500 to-acrobat-700 flex items-center justify-center shadow-sm shrink-0">
            <FileText size={15} className="text-white" strokeWidth={2} />
          </div>
          <span className="font-semibold text-slate-800 shrink-0">Adobe for desktop</span>
        </div>

        <div className="flex items-center gap-2 text-slate-600 flex-1 justify-center min-w-0">
          {fileName ? (
            <>
              <FileText size={14} className="text-acrobat-600 shrink-0" />
              <span className="truncate max-w-[500px] font-medium">{fileName}</span>
            </>
          ) : (
            <span className="text-slate-400">ללא קובץ פתוח</span>
          )}
        </div>

        <div className="flex items-center gap-0.5 flex-1 justify-end">
          <button className="icon-btn" onClick={onUndo} disabled={!canUndo} title="בטל (Ctrl+Z)">
            <Undo2 size={16} />
          </button>
          <button className="icon-btn" onClick={onRedo} disabled={!canRedo} title="חזור (Ctrl+Y)">
            <Redo2 size={16} />
          </button>
        </div>
      </div>

      {/* ===== Ribbon ===== */}
      <div className="ribbon">
        <div className="ribbon-group">
          <button className="ribbon-btn" onClick={onOpen} title="פתח (Ctrl+O)">
            <FolderOpen className="icon" />
            <span className="label">פתח</span>
          </button>
          <button className="ribbon-btn" onClick={onSave} disabled={!hasDocument} title="שמור (Ctrl+S)">
            <Save className="icon" />
            <span className="label">שמור</span>
          </button>
        </div>

        <div className="ribbon-group">
          <button className="ribbon-btn" onClick={onOpenMerge} title="מיזוג קבצי PDF">
            <GitMerge className="icon" />
            <span className="label">מיזוג</span>
          </button>
          <button className="ribbon-btn" onClick={onOpenSplit} disabled={!hasDocument} title="פיצול PDF">
            <Scissors className="icon" />
            <span className="label">פיצול</span>
          </button>
          <div className="relative" ref={rotateMenuRef}>
            <button
              className={`ribbon-btn ${rotateMenuOpen ? 'active' : ''}`}
              onClick={() => setRotateMenuOpen((o) => !o)}
              disabled={!hasDocument}
              title="סיבוב עמודים"
            >
              <RotateCw className="icon" />
              <span className="label flex items-center gap-0.5">
                סיבוב
                <ChevronDown size={10} className="opacity-70" />
              </span>
            </button>
            {rotateMenuOpen && (
              <div className="absolute top-full mt-1 right-0 bg-white rounded-md border border-slate-200 shadow-pop py-1 z-50 min-w-[230px] text-sm">
                <div className="px-3 pt-1.5 pb-1 text-[11px] text-slate-500 font-semibold uppercase tracking-wide">
                  עמודים נבחרים {hasSelection ? `(${selectedCount})` : ''}
                </div>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  onClick={() => runRotate('selected', 90)}
                  disabled={!hasSelection}
                >
                  <RotateCw size={14} className="text-slate-500" />
                  <span>סובב 90° ימינה</span>
                </button>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  onClick={() => runRotate('selected', 180)}
                  disabled={!hasSelection}
                >
                  <FlipVertical size={14} className="text-slate-500" />
                  <span>סובב 180° (הפוך)</span>
                </button>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  onClick={() => runRotate('selected', 270)}
                  disabled={!hasSelection}
                >
                  <RotateCcw size={14} className="text-slate-500" />
                  <span>סובב 90° שמאלה</span>
                </button>

                <div className="border-t border-slate-200 my-1" />

                <div className="px-3 pt-1.5 pb-1 text-[11px] text-slate-500 font-semibold uppercase tracking-wide">
                  כל העמודים ({totalPages})
                </div>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  onClick={() => runRotate('all', 90)}
                >
                  <RotateCw size={14} className="text-acrobat-600" />
                  <span>סובב את כולם 90° ימינה</span>
                </button>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  onClick={() => runRotate('all', 180)}
                >
                  <FlipVertical size={14} className="text-acrobat-600" />
                  <span>סובב את כולם 180°</span>
                </button>
                <button
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  onClick={() => runRotate('all', 270)}
                >
                  <RotateCcw size={14} className="text-acrobat-600" />
                  <span>סובב את כולם 90° שמאלה</span>
                </button>
              </div>
            )}
          </div>
          <button className="ribbon-btn" onClick={onDelete} disabled={!hasDocument || !hasSelection} title="מחק (בחר עמודים תחילה)">
            <Trash2 className="icon" />
            <span className="label">מחיקה</span>
          </button>
        </div>

        <div className="ribbon-group">
          <button
            className={`ribbon-btn ${annotationMode === 'text' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'text' ? null : 'text')}
            disabled={!hasDocument}
            title="הוסף טקסט"
          >
            <Type className="icon" />
            <span className="label">טקסט</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'draw' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'draw' ? null : 'draw')}
            disabled={!hasDocument}
            title="ציור/חתימה חופשית"
          >
            <PenLine className="icon" />
            <span className="label">חתימה</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'checkmark' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'checkmark' ? null : 'checkmark')}
            disabled={!hasDocument}
            title="הוסף סימן V"
          >
            <Check className="icon" />
            <span className="label">V</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'xmark' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'xmark' ? null : 'xmark')}
            disabled={!hasDocument}
            title="הוסף סימן X"
          >
            <X className="icon" />
            <span className="label">X</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'highlight' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'highlight' ? null : 'highlight')}
            disabled={!hasDocument}
            title="סמן בצהוב"
          >
            <Highlighter className="icon" />
            <span className="label">הדגשה</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'rectangle' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'rectangle' ? null : 'rectangle')}
            disabled={!hasDocument}
            title="צייר מלבן"
          >
            <Square className="icon" />
            <span className="label">מלבן</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'circle' ? 'active' : ''}`}
            onClick={() => onSetAnnotationMode(annotationMode === 'circle' ? null : 'circle')}
            disabled={!hasDocument}
            title="צייר עיגול"
          >
            <Circle className="icon" />
            <span className="label">עיגול</span>
          </button>
          <button
            className={`ribbon-btn ${annotationMode === 'image' ? 'active' : ''}`}
            onClick={() => (annotationMode === 'image' ? onSetAnnotationMode(null) : onInsertImage())}
            disabled={!hasDocument}
            title="הוסף תמונה (PNG / JPG / WEBP / GIF / BMP)"
          >
            <ImagePlus className="icon" />
            <span className="label">תמונה</span>
          </button>
          <button
            className={`ribbon-btn ${cropMode ? 'active' : ''}`}
            onClick={onToggleCropMode}
            disabled={!hasDocument}
            title="חתוך עמוד / שמור אזור כ-PDF"
          >
            <Crop className="icon" />
            <span className="label">חיתוך</span>
          </button>
        </div>

        <div className="ribbon-group">
          <button
            className={`ribbon-btn ${smartFillActive ? 'active' : ''}`}
            onClick={onToggleSmartFill}
            disabled={!hasDocument}
            title="זיהוי חכם של קווי מילוי, מלבנים ותיבות סימון"
          >
            <Wand2 className="icon" />
            <span className="label">מילוי חכם</span>
          </button>
        </div>

        <div className="flex items-center gap-3 ms-auto px-2 h-full">
          {hasDocument && (
            <div className="flex items-center gap-1 text-sm text-slate-700">
              <button
                className="icon-btn"
                onClick={() => onPageChange(currentPage - 1)}
                disabled={currentPage <= 1}
                title="עמוד קודם"
              >
                <ChevronRight size={16} />
              </button>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={currentPage}
                onChange={(e) => onPageChange(parseInt(e.target.value) || 1)}
                className="num-input"
              />
              <span className="text-slate-500 tabular-nums">/ {totalPages}</span>
              <button
                className="icon-btn"
                onClick={() => onPageChange(currentPage + 1)}
                disabled={currentPage >= totalPages}
                title="עמוד הבא"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 border-inline-start border-slate-200 ps-3">
            <button className="icon-btn" onClick={onZoomOut} disabled={!hasDocument} title="הקטנה">
              <ZoomOut size={16} />
            </button>
            <span className="text-sm text-slate-700 min-w-[3rem] text-center tabular-nums font-medium">
              {Math.round(zoom * 100)}%
            </span>
            <button className="icon-btn" onClick={onZoomIn} disabled={!hasDocument} title="הגדלה">
              <ZoomIn size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* ===== Text style bar ===== */}
      {showTextStyleBar && (
        <div className="style-bar">
          <label className="style-label">פונט</label>
          <select
            className="style-select"
            value={textStyle.fontFamily}
            onChange={(e) => onTextStyleChange({ ...textStyle, fontFamily: e.target.value as TextStyle['fontFamily'] })}
          >
            <option value="sans">Sans (Helvetica)</option>
            <option value="serif">Serif (Times)</option>
            <option value="mono">Mono (Courier)</option>
          </select>

          <label className="style-label">גודל</label>
          <select
            className="style-select"
            value={textStyle.fontSize}
            onChange={(e) => onTextStyleChange({ ...textStyle, fontSize: parseInt(e.target.value) })}
          >
            {[10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <button
            className={`icon-btn ${textStyle.fontWeight === 'bold' ? 'active' : ''}`}
            onClick={() => onTextStyleChange({
              ...textStyle,
              fontWeight: textStyle.fontWeight === 'bold' ? 'regular' : 'bold',
            })}
            title="מודגש"
          >
            <Bold size={14} />
          </button>

          <label className="style-label">צבע</label>
          <div className="flex items-center gap-1">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                className={`swatch ${textStyle.color === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onTextStyleChange({ ...textStyle, color: c })}
                title={c}
              />
            ))}
            <input
              type="color"
              value={textStyle.color}
              onChange={(e) => onTextStyleChange({ ...textStyle, color: e.target.value })}
              className="swatch-input"
              title="בחר צבע מותאם"
            />
          </div>
        </div>
      )}

      {/* ===== V/X style bar ===== */}
      {showMarkStyleBar && (
        <div className="style-bar">
          <label className="style-label">צבע</label>
          <div className="flex items-center gap-1">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                className={`swatch ${textStyle.color === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onTextStyleChange({ ...textStyle, color: c })}
                title={c}
              />
            ))}
            <input
              type="color"
              value={textStyle.color}
              onChange={(e) => onTextStyleChange({ ...textStyle, color: e.target.value })}
              className="swatch-input"
              title="בחר צבע מותאם"
            />
          </div>
        </div>
      )}

      {/* ===== Shape (rect/circle) style bar ===== */}
      {showShapeStyleBar && (
        <div className="style-bar">
          <label className="style-label">צבע מתאר</label>
          <div className="flex items-center gap-1">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                className={`swatch ${shapeStyle.strokeColor === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onShapeStyleChange({ ...shapeStyle, strokeColor: c })}
                title={c}
              />
            ))}
            <input
              type="color"
              value={shapeStyle.strokeColor}
              onChange={(e) => onShapeStyleChange({ ...shapeStyle, strokeColor: e.target.value })}
              className="swatch-input"
              title="בחר צבע מתאר מותאם"
            />
          </div>

          <div className="w-px h-5 bg-slate-200 mx-1" />

          <label className="style-label">מילוי</label>
          <button
            className={`px-2 py-1 rounded text-xs font-medium ${shapeStyle.fillColor === null ? 'bg-slate-200 text-slate-700' : 'bg-white text-slate-500 border border-slate-200'}`}
            onClick={() => onShapeStyleChange({ ...shapeStyle, fillColor: null })}
            title="ללא מילוי"
          >
            ללא
          </button>
          <button
            className={`px-2 py-1 rounded text-xs font-medium ${shapeStyle.fillColor !== null ? 'bg-slate-200 text-slate-700' : 'bg-white text-slate-500 border border-slate-200'}`}
            onClick={() =>
              onShapeStyleChange({
                ...shapeStyle,
                fillColor: shapeStyle.fillColor ?? shapeStyle.strokeColor,
              })
            }
            title="עם מילוי"
          >
            עם
          </button>

          {shapeStyle.fillColor !== null && (
            <>
              <label className="style-label">צבע מילוי</label>
              <div className="flex items-center gap-1">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${shapeStyle.fillColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => onShapeStyleChange({ ...shapeStyle, fillColor: c })}
                    title={c}
                  />
                ))}
                <input
                  type="color"
                  value={shapeStyle.fillColor || '#ffffff'}
                  onChange={(e) => onShapeStyleChange({ ...shapeStyle, fillColor: e.target.value })}
                  className="swatch-input"
                  title="בחר צבע מילוי מותאם"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* ===== Draw style bar ===== */}
      {showDrawStyleBar && (
        <div className="style-bar">
          <label className="style-label">עובי</label>
          <select
            className="style-select"
            value={drawStyle.thickness}
            onChange={(e) => onDrawStyleChange({ ...drawStyle, thickness: parseFloat(e.target.value) })}
          >
            {[1, 1.5, 2, 3, 4, 6, 8].map((t) => (
              <option key={t} value={t}>{t}px</option>
            ))}
          </select>

          <label className="style-label">צבע</label>
          <div className="flex items-center gap-1">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                className={`swatch ${drawStyle.color === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onDrawStyleChange({ ...drawStyle, color: c })}
                title={c}
              />
            ))}
            <input
              type="color"
              value={drawStyle.color}
              onChange={(e) => onDrawStyleChange({ ...drawStyle, color: e.target.value })}
              className="swatch-input"
              title="בחר צבע מותאם"
            />
          </div>
        </div>
      )}
    </>
  );
};

export default Toolbar;
