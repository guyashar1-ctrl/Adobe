import React, { useState, useCallback, useEffect } from 'react';
import { Wand2, Type, Highlighter, Square, Circle, PenLine, Check, X, Crop, ImagePlus } from 'lucide-react';
import { usePdfDocument } from './hooks/usePdfDocument';
import Toolbar, { type TextStyle, type DrawStyle, type ShapeStyle } from './components/Toolbar';
import Sidebar from './components/Sidebar';
import PdfViewer from './components/PdfViewer';
import MergeDialog from './components/MergeDialog';
import SplitDialog from './components/SplitDialog';
import WelcomeScreen from './components/WelcomeScreen';
import type { RecentFile } from '../shared/types';
import type { PdfRect } from './utils/cropPdf';
import { pickImage, prepareImageFile, type PickedImage } from './utils/images';

const App: React.FC = () => {
  const {
    state, openFile, setCurrentPage, setZoom,
    togglePageSelection, selectAllPages, clearSelection,
    mergeBuffers, split, pickOutputDir,
    rotate, rotateAll, rotateOne, deleteSelected, deleteOne,
    addAnnotation, removeAnnotation, updateAnnotation, saveWithAnnotations,
    loadPdfFromBytes, setPageOrder,
    undo, redo, canUndo, canRedo,
    toggleSmartFill, setFillValue,
    cropPage, saveSelectionAsPdf,
  } = usePdfDocument();

  const [annotationMode, setAnnotationModeRaw] = useState<string | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<PickedImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  // Crop and annotation are mutually exclusive — turning one on turns the other off.
  const setAnnotationMode = useCallback((mode: string | null) => {
    if (mode) setCropMode(false);
    if (mode !== 'image') setPendingImage(null);
    setAnnotationModeRaw(mode);
  }, []);
  const toggleCropMode = useCallback(() => {
    setCropMode((c) => {
      const next = !c;
      if (next) {
        setAnnotationModeRaw(null);
        setPendingImage(null);
      }
      return next;
    });
  }, []);

  // Pick an image, then switch to placement mode so the next click drops it on the page.
  const showImageError = useCallback((message: string) => {
    setImageError(message);
    window.setTimeout(() => setImageError(null), 4000);
  }, []);

  // Re-read the recent list after a failed open (the file may have moved).
  const [recentRefresh, setRecentRefresh] = useState(0);

  const handleOpenRecent = useCallback(async (file: RecentFile) => {
    try {
      const result = await window.electronAPI.openRecentFile(file.filePath);
      if (!result) {
        setRecentRefresh((n) => n + 1);
        showImageError(`הקובץ "${file.name}" כבר לא נמצא במיקום השמור`);
        return;
      }
      loadPdfFromBytes(result.data, file.name, { resetHistory: true });
    } catch (err: any) {
      showImageError(`לא ניתן לפתוח את הקובץ: ${err.message}`);
    }
  }, [loadPdfFromBytes, showImageError]);

  const handleInsertImage = useCallback(async () => {
    try {
      const picked = await pickImage();
      if (!picked) return;
      setPendingImage(picked);
      setCropMode(false);
      setAnnotationModeRaw('image');
    } catch (err: any) {
      showImageError(`שגיאה בטעינת התמונה: ${err.message}`);
    }
  }, [showImageError]);

  const handleImagePlaced = useCallback(() => {
    setPendingImage(null);
    setAnnotationModeRaw(null);
  }, []);
  const exitCropMode = useCallback(() => setCropMode(false), []);

  // After a successful Crop Page the page geometry changes; drop out of crop
  // mode so the toolbar deactivates and the user sees the result clean.
  const handleCropPage = useCallback(async (pageIndex: number, rect: PdfRect) => {
    await cropPage(pageIndex, rect);
    setCropMode(false);
  }, [cropPage]);

  const handleSaveSelectionAsPdf = useCallback(async (pageIndex: number, rect: PdfRect) => {
    await saveSelectionAsPdf(pageIndex, rect);
    setCropMode(false);
  }, [saveSelectionAsPdf]);

  const [textStyle, setTextStyle] = useState<TextStyle>({
    fontFamily: 'sans',
    fontSize: 14,
    color: '#111827',
    fontWeight: 'regular',
  });
  const [drawStyle, setDrawStyle] = useState<DrawStyle>({
    color: '#111827',
    thickness: 2,
  });
  const [shapeStyle, setShapeStyle] = useState<ShapeStyle>({
    strokeColor: '#1473e6',
    fillColor: null,
  });

  // When selecting a text annotation, sync its style to the style bar
  const selectedAnnotation = state.annotations.find((a) => a.id === selectedAnnotationId);
  const handleSelectAnnotation = useCallback((id: string | null) => {
    setSelectedAnnotationId(id);
    if (id) {
      const ann = state.annotations.find((a) => a.id === id);
      if (ann?.type === 'text') {
        setTextStyle({
          fontFamily: ann.fontFamily || 'sans',
          fontSize: ann.fontSize || 14,
          color: ann.color || '#111827',
          fontWeight: ann.fontWeight || 'regular',
        });
      }
      if (ann?.type === 'rectangle' || ann?.type === 'circle') {
        setShapeStyle({
          strokeColor: ann.color || '#1473e6',
          fillColor: ann.fillColor ?? null,
        });
      }
    }
  }, [state.annotations]);

  // When style changes, also update selected text annotation
  const handleTextStyleChange = useCallback((newStyle: TextStyle) => {
    setTextStyle(newStyle);
    if (selectedAnnotationId) {
      const ann = state.annotations.find((a) => a.id === selectedAnnotationId);
      if (ann?.type === 'text') {
        updateAnnotation(selectedAnnotationId, {
          fontFamily: newStyle.fontFamily,
          fontSize: newStyle.fontSize,
          color: newStyle.color,
          fontWeight: newStyle.fontWeight,
        });
      }
    }
  }, [selectedAnnotationId, state.annotations, updateAnnotation]);

  // When shape style changes, also update selected rectangle/circle annotation
  const handleShapeStyleChange = useCallback((newStyle: ShapeStyle) => {
    setShapeStyle(newStyle);
    if (selectedAnnotationId) {
      const ann = state.annotations.find((a) => a.id === selectedAnnotationId);
      if (ann?.type === 'rectangle' || ann?.type === 'circle') {
        updateAnnotation(selectedAnnotationId, {
          color: newStyle.strokeColor,
          fillColor: newStyle.fillColor,
        });
      }
    }
  }, [selectedAnnotationId, state.annotations, updateAnnotation]);

  useEffect(() => {
    document.title = state.pdfDoc && state.fileName
      ? `${state.fileName} — Adobe for desktop`
      : 'Adobe for desktop';
  }, [state.pdfDoc, state.fileName]);

  const handleReorder = useCallback((newOrder: number[]) => {
    setPageOrder(newOrder);
  }, [setPageOrder]);

  // Clipboard for copy/paste annotations
  const clipboardRef = React.useRef<import('../shared/types').Annotation | null>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;

      if (e.ctrlKey || e.metaKey) {
        switch (e.code) {
          case 'KeyO': e.preventDefault(); openFile(); break;
          case 'KeyS': e.preventDefault(); saveWithAnnotations(); break;
          case 'KeyA': e.preventDefault(); selectAllPages(); break;
          case 'KeyZ':
            e.preventDefault();
            if (e.shiftKey) redo(); else undo();
            break;
          case 'KeyY': e.preventDefault(); redo(); break;
          case 'KeyC': {
            if (selectedAnnotationId) {
              const ann = state.annotations.find((a) => a.id === selectedAnnotationId);
              if (ann) {
                e.preventDefault();
                clipboardRef.current = { ...ann };
              }
            }
            break;
          }
          case 'KeyX': {
            if (selectedAnnotationId) {
              const ann = state.annotations.find((a) => a.id === selectedAnnotationId);
              if (ann) {
                e.preventDefault();
                clipboardRef.current = { ...ann };
                removeAnnotation(selectedAnnotationId);
                setSelectedAnnotationId(null);
              }
            }
            break;
          }
          case 'KeyV': {
            if (clipboardRef.current) {
              e.preventDefault();
              const src = clipboardRef.current;
              const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2)}`;
              const pasted = {
                ...src,
                id,
                x: src.x + 15,
                y: src.y + 15,
              };
              addAnnotation(pasted);
              setSelectedAnnotationId(id);
            }
            break;
          }
        }
      }
      if (e.key === 'Escape') {
        setAnnotationMode(null);
        clearSelection();
      }
      if (e.key === 'Delete' && state.selectedPages.size > 0) {
        deleteSelected();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openFile, saveWithAnnotations, selectAllPages, clearSelection, deleteSelected, state.selectedPages, undo, redo, selectedAnnotationId, state.annotations, removeAnnotation, addAnnotation]);

  // Windows can hand us a PDF directly ("Open with", double click on a file
  // associated with the app, or a path on the command line).
  useEffect(() => {
    const unsubscribe = window.electronAPI?.onOpenFilePath?.(async (filePath) => {
      try {
        const result = await window.electronAPI.openPath(filePath);
        if (!result) {
          showImageError('לא ניתן לפתוח את הקובץ שנבחר');
          return;
        }
        const name = filePath.split(/[\\/]/).pop() || 'document.pdf';
        loadPdfFromBytes(result.data, name, { resetHistory: true });
      } catch (err: any) {
        showImageError(`לא ניתן לפתוח את הקובץ: ${err.message}`);
      }
    });
    return () => { unsubscribe?.(); };
  }, [loadPdfFromBytes, showImageError]);

  useEffect(() => {
    const handleDrop = async (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const file = files[0];

      // Dropping an image on an open document starts image placement
      if (file.type.startsWith('image/')) {
        if (!state.pdfDoc) return;
        try {
          const picked = await prepareImageFile(file);
          setPendingImage(picked);
          setCropMode(false);
          setAnnotationModeRaw('image');
        } catch (err: any) {
          showImageError(`שגיאה בטעינת התמונה: ${err.message}`);
        }
        return;
      }

      if (file.type !== 'application/pdf' && !file.name.endsWith('.pdf')) return;
      const buffer = await file.arrayBuffer();
      loadPdfFromBytes(new Uint8Array(buffer), file.name, { resetHistory: true });
    };
    const handleDragOver = (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); };
    window.addEventListener('drop', handleDrop);
    window.addEventListener('dragover', handleDragOver);
    return () => {
      window.removeEventListener('drop', handleDrop);
      window.removeEventListener('dragover', handleDragOver);
    };
  }, [loadPdfFromBytes, state.pdfDoc, showImageError]);

  const modeLabel: Record<string, { icon: React.ReactNode; text: string }> = {
    text: { icon: <Type size={14} />, text: 'מצב טקסט — לחץ וגרור ליצירת תיבת טקסט' },
    highlight: { icon: <Highlighter size={14} />, text: 'מצב הדגשה — גרור להדגשת אזור' },
    rectangle: { icon: <Square size={14} />, text: 'מצב מלבן — גרור לציור מלבן' },
    circle: { icon: <Circle size={14} />, text: 'מצב עיגול — גרור לציור עיגול' },
    draw: { icon: <PenLine size={14} />, text: 'מצב חתימה/ציור — גרור לציור חופשי' },
    checkmark: { icon: <Check size={14} />, text: 'מצב V — לחץ להוספת סימן ✓' },
    xmark: { icon: <X size={14} />, text: 'מצב X — לחץ להוספת סימן ✗' },
    image: { icon: <ImagePlus size={14} />, text: 'הוספת תמונה — לחץ למיקום, או גרור מלבן לגודל מותאם' },
  };

  return (
    <div className="h-full flex flex-col bg-surface-100">
      {state.pdfDoc && (
        <Toolbar
          fileName={state.fileName}
          totalPages={state.totalPages}
          currentPage={state.currentPage}
          zoom={state.zoom}
          hasDocument={!!state.pdfDoc}
          hasSelection={state.selectedPages.size > 0}
          selectedCount={state.selectedPages.size}
          annotationMode={annotationMode}
          cropMode={cropMode}
          smartFillActive={state.smartFillActive}
          canUndo={canUndo}
          canRedo={canRedo}
          textStyle={textStyle}
          drawStyle={drawStyle}
          shapeStyle={shapeStyle}
          hasSelectedTextAnnotation={selectedAnnotation?.type === 'text'}
          hasSelectedShapeAnnotation={selectedAnnotation?.type === 'rectangle' || selectedAnnotation?.type === 'circle'}
          onTextStyleChange={handleTextStyleChange}
          onDrawStyleChange={setDrawStyle}
          onShapeStyleChange={handleShapeStyleChange}
          onOpen={openFile}
          onOpenMerge={() => setMergeOpen(true)}
          onOpenSplit={() => setSplitOpen(true)}
          onRotate={(angle) => rotate(angle)}
          onRotateAll={(angle) => rotateAll(angle)}
          onDelete={deleteSelected}
          onSave={saveWithAnnotations}
          onZoomIn={() => setZoom(state.zoom + 0.25)}
          onZoomOut={() => setZoom(state.zoom - 0.25)}
          onSetAnnotationMode={setAnnotationMode}
          onInsertImage={handleInsertImage}
          onToggleCropMode={toggleCropMode}
          onToggleSmartFill={toggleSmartFill}
          onPageChange={setCurrentPage}
          onUndo={undo}
          onRedo={redo}
        />
      )}

      {/* Mode badges */}
      {annotationMode && modeLabel[annotationMode] && (
        <div className="mode-badge">
          {modeLabel[annotationMode].icon}
          <span>{modeLabel[annotationMode].text}</span>
          <button onClick={() => setAnnotationMode(null)} className="text-white/70 hover:text-white ms-2">×</button>
        </div>
      )}
      {cropMode && (
        <div className="mode-badge">
          <Crop size={14} />
          <span>מצב חיתוך — גרור מלבן באזור הרצוי, אחר כך בחר "Crop Page" או "Save as PDF"</span>
          <button onClick={exitCropMode} className="text-white/70 hover:text-white ms-2">×</button>
        </div>
      )}
      {state.smartFillActive && state.fillFields.length > 0 && !annotationMode && (
        <div className="mode-badge" style={{ background: '#0d66d0', opacity: 0.85, fontSize: 11 }}>
          <Wand2 size={12} />
          <span>{state.fillFields.length} שדות זוהו</span>
          <button onClick={toggleSmartFill} className="text-white/70 hover:text-white ms-1" title="כבה זיהוי">×</button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {state.pdfDoc ? (
          <>
        <PdfViewer
          pdfDoc={state.pdfDoc}
          totalPages={state.totalPages}
          currentPage={state.currentPage}
          zoom={state.zoom}
          annotations={state.annotations}
          annotationMode={annotationMode}
          cropMode={cropMode}
          textStyle={textStyle}
          drawStyle={drawStyle}
          shapeStyle={shapeStyle}
          pendingImage={pendingImage}
          onImagePlaced={handleImagePlaced}
          smartFillActive={state.smartFillActive}
          fillFields={state.fillFields}
          pageHeights={state.pageHeights}
          fillValues={state.fillValues}
          onFillChange={setFillValue}
          onPageChange={setCurrentPage}
          onZoomChange={setZoom}
          onAddAnnotation={addAnnotation}
          onRemoveAnnotation={removeAnnotation}
          onUpdateAnnotation={updateAnnotation}
          selectedAnnotationId={selectedAnnotationId}
          onSelectAnnotation={handleSelectAnnotation}
          onCropPage={handleCropPage}
          onSaveSelectionAsPdf={handleSaveSelectionAsPdf}
          onExitCropMode={exitCropMode}
        />

        <Sidebar
          pdfDoc={state.pdfDoc}
          totalPages={state.totalPages}
          currentPage={state.currentPage}
          selectedPages={state.selectedPages}
          pageOrder={state.pageOrder}
          onPageClick={setCurrentPage}
          onPageSelect={togglePageSelection}
          onSelectAll={selectAllPages}
          onClearSelection={clearSelection}
          onReorder={handleReorder}
          onRotateOne={rotateOne}
          onDeleteOne={deleteOne}
        />
          </>
        ) : (
          <WelcomeScreen
            onOpen={openFile}
            onOpenMerge={() => setMergeOpen(true)}
            onOpenRecent={handleOpenRecent}
            refreshKey={recentRefresh}
          />
        )}
      </div>

      <MergeDialog
        open={mergeOpen}
        currentFile={state.pdfBytes ? { name: state.fileName, bytes: state.pdfBytes } : null}
        onClose={() => setMergeOpen(false)}
        onMerge={mergeBuffers}
      />

      <SplitDialog
        open={splitOpen}
        totalPages={state.totalPages}
        selectedPages={state.selectedPages}
        onClose={() => setSplitOpen(false)}
        onSplit={split}
        onPickDir={pickOutputDir}
      />

      {state.loading && (
        <div className="fixed inset-0 bg-slate-900/30 flex items-center justify-center z-50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-pop p-5 flex items-center gap-3 border border-slate-200">
            <div className="w-5 h-5 border-2 border-acrobat-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-slate-700 font-medium">טוען...</span>
          </div>
        </div>
      )}

      {(state.error || imageError) && (
        <div className="fixed bottom-4 left-4 right-4 max-w-md mx-auto bg-acrobat-50 border border-acrobat-200 text-acrobat-700 rounded-lg px-4 py-3 shadow-pop z-50">
          <p className="text-sm">{state.error || imageError}</p>
        </div>
      )}
    </div>
  );
};

export default App;
