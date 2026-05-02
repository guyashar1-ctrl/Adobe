import React, { useRef, useEffect } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, RotateCw, Trash2 } from 'lucide-react';

interface PageThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  displayIndex: number;
  isSelected: boolean;
  isCurrent: boolean;
  variant: 'list' | 'grid';
  onClick: () => void;
  onSelect: () => void;
  onRotateOne?: () => void;
  onDeleteOne?: () => void;
}

const TARGET_W = { grid: 130, list: 170 };

const PageThumbnail: React.FC<PageThumbnailProps> = ({
  pdfDoc, pageNumber, displayIndex, isSelected, isCurrent, variant,
  onClick, onSelect, onRotateOne, onDeleteOne,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        // Get native viewport at scale 1, compute scale to fit TARGET_W
        const v1 = page.getViewport({ scale: 1 });
        const target = TARGET_W[variant];
        const scale = target / v1.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = canvas.getContext('2d')!;
        const transform: any = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;
        await page.render({ canvasContext: ctx, viewport, transform }).promise;
      } catch (e: any) {
        if (e?.name !== 'RenderingCancelledException') console.warn('thumbnail render', e);
      }
    })();
    return () => { cancelled = true; };
  }, [pdfDoc, pageNumber, variant]);

  return (
    <div
      className={`thumb-card group ${isCurrent ? 'current' : ''} ${isSelected ? 'selected' : ''}`}
      onClick={onClick}
    >
      {/* Selection checkbox (top-right in RTL) */}
      <div
        className="absolute top-1.5 right-1.5 z-10"
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
      >
        <div className={`w-5 h-5 rounded-[4px] border flex items-center justify-center transition-all shadow-sm
          ${isSelected
            ? 'bg-acrobat-600 border-acrobat-600'
            : 'border-slate-400 bg-white/85 opacity-0 group-hover:opacity-100'}`}>
          {isSelected && <Check size={12} strokeWidth={3} className="text-white" />}
        </div>
      </div>

      {/* Hover mini-toolbar (top-left in RTL) */}
      {(onRotateOne || onDeleteOne) && (
        <div className="absolute top-1.5 left-1.5 z-10 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
             onClick={(e) => e.stopPropagation()}>
          {onRotateOne && (
            <button
              className="w-6 h-6 rounded bg-white/95 border border-slate-200 hover:border-select-500 hover:text-select-600 flex items-center justify-center text-slate-600 shadow-sm"
              onClick={onRotateOne}
              title="סובב 90°"
            >
              <RotateCw size={12} />
            </button>
          )}
          {onDeleteOne && (
            <button
              className="w-6 h-6 rounded bg-white/95 border border-slate-200 hover:bg-acrobat-600 hover:border-acrobat-600 hover:text-white flex items-center justify-center text-slate-600 shadow-sm"
              onClick={onDeleteOne}
              title="מחק דף זה"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      )}

      <canvas ref={canvasRef} />

      <div className="text-center text-[11px] text-slate-500 mt-1.5 tabular-nums font-medium">
        {displayIndex}
      </div>
    </div>
  );
};

export default PageThumbnail;
