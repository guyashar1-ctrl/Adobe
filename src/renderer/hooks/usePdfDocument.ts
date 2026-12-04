import { useState, useCallback, useRef, useEffect } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { Annotation } from '../../shared/types';
import { mergePdfs, splitPdf, rotatePages, deletePages } from '../utils/pdfOperations';
import { applyAnnotations } from '../utils/annotations';
import { detectFillFields, applyFillFields, type FillField } from '../utils/smartFill';
import { setCropBoxForPage, extractRegionAsPdf, suggestCropFileName, type PdfRect } from '../utils/cropPdf';

// pdfjs v3: load worker as raw text → Blob URL
const workerText = require('!!raw-loader!pdfjs-dist/build/pdf.worker.min.js');
const blob = new Blob([workerText.default || workerText], { type: 'text/javascript' });
pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);

export interface PdfState {
  pdfBytes: Uint8Array | null;
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  fileName: string;
  totalPages: number;
  currentPage: number;
  zoom: number;
  annotations: Annotation[];
  selectedPages: Set<number>;
  pageOrder: number[];
  loading: boolean;
  error: string | null;
  smartFillActive: boolean;
  fillFields: FillField[];
  pageHeights: Record<number, number>;
  fillValues: Record<string, string | boolean>;
}

interface HistorySnapshot {
  bytes: Uint8Array;
  fileName: string;
}

interface AnnotationSnapshot {
  annotations: Annotation[];
  fillValues: Record<string, string | boolean>;
}

