import React, { useState, useMemo } from 'react';
import { X, Scissors, FolderOpen } from 'lucide-react';

interface Props {
  open: boolean;
  totalPages: number;
  selectedPages: Set<number>;
  onClose: () => void;
  onSplit: (ranges: { start: number; end: number }[], outDir?: string) => void;
  onPickDir: () => Promise<string | null>;
}

type Mode = 'ranges' | 'everyN' | 'selected';

function parseRanges(text: string, maxPage: number): { start: number; end: number }[] | null {
  const ranges: { start: number; end: number }[] = [];
  for (const part of text.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      const s = parseInt(m[1]);
      const e = parseInt(m[2]);
      if (s < 1 || e > maxPage || s > e) return null;
      ranges.push({ start: s - 1, end: e - 1 });
    } else {
      const n = parseInt(trimmed);
      if (isNaN(n) || n < 1 || n > maxPage) return null;
      ranges.push({ start: n - 1, end: n - 1 });
    }
  }
  return ranges.length > 0 ? ranges : null;
}

const SplitDialog: React.FC<Props> = ({ open, totalPages, selectedPages, onClose, onSplit, onPickDir }) => {
  const [mode, setMode] = useState<Mode>('ranges');
  const [rangesText, setRangesText] = useState('');
  const [everyN, setEveryN] = useState(1);
  const [outDir, setOutDir] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Default range text when dialog opens
  React.useEffect(() => {
    if (open) {
      setRangesText(`1-${Math.ceil(totalPages / 2)}, ${Math.ceil(totalPages / 2) + 1}-${totalPages}`);
      setEveryN(1);
      setErr(null);
    }
  }, [open, totalPages]);

  const computedRanges = useMemo<{ start: number; end: number }[] | null>(() => {
    if (mode === 'ranges') {
      return parseRanges(rangesText, totalPages);
    }
    if (mode === 'everyN') {
      if (everyN < 1 || everyN > totalPages) return null;
      const out: { start: number; end: number }[] = [];
      for (let i = 0; i < totalPages; i += everyN) {
        out.push({ start: i, end: Math.min(i + everyN - 1, totalPages - 1) });
      }
      return out;
    }
    if (mode === 'selected') {
      if (selectedPages.size === 0) return null;
      return [...selectedPages].sort((a, b) => a - b).map((idx) => ({ start: idx, end: idx }));
    }
    return null;
  }, [mode, rangesText, everyN, totalPages, selectedPages]);

  const pickDir = async () => {
    const dir = await onPickDir();
    if (dir) setOutDir(dir);
  };

  const confirm = () => {
    setErr(null);
    if (!computedRanges || computedRanges.length === 0) {
      setErr('אין טווחים תקינים לפיצול');
      return;
    }
    onSplit(computedRanges, outDir ?? undefined);
    handleClose();
  };

  const handleClose = () => {
    setMode('ranges');
    setOutDir(null);
    setErr(null);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Scissors size={20} className="text-acrobat-600" />
            <h3 className="text-lg font-semibold text-surface-800">פיצול PDF</h3>
          </div>
          <button className="icon-btn" onClick={handleClose}><X size={18} /></button>
        </div>

        <div className="modal-body">
          {/* Mode selector */}
          <div className="flex gap-2 mb-5">
            <button
              className={`mode-pill flex-1 ${mode === 'ranges' ? 'active' : ''}`}
              onClick={() => setMode('ranges')}
            >
              לפי טווחים
            </button>
            <button
              className={`mode-pill flex-1 ${mode === 'everyN' ? 'active' : ''}`}
              onClick={() => setMode('everyN')}
            >
              כל N עמודים
            </button>
            <button
              className={`mode-pill flex-1 ${mode === 'selected' ? 'active' : ''}`}
              onClick={() => setMode('selected')}
              disabled={selectedPages.size === 0}
              title={selectedPages.size === 0 ? 'בחר עמודים בסרגל הצד' : ''}
            >
              לפי בחירה ({selectedPages.size})
            </button>
          </div>

          {/* Mode-specific input */}
          {mode === 'ranges' && (
            <>
              <label className="block text-sm text-surface-700 mb-1">
                טווחי עמודים (מופרדים בפסיק, למשל "1-3, 4-6, 7")
              </label>
              <input
                type="text"
                value={rangesText}
                onChange={(e) => setRangesText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') confirm(); }}
                className="input-field"
                dir="ltr"
                autoFocus
              />
              <p className="text-xs text-surface-500 mt-1">
                הפרד בפסיקים. כל טווח יישמר כקובץ נפרד. מספרי עמודים בין 1 ל-{totalPages}.
              </p>
            </>
          )}

          {mode === 'everyN' && (
            <>
              <label className="block text-sm text-surface-700 mb-1">פצל כל כמה עמודים?</label>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={everyN}
                onChange={(e) => setEveryN(parseInt(e.target.value) || 1)}
                className="input-field"
                dir="ltr"
              />
              <p className="text-xs text-surface-500 mt-1">
                מסמך של {totalPages} עמודים יחולק ל-{computedRanges?.length ?? 0} קבצים.
              </p>
            </>
          )}

          {mode === 'selected' && (
            <div className="p-3 bg-surface-50 rounded-md border border-surface-200 text-sm text-surface-700">
              כל עמוד מבין <strong>{selectedPages.size}</strong> הנבחרים יישמר כקובץ PDF נפרד.
            </div>
          )}

          {/* Preview */}
          <div className="mt-5 p-3 bg-surface-50 rounded-md border border-surface-200">
            <div className="text-xs text-surface-500 mb-2">תצוגה מקדימה של הקבצים שייווצרו:</div>
            {!computedRanges || computedRanges.length === 0 ? (
              <div className="text-sm text-surface-400">—</div>
            ) : (
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                {computedRanges.slice(0, 30).map((r, i) => (
                  <span key={i} className="chip" dir="ltr">
                    {r.start === r.end ? `page_${r.start + 1}` : `${r.start + 1}-${r.end + 1}`}
                  </span>
                ))}
                {computedRanges.length > 30 && (
                  <span className="chip text-surface-500">+{computedRanges.length - 30}</span>
                )}
              </div>
            )}
          </div>

          {/* Output folder */}
          <div className="mt-4 flex items-center gap-2">
            <button className="btn-secondary" onClick={pickDir}>
              <FolderOpen size={16} /> בחר תיקיית יעד
            </button>
            <span className="text-xs text-surface-500 flex-1 truncate" dir="ltr" title={outDir ?? ''}>
              {outDir ? outDir : 'ללא — ייפתח דיאלוג שמירה לכל קובץ'}
            </span>
          </div>

          {err && (
            <div className="mt-3 p-2 rounded bg-acrobat-50 border border-acrobat-200 text-acrobat-700 text-sm">
              {err}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <div className="text-xs text-surface-500 mr-auto">
            {computedRanges && <>יצירת {computedRanges.length} קבצים</>}
          </div>
          <button className="btn-secondary" onClick={handleClose}>ביטול</button>
          <button className="btn-primary" onClick={confirm} disabled={!computedRanges || computedRanges.length === 0}>
            <Scissors size={16} /> פצל
          </button>
        </div>
      </div>
    </div>
  );
};

export default SplitDialog;
