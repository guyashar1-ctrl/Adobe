import React, { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, rectSortingStrategy, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { LayoutGrid, List, CheckSquare, Square } from 'lucide-react';
import PageThumbnail from './PageThumbnail';

interface SidebarProps {
  pdfDoc: PDFDocumentProxy | null;
  totalPages: number;
  currentPage: number;
  selectedPages: Set<number>;
  pageOrder: number[];
  onPageClick: (page: number) => void;
  onPageSelect: (pageIndex: number) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onReorder: (newOrder: number[]) => void;
  onRotateOne: (pageIndex: number) => void;
  onDeleteOne: (pageIndex: number) => void;
}

interface SortableThumbProps {
  id: string;
  pageIndex: number;
  displayIndex: number;
  pdfDoc: PDFDocumentProxy;
  isSelected: boolean;
  isCurrent: boolean;
  variant: 'list' | 'grid';
  onClick: () => void;
  onSelect: () => void;
  onRotateOne: () => void;
  onDeleteOne: () => void;
}

const SortableThumb: React.FC<SortableThumbProps> = ({
  id, pageIndex, displayIndex, pdfDoc, isSelected, isCurrent, variant,
  onClick, onSelect, onRotateOne, onDeleteOne,
}) => {
  const {
    attributes, listeners, setNodeRef, transform, transition, isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 100 : 'auto',
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="sortable-thumb">
      <PageThumbnail
        pdfDoc={pdfDoc}
        pageNumber={pageIndex + 1}
        displayIndex={displayIndex}
        isSelected={isSelected}
        isCurrent={isCurrent}
        variant={variant}
        onClick={onClick}
        onSelect={onSelect}
        onRotateOne={onRotateOne}
        onDeleteOne={onDeleteOne}
      />
    </div>
  );
};

const Sidebar: React.FC<SidebarProps> = ({
  pdfDoc, totalPages, currentPage, selectedPages, pageOrder,
  onPageClick, onPageSelect, onSelectAll, onClearSelection, onReorder,
  onRotateOne, onDeleteOne,
}) => {
  const [variant, setVariant] = useState<'list' | 'grid'>('grid');
  const [width, setWidth] = useState(280);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const resizing = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const sortableIds = useMemo(
    () => pageOrder.map((idx) => `page-${idx}`),
    [pageOrder]
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortableIds.indexOf(active.id as string);
    const newIndex = sortableIds.indexOf(over.id as string);
    if (oldIndex === -1 || newIndex === -1) return;
    const newOrder = arrayMove(pageOrder, oldIndex, newIndex);
    onReorder(newOrder);
  };

  // Resize handle (drag the left edge of the sidebar in RTL = left border)
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    resizing.current = true;
    document.body.style.cursor = 'ew-resize';
  }, []);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!resizing.current || !sidebarRef.current) return;
      const rect = sidebarRef.current.getBoundingClientRect();
      // Sidebar is on the left (RTL); its right edge is fixed, drag its left edge
      const newWidth = rect.right - e.clientX;
      setWidth(Math.max(200, Math.min(560, newWidth)));
    };
    const handleUp = () => {
      if (resizing.current) {
        resizing.current = false;
        document.body.style.cursor = '';
      }
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, []);

  if (!pdfDoc) return null;

  const allSelected = selectedPages.size === totalPages && totalPages > 0;

  return (
    <div
      ref={sidebarRef}
      className="relative bg-surface-50 border-l border-surface-200 flex flex-col overflow-hidden shrink-0"
      style={{ width: `${width}px` }}
    >
      {/* Resize handle on the left edge (RTL — panel on the left of viewer) */}
      <div
        className="absolute top-0 bottom-0 left-0 w-1 cursor-ew-resize hover:bg-select-500/30 z-20"
        onMouseDown={handleResizeStart}
      />

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-surface-200 bg-white">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-surface-700">עמודים</span>
          <span className="text-xs text-surface-500 tabular-nums">({totalPages})</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            className="icon-btn"
            onClick={allSelected ? onClearSelection : onSelectAll}
            title={allSelected ? 'נקה בחירה' : 'בחר הכל'}
          >
            {allSelected ? <CheckSquare size={16} className="text-acrobat-600" /> : <Square size={16} />}
          </button>
          <div className="w-px h-5 bg-surface-200" />
          <button
            className={`icon-btn ${variant === 'list' ? 'active' : ''}`}
            onClick={() => setVariant('list')}
            title="תצוגת רשימה"
          >
            <List size={16} />
          </button>
          <button
            className={`icon-btn ${variant === 'grid' ? 'active' : ''}`}
            onClick={() => setVariant('grid')}
            title="תצוגת רשת"
          >
            <LayoutGrid size={16} />
          </button>
        </div>
      </div>

      {/* Sortable thumbnails */}
      <div className="flex-1 overflow-y-auto p-2">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={sortableIds}
            strategy={variant === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}
          >
            <div className={variant === 'grid'
              ? 'grid grid-cols-2 gap-2'
              : 'flex flex-col gap-2'
            }>
              {pageOrder.map((pageIdx, i) => (
                <SortableThumb
                  key={`page-${pageIdx}`}
                  id={`page-${pageIdx}`}
                  pageIndex={pageIdx}
                  displayIndex={i + 1}
                  pdfDoc={pdfDoc}
                  isSelected={selectedPages.has(pageIdx)}
                  isCurrent={currentPage === pageIdx + 1}
                  variant={variant}
                  onClick={() => onPageClick(pageIdx + 1)}
                  onSelect={() => onPageSelect(pageIdx)}
                  onRotateOne={() => onRotateOne(pageIdx)}
                  onDeleteOne={() => onDeleteOne(pageIdx)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      {/* Selection indicator */}
      {selectedPages.size > 0 && (
        <div className="px-3 py-2 border-t border-surface-200 bg-acrobat-50 text-xs text-acrobat-700 flex items-center justify-between">
          <span>{selectedPages.size} עמודים נבחרו</span>
          <button className="text-acrobat-600 hover:underline" onClick={onClearSelection}>
            נקה
          </button>
        </div>
      )}
    </div>
  );
};

export default Sidebar;