export function usePdfDocument() {
  const [state, setState] = useState<PdfState>({
    pdfBytes: null,
    pdfDoc: null,
    fileName: '',
    totalPages: 0,
    currentPage: 1,
    zoom: 1.0,
    annotations: [],
    selectedPages: new Set(),
    pageOrder: [],
    loading: false,
    error: null,
    smartFillActive: false,
    fillFields: [],
    pageHeights: {},
    fillValues: {},
  });

  const undoStack = useRef<HistorySnapshot[]>([]);
  const redoStack = useRef<HistorySnapshot[]>([]);
  const [historyTick, setHistoryTick] = useState(0);
  const bumpHistory = () => setHistoryTick((t) => t + 1);

  // Annotation-level undo/redo
  const annUndoStack = useRef<AnnotationSnapshot[]>([]);
  const annRedoStack = useRef<AnnotationSnapshot[]>([]);

  const pushAnnUndo = useCallback(() => {
    setState((s) => {
      annUndoStack.current.push({
        annotations: [...s.annotations],
        fillValues: { ...s.fillValues },
      });
      if (annUndoStack.current.length > 50) annUndoStack.current.shift();
      annRedoStack.current = [];
      bumpHistory();
      return s; // no state change, just capturing snapshot
    });
  }, []);

  const reorderDebounce = useRef<number | null>(null);
  const pageOrderRef = useRef<number[]>([]);
  const pdfBytesRef = useRef<Uint8Array | null>(null);
  const fileNameRef = useRef<string>('');

  useEffect(() => { pageOrderRef.current = state.pageOrder; }, [state.pageOrder]);
  useEffect(() => { pdfBytesRef.current = state.pdfBytes; }, [state.pdfBytes]);
  useEffect(() => { fileNameRef.current = state.fileName; }, [state.fileName]);

  const pushUndo = useCallback((bytes: Uint8Array, fileName: string) => {
    undoStack.current.push({ bytes, fileName });
    if (undoStack.current.length > 30) undoStack.current.shift();
    redoStack.current = [];
    bumpHistory();
  }, []);

  const loadPdfFromBytes = useCallback(async (
    bytes: Uint8Array,
    name: string,
    opts?: { resetHistory?: boolean }
  ) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const doc = await pdfjsLib.getDocument({
        data: bytes.slice(),
        cMapUrl: '../cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '../standard_fonts/',
      }).promise;
      setState((s) => ({
        ...s,
        pdfBytes: bytes,
        pdfDoc: doc,
        fileName: name,
        totalPages: doc.numPages,
        currentPage: 1,
        annotations: [],
        selectedPages: new Set(),
        pageOrder: Array.from({ length: doc.numPages }, (_, i) => i),
        loading: false,
        smartFillActive: false,
        fillFields: [],
        fillValues: {},
        pageHeights: {},
      }));
      if (opts?.resetHistory) {
        undoStack.current = [];
        redoStack.current = [];
        bumpHistory();
      }
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בטעינת הקובץ: ${err.message}` }));
    }
  }, []);

  const openFile = useCallback(async () => {
    const result = await window.electronAPI.openFile();
    if (!result) return;
    const name = result.filePath.split(/[/\\]/).pop() || 'document.pdf';
    await loadPdfFromBytes(new Uint8Array(result.data), name, { resetHistory: true });
  }, [loadPdfFromBytes]);

  const setCurrentPage = useCallback((page: number) => {
    setState((s) => ({ ...s, currentPage: Math.max(1, Math.min(page, s.totalPages)) }));
  }, []);

  const setZoom = useCallback((zoom: number) => {
    setState((s) => ({ ...s, zoom: Math.max(0.25, Math.min(5, zoom)) }));
  }, []);

  const togglePageSelection = useCallback((pageIndex: number) => {
    setState((s) => {
      const next = new Set(s.selectedPages);
      if (next.has(pageIndex)) next.delete(pageIndex);
      else next.add(pageIndex);
      return { ...s, selectedPages: next };
    });
  }, []);

  const selectAllPages = useCallback(() => {
    setState((s) => {
      const all = new Set<number>();
      for (let i = 0; i < s.totalPages; i++) all.add(i);
      return { ...s, selectedPages: all };
    });
  }, []);

  const clearSelection = useCallback(() => {
    setState((s) => ({ ...s, selectedPages: new Set() }));
  }, []);

  // Merge using already-loaded buffers (called from the merge dialog)
  const mergeBuffers = useCallback(async (orderedBuffers: Uint8Array[]) => {
    if (orderedBuffers.length === 0) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      if (state.pdfBytes) pushUndo(state.pdfBytes, state.fileName);
      const merged = await mergePdfs(orderedBuffers);
      await loadPdfFromBytes(new Uint8Array(merged), 'merged.pdf');
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה במיזוג: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName, pushUndo, loadPdfFromBytes]);

  const split = useCallback(async (ranges: { start: number; end: number }[], outDir?: string) => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const parts = await splitPdf(state.pdfBytes, ranges);
      const baseName = (state.fileName || 'document').replace(/\.pdf$/i, '');
      if (outDir && window.electronAPI.saveFilesToDir) {
        const files = parts.map((bytes, i) => {
          const r = ranges[i];
          const label = r.start === r.end ? `${r.start + 1}` : `${r.start + 1}-${r.end + 1}`;
          return { name: `${baseName}_${label}.pdf`, data: new Uint8Array(bytes) };
        });
        await window.electronAPI.saveFilesToDir(outDir, files);
      } else {
        for (let i = 0; i < parts.length; i++) {
          const r = ranges[i];
          const label = r.start === r.end ? `${r.start + 1}` : `${r.start + 1}-${r.end + 1}`;
          await window.electronAPI.saveFile(new Uint8Array(parts[i]), `${baseName}_${label}.pdf`);
        }
      }
      setState((s) => ({ ...s, loading: false }));
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בפיצול: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName]);

  const pickOutputDir = useCallback(async () => {
    if (!window.electronAPI.pickDirectory) return null;
    return window.electronAPI.pickDirectory();
  }, []);

  const rotate = useCallback(async (angle: 0 | 90 | 180 | 270) => {
    if (!state.pdfBytes || state.selectedPages.size === 0) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const result = await rotatePages(state.pdfBytes, [...state.selectedPages], angle);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בסיבוב: ${err.message}` }));
    }
  }, [state.pdfBytes, state.selectedPages, state.fileName, pushUndo, loadPdfFromBytes]);

  const rotateAll = useCallback(async (angle: 0 | 90 | 180 | 270) => {
    if (!state.pdfBytes || state.totalPages === 0) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const allIndices = Array.from({ length: state.totalPages }, (_, i) => i);
      const result = await rotatePages(state.pdfBytes, allIndices, angle);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בסיבוב: ${err.message}` }));
    }
  }, [state.pdfBytes, state.totalPages, state.fileName, pushUndo, loadPdfFromBytes]);

  const rotateOne = useCallback(async (pageIndex: number) => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const result = await rotatePages(state.pdfBytes, [pageIndex], 90);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בסיבוב: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName, pushUndo, loadPdfFromBytes]);

  const deleteSelected = useCallback(async () => {
    if (!state.pdfBytes || state.selectedPages.size === 0) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const result = await deletePages(state.pdfBytes, [...state.selectedPages]);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה במחיקה: ${err.message}` }));
    }
  }, [state.pdfBytes, state.selectedPages, state.fileName, pushUndo, loadPdfFromBytes]);

  const deleteOne = useCallback(async (pageIndex: number) => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const result = await deletePages(state.pdfBytes, [pageIndex]);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה במחיקה: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName, pushUndo, loadPdfFromBytes]);

  const addAnnotation = useCallback((annotation: Annotation) => {
    pushAnnUndo();
    setState((s) => ({ ...s, annotations: [...s.annotations, annotation] }));
  }, [pushAnnUndo]);

  const removeAnnotation = useCallback((id: string) => {
    pushAnnUndo();
    setState((s) => ({ ...s, annotations: s.annotations.filter((a) => a.id !== id) }));
  }, [pushAnnUndo]);

  const updateAnnotation = useCallback((id: string, patch: Partial<Annotation>) => {
    setState((s) => ({
      ...s,
      annotations: s.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  }, []);

  const saveWithAnnotations = useCallback(async () => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      let result = state.pdfBytes;
      const hasFills = Object.keys(state.fillValues).some((k) => {
        const v = state.fillValues[k];
        return v !== '' && v !== false && v !== undefined;
      });
      if (hasFills) {
        result = await applyFillFields(result, state.fillFields, state.fillValues);
      }
      if (state.annotations.length > 0) {
        result = await applyAnnotations(result, state.annotations);
      }
      const saved = await window.electronAPI.saveFile(new Uint8Array(result), state.fileName);
      if (saved) {
        if (state.annotations.length > 0 || hasFills) pushUndo(state.pdfBytes, state.fileName);
        await loadPdfFromBytes(new Uint8Array(result), state.fileName);
      }
      setState((s) => ({ ...s, loading: false }));
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בשמירה: ${err.message}` }));
    }
  }, [state.pdfBytes, state.annotations, state.fileName, state.fillFields, state.fillValues, pushUndo, loadPdfFromBytes]);

  // Actually reorder the bytes (called after a debounce)
  const commitPageOrder = useCallback(async () => {
    const bytes = pdfBytesRef.current;
    const order = pageOrderRef.current;
    const fileName = fileNameRef.current;
    if (!bytes || order.length === 0) return;
    if (order.every((v, i) => v === i)) return; // no change
    try {
      pushUndo(bytes, fileName);
      const { PDFDocument } = await import('pdf-lib');
      const source = await PDFDocument.load(bytes);
      const newDoc = await PDFDocument.create();
      const pages = await newDoc.copyPages(source, order);
      pages.forEach((p) => newDoc.addPage(p));
      const result = await newDoc.save();
      await loadPdfFromBytes(new Uint8Array(result), fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, error: `שגיאה בסידור דפים: ${err.message}` }));
    }
  }, [pushUndo, loadPdfFromBytes]);

  // User drag in sidebar → update pageOrder; auto-commit after 600ms
  const setPageOrder = useCallback((newOrder: number[]) => {
    setState((s) => ({ ...s, pageOrder: newOrder }));
    if (reorderDebounce.current) window.clearTimeout(reorderDebounce.current);
    reorderDebounce.current = window.setTimeout(() => {
      commitPageOrder();
    }, 600);
  }, [commitPageOrder]);

  // Undo / Redo — annotation-level first, then PDF-level
  const undo = useCallback(async () => {
    // Try annotation undo first
    if (annUndoStack.current.length > 0) {
      const prev = annUndoStack.current.pop()!;
      annRedoStack.current.push({
        annotations: [...state.annotations],
        fillValues: { ...state.fillValues },
      });
      setState((s) => ({
        ...s,
        annotations: prev.annotations,
        fillValues: prev.fillValues,
      }));
      bumpHistory();
      return;
    }
    // Fall back to PDF-level undo
    if (undoStack.current.length === 0) return;
    const prev = undoStack.current.pop()!;
    if (state.pdfBytes) redoStack.current.push({ bytes: state.pdfBytes, fileName: state.fileName });
    bumpHistory();
    await loadPdfFromBytes(prev.bytes, prev.fileName);
  }, [state.pdfBytes, state.fileName, state.annotations, state.fillValues, loadPdfFromBytes]);

  const redo = useCallback(async () => {
    // Try annotation redo first
    if (annRedoStack.current.length > 0) {
      const next = annRedoStack.current.pop()!;
      annUndoStack.current.push({
        annotations: [...state.annotations],
        fillValues: { ...state.fillValues },
      });
      setState((s) => ({
        ...s,
        annotations: next.annotations,
        fillValues: next.fillValues,
      }));
      bumpHistory();
      return;
    }
    // Fall back to PDF-level redo
    if (redoStack.current.length === 0) return;
    const next = redoStack.current.pop()!;
    if (state.pdfBytes) undoStack.current.push({ bytes: state.pdfBytes, fileName: state.fileName });
    bumpHistory();
    await loadPdfFromBytes(next.bytes, next.fileName);
  }, [state.pdfBytes, state.fileName, state.annotations, state.fillValues, loadPdfFromBytes]);

  const canUndo = undoStack.current.length > 0 || annUndoStack.current.length > 0;
  const canRedo = redoStack.current.length > 0 || annRedoStack.current.length > 0;

  const toggleSmartFill = useCallback(async () => {
    if (!state.pdfDoc) return;
    if (state.smartFillActive) {
      setState((s) => ({ ...s, smartFillActive: false }));
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    try {
      const { fields, pageHeights } = await detectFillFields(state.pdfDoc);
      setState((s) => ({
        ...s,
        smartFillActive: true,
        fillFields: fields,
        pageHeights,
        fillValues: {},
        loading: false,
      }));
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בזיהוי שדות: ${err.message}` }));
    }
  }, [state.pdfDoc, state.smartFillActive]);

  const setFillValue = useCallback((fieldId: string, value: string | boolean) => {
    // Push undo for checkbox toggles (not for text typing which fires on every keystroke)
    if (typeof value !== 'string') pushAnnUndo();
    setState((s) => ({ ...s, fillValues: { ...s.fillValues, [fieldId]: value } }));
  }, [pushAnnUndo]);

  /** Crop the visible area of a single page to `rect` (PDF user space). Reversible via Ctrl+Z. */
  const cropPage = useCallback(async (pageIndex: number, rect: PdfRect) => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      pushUndo(state.pdfBytes, state.fileName);
      const result = await setCropBoxForPage(state.pdfBytes, pageIndex, rect);
      await loadPdfFromBytes(new Uint8Array(result), state.fileName);
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בחיתוך: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName, pushUndo, loadPdfFromBytes]);

  /** Save the selected region as a brand-new PDF file. Does not modify the current document. */
  const saveSelectionAsPdf = useCallback(async (pageIndex: number, rect: PdfRect) => {
    if (!state.pdfBytes) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const result = await extractRegionAsPdf(state.pdfBytes, pageIndex, rect);
      const defaultName = suggestCropFileName(state.fileName || 'document.pdf');
      await window.electronAPI.saveFile(new Uint8Array(result), defaultName);
      setState((s) => ({ ...s, loading: false }));
    } catch (err: any) {
      setState((s) => ({ ...s, loading: false, error: `שגיאה בשמירת החיתוך: ${err.message}` }));
    }
  }, [state.pdfBytes, state.fileName]);

  return {
    state,
    openFile,
    loadPdfFromBytes,
    setCurrentPage,
    setZoom,
    togglePageSelection,
    selectAllPages,
    clearSelection,
    mergeBuffers,
    split,
    pickOutputDir,
    rotate,
    rotateAll,
    rotateOne,
    deleteSelected,
    deleteOne,
    addAnnotation,
    removeAnnotation,
    updateAnnotation,
    saveWithAnnotations,
    setPageOrder,
    undo,
    redo,
    canUndo,
    canRedo,
    historyTick,
    toggleSmartFill,
    setFillValue,
    cropPage,
    saveSelectionAsPdf,
  };
}
