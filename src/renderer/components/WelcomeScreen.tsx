import React, { useCallback, useEffect, useState } from 'react';
import { FileText, FolderOpen, Layers, Clock, X, UploadCloud } from 'lucide-react';
import type { RecentFile } from '../../shared/types';
import logoUrl from '../../../assets/icon.png';

interface WelcomeScreenProps {
  onOpen: () => void;
  onOpenMerge: () => void;
  onOpenRecent: (file: RecentFile) => void;
  /** Bumped by the parent whenever a document is closed, to refresh the list. */
  refreshKey?: number;
}

function formatWhen(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000);
  if (minutes < 1) return 'עכשיו';
  if (minutes < 60) return `לפני ${minutes} דק׳`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `לפני ${hours} שע׳`;
  const days = Math.round(hours / 24);
  if (days < 30) return `לפני ${days} ימים`;
  return new Date(timestamp).toLocaleDateString('he-IL');
}

/** ...\Documents\Taxes\file.pdf  ->  ...\Taxes */
function formatFolder(filePath: string): string {
  const parts = filePath.split(/[\\/]/).slice(0, -1);
  return parts.slice(-2).join(' › ') || filePath;
}

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onOpen, onOpenMerge, onOpenRecent, refreshKey }) => {
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let cancelled = false;
    window.electronAPI
      ?.getRecentFiles?.()
      .then((files) => { if (!cancelled) setRecent(files || []); })
      .catch(() => { /* an empty list is a fine fallback */ });
    return () => { cancelled = true; };
  }, [refreshKey]);

  // The window-level drop handler in App does the actual loading; this only
  // lights up the drop zone so the gesture has feedback.
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      depth += 1;
      setDragging(true);
    };
    const leave = () => { depth = Math.max(0, depth - 1); if (depth === 0) setDragging(false); };
    const drop = () => { depth = 0; setDragging(false); };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const clearRecent = useCallback(async () => {
    await window.electronAPI?.clearRecentFiles?.();
    setRecent([]);
  }, []);

  return (
    <div className="flex-1 overflow-auto welcome-bg">
      <div className="min-h-full flex items-center justify-center p-8">
        <div className="w-full max-w-4xl">

          {/* Identity */}
          <div className="flex items-center gap-4 mb-8">
            <img src={logoUrl} alt="" className="w-16 h-16 rounded-2xl shadow-pop" draggable={false} />
            <div>
              <h1 className="text-2xl font-semibold text-white leading-tight">Adobe for desktop</h1>
              <p className="text-sm text-white/60">עורך PDF — פתיחה, עריכה, חתימה, מיזוג ופיצול</p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">

            {/* Drop zone + primary actions */}
            <div
              className={`welcome-drop ${dragging ? 'is-dragging' : ''}`}
              onClick={onOpen}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
            >
              <UploadCloud size={40} className="text-white/40 mb-3" strokeWidth={1.5} />
              <p className="text-white text-base font-medium mb-1">
                {dragging ? 'שחררו כאן את הקובץ' : 'גררו קובץ PDF לכאן'}
              </p>
              <p className="text-white/50 text-sm mb-5">או בחרו קובץ מהמחשב</p>

              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <button className="btn-primary" onClick={onOpen}>
                  <FolderOpen size={16} />
                  פתח קובץ PDF
                </button>
                <button className="welcome-ghost-btn" onClick={onOpenMerge}>
                  <Layers size={16} />
                  מיזוג קבצים
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-6" onClick={(e) => e.stopPropagation()}>
                <kbd className="kbd">Ctrl</kbd><span className="text-white/30 text-xs">+</span><kbd className="kbd">O</kbd>
                <span className="text-white/40 text-xs mx-2">פתיחה</span>
                <kbd className="kbd">Ctrl</kbd><span className="text-white/30 text-xs">+</span><kbd className="kbd">S</kbd>
                <span className="text-white/40 text-xs mx-2">שמירה</span>
                <kbd className="kbd">Ctrl</kbd><span className="text-white/30 text-xs">+</span><kbd className="kbd">Z</kbd>
                <span className="text-white/40 text-xs mx-2">ביטול</span>
              </div>
            </div>

            {/* Recent documents */}
            <div className="welcome-panel self-start">
              <div className="flex items-center justify-between mb-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white/80">
                  <Clock size={14} />
                  נפתחו לאחרונה
                </h2>
                {recent.length > 0 && (
                  <button
                    className="text-xs text-white/40 hover:text-white/80 transition-colors"
                    onClick={clearRecent}
                    title="נקה את הרשימה"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {recent.length === 0 ? (
                <p className="text-sm text-white/40 py-6 text-center leading-relaxed">
                  קבצים שתפתחו יופיעו כאן<br />לפתיחה מהירה בפעם הבאה
                </p>
              ) : (
                <ul className="space-y-1 -mx-2">
                  {recent.map((file) => (
                    <li key={file.filePath}>
                      <button
                        className="recent-item"
                        onClick={() => onOpenRecent(file)}
                        title={file.filePath}
                      >
                        <FileText size={16} className="shrink-0 text-acrobat-400" />
                        <span className="flex-1 min-w-0 text-start">
                          <span dir="auto" className="block truncate text-sm text-white/90">{file.name}</span>
                          <span dir="ltr" className="block truncate text-[11px] text-white/40 text-start">{formatFolder(file.filePath)}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-white/35">{formatWhen(file.openedAt)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WelcomeScreen;
