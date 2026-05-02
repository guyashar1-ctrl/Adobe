import React, { useState, useCallback } from 'react';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { PDFDocument } from 'pdf-lib';
import {
  X, Plus, FileText, GripVertical, GitMerge,
} from 'lucide-react';

interface MergeFile {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  range: string; // e.g. "1-5" or "" for all
}

interface Props {
  open: boolean;
  currentFile?: { name: string; bytes: Uint8Array } | null;
  onClose: () => void;
  onMerge: (orderedBuffers: Uint8Array[]) => void;
}

function parseRange(text: string, max: number): number[] | null {
  if (!text.trim()) return null; // all pages
  const indices: number[] = [];
  for (const part of text.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      const s = Math.max(1, parseInt(m[1]));
      const e = Math.min(max, parseInt(m[2]));
      if (s > e) return null;
      for (let i = s; i <= e; i++) indices.push(i - 1);
    } else {
      const n = parseInt(trimmed);
      if (isNaN(n) || n < 1 || n > max) return null;
      indices.push(n - 1);
    }
  }
  return indices.length > 0 ? indices : null;
}

const SortableRow: React.FC<{
  file: MergeFile;
  index: number;
  onRemove: () => void;
  onChangeRange: (v: string) => void;
}> = ({ file, index, onRemove, onChangeRange }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: file.id });

  const rangeValid = !file.range.trim() || parseRange(file.range, file.pageCount) !== null;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="flex items-center gap-2 p-2 bg-white border border-surface-200 rounded-md"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-surface-400 hover:text-surface-700 px-1"
        title="גרור לשינוי סדר"
      >
        <GripVertical size={16} />
      </button>

      <span className="text-xs text-surface-500 w-5 tabular-nums">{index + 1}</span>

      <div className="w-8 h-10 bg-acrobat-50 border border-acrobat-200 rounded flex items-center justify-center shrink-0">
        <FileText size={16} className="text-acrobat-600" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="text-sm text-surface-800 truncate" title={file.name}>{file.name}</div>
        <div className="text-xs text-surface-500">{file.pageCount} עמודים</div>
      </div>

      <div className="flex items-center gap-1">
        <input
          type="text"
          value={file.range}
          onChange={(e) => onChangeRange(e.target.value)}
          placeholder="הכל"
          dir="ltr"
          className={`w-24 bg-white border rounded px-2 py-1 text-xs text-surface-800 text-center
            focus:outline-none ${rangeValid ? 'border-surface-300 focus:border-select-500' : 'border-acrobat-500'}`}
          title="טווח עמודים (לדוגמה 1-3,5). ריק = כל הדפים"
        />
      </div>

      <button
        className="icon-btn w-7 h-7 hover:bg-acrobat-50 hover:text-acrobat-600"
        onClick={onRemove}
        title="הסר"
      >
        <X size={14} />
      </button>
    </div>
  );
};

const MergeDialog: React.FC<Props> = ({ open, currentFile, onClose, onMerge }) => {
  const [files, setFiles] = useState<MergeFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Seed with the current file when the dialog opens
  React.useEffect(() => {
    if (!open) return;
    setErr(null);
    (async () => {
      if (currentFile && files.length === 0) {
        try {
          const doc = await PDFDocument.load(currentFile.bytes);
          setFiles([{
            id: `cur-${Date.now()}`,
            name: currentFile.name || 'current.pdf',
            bytes: currentFile.bytes,
            pageCount: doc.getPageCount(),
            range: '',
          }]);
        } catch { /* ignore */ }
      }
    })();
  }, [open, currentFile]);

  const addFiles = useCallback(async () => {
    const selected = await window.electronAPI.openMultipleFiles();
    if (!selected || selected.length === 0) return;
    setLoading(true);
    try {
      const added: MergeFile[] = [];
      for (const f of selected) {
        const bytes = new Uint8Array(f.data);
        const doc = await PDFDocument.load(bytes);
        const name = f.filePath.split(/[/\\]/).pop() || 'file.pdf';
        added.push({
          id: `f-${Date.now()}-${Math.random()}`,
          name,
          bytes,
          pageCount: doc.getPageCount(),
          range: '',
        });
      }
      setFiles((prev) => [...prev, ...added]);
    } catch (e: any) {
      setErr(`שגיאה בטעינה: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setFiles((items) => {
      const oldIdx = items.findIndex((i) => i.id === active.id);
      const newIdx = items.findIndex((i) => i.id === over.id);
      return arrayMove(items, oldIdx, newIdx);
    });
  };

  const confirmMerge = async () => {
    setErr(null);
    if (files.length < 2) {
      setErr('צריך לפחות 2 קבצים למיזוג');
      return;
    }
    setLoading(true);
    try {
      const buffers: Uint8Array[] = [];
      for (const f of files) {
        const indices = parseRange(f.range, f.pageCount);
        if (f.range.trim() && !indices) {
          setErr(`טווח לא חוקי בקובץ "${f.name}"`);
          setLoading(false);
          return;
        }
        if (!indices) {
          buffers.push(f.bytes);
        } else {
          // Extract the sub-range as a new PDF
          const source = await PDFDocument.load(f.bytes);
          const out = await PDFDocument.create();
          const pages = await out.copyPages(source, indices);
          pages.forEach((p) => out.addPage(p));
          const sub = await out.save();
          buffers.push(new Uint8Array(sub));
        }
      }
      onMerge(buffers);
      handleClose();
    } catch (e: any) {
      setErr(`שגיאה: ${e.message}`);
      setLoading(false);
    }
  };

  const handleClose = () => {
    setFiles([]);
    setErr(null);
    setLoading(false);
    onClose();
  };

  if (!open) return null;

  const totalPages = files.reduce((sum, f) => {
    const idx = parseRange(f.range, f.pageCount);
    return sum + (idx ? idx.length : f.pageCount);
  }, 0);

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '720px' }}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <GitMerge size={20} className="text-acrobat-600" />
            <h3 className="text-lg font-semibold text-surface-800">מיזוג קבצי PDF</h3>
          </div>
          <button className="icon-btn" onClick={handleClose}><X size={18} /></button>
        </div>

        <div className="modal-body">
          <p className="text-sm text-surface-600 mb-3">
            גרור קבצים לשינוי סדר. ניתן לבחור טווח עמודים פר קובץ (למשל "1-3,5") או להשאיר ריק לכל הדפים.
          </p>

          {files.length === 0 ? (
            <div className="border-2 border-dashed border-surface-300 rounded-lg p-10 text-center">
              <FileText size={36} className="text-surface-300 mx-auto mb-2" />
              <p className="text-surface-500 text-sm mb-3">לא נוספו קבצים עדיין</p>
              <button className="btn-secondary" onClick={addFiles} disabled={loading}>
                <Plus size={16} /> הוסף קבצים
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={files.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                  {files.map((f, i) => (
                    <SortableRow
                      key={f.id}
                      file={f}
                      index={i}
                      onRemove={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
                      onChangeRange={(v) => setFiles((prev) =>
                        prev.map((x) => x.id === f.id ? { ...x, range: v } : x))}
                    />
                  ))}
                </SortableContext>
              </DndContext>

              <button className="btn-secondary w-full justify-center mt-2" onClick={addFiles} disabled={loading}>
                <Plus size={16} /> הוסף קבצים נוספים
              </button>
            </div>
          )}

          {err && (
            <div className="mt-3 p-2 rounded bg-acrobat-50 border border-acrobat-200 text-acrobat-700 text-sm">
              {err}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <div className="text-xs text-surface-500 mr-auto">
            {files.length > 0 && <>סה"כ: {files.length} קבצים, {totalPages} עמודים</>}
          </div>
          <button className="btn-secondary" onClick={handleClose} disabled={loading}>ביטול</button>
          <button className="btn-primary" onClick={confirmMerge} disabled={loading || files.length < 2}>
            <GitMerge size={16} />
            {loading ? 'ממזג...' : 'מזג'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MergeDialog;
