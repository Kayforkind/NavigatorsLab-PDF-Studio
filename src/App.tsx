import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { LANGUAGES, setLanguage } from './i18n';
import { PDFDocument } from 'pdf-lib';
import type { Annotation, DocModel, PageRec, Point, ToolId, ToolSettings } from './types';
import { BLANK_SIZES, uid } from './types';
import { docModelReducer, emptyModel, pagesForSource } from './lib/docModel';
import { loadSource, makeViewport, cssToContent, pagePlainText } from './lib/pdfio';
import type { Source } from './types';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { runOcr, OCR_LANGS, isOcrLang, type OcrLang } from './lib/ocr';
import { buildPdf, downloadBytes, niceFileName, defaultStamps, type DocMeta, type StampOptions } from './lib/exportPdf';
import { compressPdfBytes } from './lib/compress';
import { verifyRedactedExport } from './lib/redactVerify';
import {
  buildRedactionReceipt,
  downloadRedactionReceipt,
  type RedactionReceipt,
} from './lib/redactionReceipt';
import { imagesToPdf, pageToPng } from './lib/images';
import { makeSamplePdf } from './lib/sample';
import { PageSheet } from './components/PageSheet';
import { ToolRail, TOOL_SHORTCUTS } from './components/ToolRail';
import { ThumbStrip } from './components/Thumbs';
import { Inspector } from './components/Inspector';
import { ExportDialog, HelpModal, SignPadModal, type ExportPayload } from './components/modals';
import { AIDialog } from './components/AIDialog';
import { FormsDialog, type FormValuesBySource } from './components/FormsDialog';
import { CompareDialog } from './components/CompareDialog';
import { searchDocument, type SearchMatch } from './lib/search';
import { fieldsForSource, clearFieldCache } from './lib/formOverlay';
import type { FieldDesc } from './lib/forms';
import { Icon } from './components/icons';
import { Landing } from './components/Landing';
import { PostExportStrip } from './components/PostExportStrip';
import { StudioBar } from './components/StudioBar';
import { QuickLauncher } from './components/QuickLauncher';
import { consumeChainFile } from './lib/localChain';

let toastSeq = 0;

import { OCR_LANG_KEY, SESSION_KEY, SETTINGS_KEY, clearAppStorage, persistMemoryOnly, sessionAutosaveAllowed } from './lib/storage';

function loadSettings(): ToolSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { color: '#ffd400', width: 2.5, opacity: 0.45, fontSize: 14, memoryOnly: false, ...JSON.parse(raw) };
  } catch {
    /* private mode / corrupt */
  }
  return { color: '#ffd400', width: 2.5, opacity: 0.45, fontSize: 14, memoryOnly: false };
}

interface SessionBlob {
  name: string;
  at: number;
  files: Array<{ id: string; name: string; b64: string }>; // source files, base64
  pages: Array<{ id: string; src: string | null; page: number | null; w: number; h: number; bx: number; by: number; rot: number }>;
  anns: Annotation[];
  meta: DocMeta;
  formValues: FormValuesBySource;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState(i18n.language);
  useEffect(() => {
    const onLang = (l: string) => setLang(l);
    i18n.on('languageChanged', onLang);
    return () => i18n.off('languageChanged', onLang);
  }, [i18n]);
  const [model, dispatch] = useReducer(docModelReducer, emptyModel);
  const { doc } = model;
  const proxiesRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const noteCounter = useRef(0);

  const [tool, setTool] = useState<ToolId>('select');
  const [settings, setSettingsState] = useState<ToolSettings>(loadSettings);
  const setSettings = useCallback((s: Partial<ToolSettings>) => {
    setSettingsState((p) => {
      const next = { ...p, ...s };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);

  /** Flip memory-only mode. Enabling deletes any saved session bytes immediately,
   *  so from that moment on all document state lives in memory only. */
  const setMemoryOnly = useCallback((on: boolean) => {
    persistMemoryOnly(on);
    setSettingsState((p) => ({ ...p, memoryOnly: on }));
    if (on) setSavedSession(null);
  }, []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentPageId, setCurrentPageId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100); // % of fit-to-width
  const [fitScale, setFitScale] = useState(1);
  /** bumps whenever a two-finger pinch starts: PageSheet discards any
      half-drawn single-finger gesture instead of committing it */
  const [pinchCancel, setPinchCancel] = useState(0);
  const [meta, setMeta] = useState<DocMeta>({ title: '', author: '', subject: '', keywords: '' });
  const [modal, setModal] = useState<'export' | 'help' | 'ai' | 'forms' | 'compare' | null>(null);
  /** Export stamp options persist across dialog opens (the dialog unmounts on close). */
  const [exportStamps, setExportStamps] = useState<StampOptions>(defaultStamps);
  /** style drawer visibility on narrow screens (<1100px hides the sidebar) */
  const [styleOpen, setStyleOpen] = useState(false);
  const [formValues, setFormValues] = useState<FormValuesBySource>({});
  const [searchState, setSearchState] = useState<{ q: string; matches: SearchMatch[]; idx: number; busy: boolean } | null>(null);
  const [showFormWidgets, setShowFormWidgets] = useState(false);
  const [formFieldsBySource, setFormFieldsBySource] = useState<Map<string, FieldDesc[]>>(new Map());
  const [focusedFormField, setFocusedFormField] = useState<string | null>(null);

  // enumerate form fields lazily when the toggle is on
  useEffect(() => {
    if (!showFormWidgets || doc.sources.length === 0) return;
    let alive = true;
    void (async () => {
      const map = new Map<string, FieldDesc[]>();
      for (const s of doc.sources) map.set(s.id, await fieldsForSource(s));
      if (alive) setFormFieldsBySource(map);
    })();
    return () => {
      alive = false;
    };
  }, [showFormWidgets, doc.sources]);
  const [signOpen, setSignOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState('');
  const [ocrLang, setOcrLang] = useState<OcrLang>(() => {
    try {
      const v = localStorage.getItem(OCR_LANG_KEY) ?? '';
      return isOcrLang(v) ? v : 'eng';
    } catch {
      return 'eng';
    }
  });
  const [busy, setBusy] = useState('');
  const [lastReceipt, setLastReceipt] = useState<RedactionReceipt | null>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string }>>([]);
  const [dropState, setDropState] = useState<'none' | 'over'>('none');
  const [rotNoticeDismissed, setRotNoticeDismissed] = useState(false);

  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const openInputRef = useRef<HTMLInputElement>(null);
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const newPdfInputRef = useRef<HTMLInputElement>(null);
  const signRef = useRef<{ dataUrl: string; w: number; h: number } | null>(null);
  const pendingSpecial = useRef<{ kind: 'sign' | 'image'; pt: Point; pageId: string } | null>(null);

  const selectedAnn = useMemo(() => (selectedId ? (doc.anns.find((a) => a.id === selectedId) ?? null) : null), [selectedId, doc.anns]);
  const currentPage = doc.pages.find((p) => p.id === currentPageId) ?? null;

  /** pages whose file metadata marks them as rotated (camera scans are 90/270; some generators emit 180) */
  const sidewaysPages = useMemo(() => {
    if (rotNoticeDismissed) return [];
    const found: Array<{ id: string; intrinsic: number }> = [];
    for (const p of doc.pages) {
      if (!p.src || p.page === null || p.rot !== 0) continue;
      const src = doc.sources.find((s) => s.id === p.src);
      const intrinsic = src?.pages[p.page]?.rot ?? 0;
      if (intrinsic !== 0) found.push({ id: p.id, intrinsic });
    }
    return found;
  }, [doc.pages, doc.sources, rotNoticeDismissed]);

  const toast = useCallback((msg: string) => {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  /** User-facing message for an export/print failure. Redaction engine failures
   *  (Error('redaction-failed: page N could not be securely redacted')) get a
   *  dedicated string; anything else falls back to the raw message or a generic key. */
  const exportErrorToast = useCallback(
    (err: unknown, genericKey: string) => {
      const msg = err instanceof Error ? err.message : '';
      const m = /^redaction-failed:\s*page\s+(\d+)/i.exec(msg);
      if (m) {
        toast(t('app.redactFailed', { page: m[1] }));
        return;
      }
      // The verification gate refused delivery: redacted content was still
      // recoverable in the exported bytes. No file was delivered.
      if (/^verification-failed:/i.test(msg)) {
        toast(t('app.verifyFailed'));
        return;
      }
      toast(msg ? t(genericKey, { message: msg }) : t(genericKey));
    },
    [toast, t],
  );

  /* ---------------- document lifecycle ---------------- */
  const adoptSource = useCallback(async (bytes: Uint8Array, name: string) => {
    const ls = await loadSource(bytes, name);
    return ls;
  }, []);

  /** total display rotation of a page: intrinsic /Rotate of the source + user rotation */
  const rotationFor = useCallback(
    (p: PageRec) => {
      if (!p.src || p.page === null) return 0;
      const src = doc.sources.find((s) => s.id === p.src);
      const intrinsic = src?.pages[p.page]?.rot ?? 0;
      return ((intrinsic + p.rot) % 360 + 360) % 360;
    },
    [doc.sources],
  );

  const openBytes = useCallback(
    async (bytes: Uint8Array, name: string, isSample = false) => {
      setBusy(t('app.busyOpening', { name }));
      try {
        proxiesRef.current.clear();
        clearFieldCache();
        const ls = await adoptSource(bytes, name);
        proxiesRef.current.set(ls.source.id, ls.js);
        const pages = pagesForSource(ls.source);
        dispatch({ type: 'open', name, sources: [ls.source], pages });
        noteCounter.current = 0;
        setRotNoticeDismissed(false);
        setSelectedId(null);
        setCurrentPageId(pages[0]?.id ?? null);
        const lib = await PDFDocument.load(bytes, { ignoreEncryption: true });
        setMeta({
          title: (await lib.getTitle()) ?? name.replace(/\.pdf$/i, ''),
          author: (await lib.getAuthor()) ?? '',
          subject: (await lib.getSubject()) ?? '',
          keywords: (await lib.getKeywords()) ?? '',
        });
        if (!isSample) setZoom(100);
        toast(t('app.opened', { name, count: ls.source.pages.length }));
      } catch (err) {
        toast(t('app.openFailed', { name }));
        console.error(err);
      } finally {
        setBusy('');
      }
    },
    [adoptSource, toast],
  );

  const openFile = useCallback(
    async (file: File) => {
      const buf = await file.arrayBuffer();
      await openBytes(new Uint8Array(buf), file.name);
    },
    [openBytes],
  );

  const loadDemo = useCallback(async () => {
    if (busy) return;
    setBusy(t('app.busyDemo'));
    try {
      const bytes = await makeSamplePdf();
      await openBytes(bytes, 'PDF-Studio-demo.pdf', true);
    } finally {
      setBusy('');
    }
  }, [busy, openBytes]);

  // Deep-link support from static SEO task landing pages (?tool=redact&sample=1&modal=forms)
  const deepLinkRanRef = useRef(false);
  useEffect(() => {
    if (deepLinkRanRef.current || typeof window === 'undefined') return;
    deepLinkRanRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const reqTool = params.get('tool') as ToolId | null;
    const validTools: readonly ToolId[] = [
      'select', 'highlight', 'underline', 'strike', 'ink', 'text', 'edit',
      'note', 'sign', 'image', 'redact', 'whiteout', 'arrow', 'rect',
      'ellipse', 'formtext', 'formcheck',
    ];
    if (reqTool && validTools.includes(reqTool)) {
      setTool(reqTool);
    }
    const wantHandoff = params.get('handoff') === '1';
    if (wantHandoff) {
      void (async () => {
        try {
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('handoff');
          window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } catch {
          /* ignore */
        }
        const incoming = await consumeChainFile();
        if (!incoming) return;
        const { file } = incoming;
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          await openBytes(bytes, file.name);
          toast(`Loaded ${file.name} from local RAM (0 bytes uploaded)`);
        } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)) {
          const { bytes } = await imagesToPdf([file]);
          const outName = file.name.replace(/\.[^.]+$/, '') + '.pdf';
          await openBytes(bytes, outName);
          toast(`Converted ${file.name} to PDF in local RAM (0 bytes uploaded)`);
        }
      })();
      return;
    }
    const wantSample = params.get('sample') === '1' || params.get('demo') === '1';
    const reqModal = params.get('modal');
    if (wantSample) {
      void (async () => {
        setBusy(t('app.busyDemo'));
        try {
          const bytes = await makeSamplePdf();
          await openBytes(bytes, 'PDF-Studio-demo.pdf', true);
          if (reqModal === 'forms' || reqModal === 'compare' || reqModal === 'export') {
            setModal(reqModal);
          }
        } finally {
          setBusy('');
        }
      })();
    }
  }, [openBytes, t]);

  /** Build a new PDF from image files (one full-bleed page per image) and open it. */
  const openImages = useCallback(
    async (files: File[]) => {
      if (busy) return;
      setBusy(t('app.busyImages'));
      try {
        const { bytes, pages } = await imagesToPdf(files);
        await openBytes(bytes, 'images.pdf');
        toast(t('app.imagesCreated', { count: pages }));
      } catch (err) {
        toast(err instanceof Error ? err.message : t('app.imagesFailed'));
      } finally {
        setBusy('');
      }
    },
    [busy, openBytes, toast],
  );

  /** Download the current page as a PNG image. */
  const downloadPagePng = useCallback(async () => {
    const idx = currentPageId ? doc.pages.findIndex((p) => p.id === currentPageId) : 0;
    const rec = doc.pages[idx];
    if (!rec || rec.src === null) {
      toast(t('app.pickPage'));
      return;
    }
    const proxy = proxiesRef.current.get(rec.src);
    if (!proxy) {
      toast(t('app.pageLoading'));
      return;
    }
    setBusy(t('app.busyPng'));
    try {
      const blob = await pageToPng(proxy, idx, rotationFor(rec));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const pngName = niceFileName(doc.name, 'page', idx + 1).replace(/\.pdf$/i, '') + '.png';
      a.download = pngName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      window.dispatchEvent(new CustomEvent('nl-pdf-exported', { detail: { filename: pngName, blob } }));
      toast(t('app.pagePngDone', { n: idx + 1 }));
    } catch (err) {
      toast(err instanceof Error ? err.message : t('app.pngFailed'));
    } finally {
      setBusy('');
    }
  }, [currentPageId, doc, toast, rotationFor]);

  /* ---------------- session restore ---------------- */
  const [savedSession, setSavedSession] = useState<{ name: string; at: number } | null>(null);

  /** Delete ALL locally saved PDF Studio data (session bytes, settings, prefs) from this device. */
  const forgetSession = useCallback(() => {
    const removed = clearAppStorage();
    setSavedSession(null);
    // The wipe deleted SETTINGS_KEY too — keep the in-memory settings in sync
    // (use the raw setter: setSettings would immediately re-persist).
    setSettingsState((p) => ({ ...p, memoryOnly: false }));
    toast(
      removed.length ? t('app.wipeDone') : t('app.wipeEmpty'),
    );
  }, [toast]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const blob = JSON.parse(raw) as SessionBlob;
      if (blob?.pages?.length && blob?.files?.length) setSavedSession({ name: blob.name, at: blob.at });
    } catch {
      /* corrupt session — ignore */
    }
  }, []);

  const restoreSession = useCallback(async () => {
    setBusy(t('app.busyRestore'));
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const blob = JSON.parse(raw) as SessionBlob;
      const sources: Source[] = [];
      const proxies = new Map<string, PDFDocumentProxy>();
      for (const f of blob.files) {
        const ls = await loadSource(b64ToBytes(f.b64), f.name);
        const src = { ...ls.source, id: f.id };
        sources.push(src);
        proxies.set(src.id, ls.js);
      }
      proxiesRef.current = proxies;
      dispatch({ type: 'open', name: blob.name, sources, pages: blob.pages, anns: blob.anns });
      noteCounter.current = Math.max(0, ...blob.anns.map((a) => (a.type === 'note' ? a.n : 0)));
      setRotNoticeDismissed(false);
      setSelectedId(null);
      setCurrentPageId(blob.pages[0]?.id ?? null);
      setMeta(blob.meta ?? { title: '', author: '', subject: '', keywords: '' });
      setFormValues(blob.formValues ?? {});
      toast(t('app.sessionRestored', { name: blob.name }));
    } catch (e) {
      console.error(e);
      toast(t('app.sessionRestoreFailed'));
    } finally {
      setBusy('');
    }
  }, [toast]);

  const mergeFile = useCallback(
    async (file: File) => {
      if (doc.pages.length === 0) {
        await openFile(file);
        return;
      }
      setBusy(t('app.busyMerging', { name: file.name }));
      try {
        const buf = await file.arrayBuffer();
        const ls = await adoptSource(new Uint8Array(buf), file.name);
        proxiesRef.current.set(ls.source.id, ls.js);
        const pages = pagesForSource(ls.source);
        dispatch({ type: 'merge', sources: [ls.source], pages, afterPageId: currentPageId });
        toast(t('app.merged', { name: file.name, count: pages.length }));
      } catch {
        toast(t('app.mergeFailed', { name: file.name }));
      } finally {
        setBusy('');
      }
    },
    [doc.pages.length, adoptSource, openFile, currentPageId, toast],
  );

  /* ---------------- export ---------------- */
  const doExport = useCallback(
    async (payload: ExportPayload) => {
      setMeta(payload.meta);
      setBusy(t('app.busyBuilding'));
      try {
        const { bytes, pages, verification, coveredStrings } = await buildPdf({ doc, meta: payload.meta, range: payload.range, formValues, stamps: payload.stamps, proxies: proxiesRef.current });
        let out = bytes;
        let note = '';
        if (payload.compress) {
          const r = await compressPdfBytes(bytes, payload.compress, (d, total) => setBusy(t('app.busyCompressing', { d, total })));
          out = r.bytes;
          note = t('app.compressedNote', { pct: Math.max(0, Math.round((1 - r.ratio) * 100)) });
          if (verification) {
            // Compression rebuilds the file — re-run the gate on the
            // delivered bytes before the download happens.
            const recheck = await verifyRedactedExport(out, coveredStrings);
            if (recheck.recoverable > 0) {
              throw new Error(`verification-failed: ${recheck.recoverable} redacted string(s) still recoverable after compression`);
            }
          }
        }
        const base = niceFileName(doc.name, payload.range.trim() ? 'extract' : 'edited');
        let receipt: RedactionReceipt | undefined;
        if (verification && verification.regions > 0) {
          receipt = await buildRedactionReceipt({
            sources: doc.sources.map((s) => ({ name: s.name, bytes: s.bytes })),
            outputName: base,
            outputBytes: out,
            pages,
            verification,
          });
          setLastReceipt(receipt);
        }
        downloadBytes(out, base, receipt ? { receipt } : undefined);
        const vnote = verification
          ? ` ${t('app.redactVerified', { regions: verification.regions, strings: verification.stringsChecked })}`
          : '';
        toast(`${t('app.downloaded', { base, count: pages })}${note}${vnote}`);
      } catch (err) {
        exportErrorToast(err, 'app.exportFailed');
      } finally {
        setBusy('');
      }
    },
    [doc, toast, formValues, exportErrorToast],
  );

  const doSplit = useCallback(
    async (payload: ExportPayload) => {
      setMeta(payload.meta);
      const n = doc.pages.length;
      const names: string[] = [];
      let vRegions = 0;
      let vStrings = 0;
      try {
        for (let i = 1; i <= n; i++) {
          const { bytes, pages, verification } = await buildPdf({ doc, meta: payload.meta, range: String(i), formValues, proxies: proxiesRef.current });
          if (pages === 0) continue;
          if (verification) {
            vRegions += verification.regions;
            vStrings += verification.stringsChecked;
          }
          const fn = niceFileName(doc.name, 'page', i);
          downloadBytes(bytes, fn);
          names.push(fn);
        }
        const vnote = vRegions > 0 ? ` ${t('app.redactVerified', { regions: vRegions, strings: vStrings })}` : '';
        toast(`${t('app.splitDone', { count: names.length })}${vnote}`);
      } catch (err) {
        exportErrorToast(err, 'app.exportFailed');
      }
    },
    [doc, toast, t, formValues, exportErrorToast],
  );

  const quickSave = useCallback(() => {
    void doExport({ range: '', meta });
  }, [doExport, meta]);

  /** Print the actual PDF (with all annotations burned in) — not the app UI.
   *  window.print() would screenshot the whole editor; instead we render the
   *  final PDF into a hidden iframe and print that, exactly like a viewer. */
  const printPdf = useCallback(async () => {
    setBusy(t('app.busyPrint'));
    try {
      const { bytes, verification } = await buildPdf({ doc, meta, range: '', formValues, proxies: proxiesRef.current });
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const frame = document.createElement('iframe');
      frame.style.position = 'fixed';
      frame.style.right = '0';
      frame.style.bottom = '0';
      frame.style.width = '1px';
      frame.style.height = '1px';
      frame.style.border = '0';
      frame.style.opacity = '0';
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } finally {
          setTimeout(() => {
            frame.remove();
            URL.revokeObjectURL(url);
          }, 60_000); // keep alive until the print dialog finishes
        }
      };
      frame.src = url;
      document.body.appendChild(frame);
      if (verification && verification.regions > 0) {
        toast(t('app.redactVerified', { regions: verification.regions, strings: verification.stringsChecked }));
      }
    } catch (err) {
      exportErrorToast(err, 'app.printFailed');
    } finally {
      setBusy('');
    }
  }, [doc, meta, formValues, toast, t, exportErrorToast]);

  /** export with the form values burned into the pages (fields become static) */
  const exportFlattenedForms = useCallback(async () => {
    setBusy(t('app.busyForm'));
    try {
      const { bytes, pages, verification } = await buildPdf({ doc, meta, range: '', formValues, flattenForms: true, proxies: proxiesRef.current });
      const base = niceFileName(doc.name, 'filled');
      let receipt: RedactionReceipt | undefined;
      if (verification && verification.regions > 0) {
        receipt = await buildRedactionReceipt({
          sources: doc.sources.map((s) => ({ name: s.name, bytes: s.bytes })),
          outputName: base,
          outputBytes: bytes,
          pages,
          verification,
        });
        setLastReceipt(receipt);
      }
      downloadBytes(bytes, base, receipt ? { receipt } : undefined);
      const vnote = verification
        ? ` ${t('app.redactVerified', { regions: verification.regions, strings: verification.stringsChecked })}`
        : '';
      toast(`${t('app.formSaved', { base, count: pages })}${vnote}`);
      setModal(null);
    } catch (err) {
      exportErrorToast(err, 'app.exportFailed');
    } finally {
      setBusy('');
    }
  }, [doc, meta, formValues, toast, exportErrorToast]);

  const setFormValue = useCallback((sourceId: string, field: string, v: string | boolean) => {
    setFormValues((prev) => ({ ...prev, [sourceId]: { ...(prev[sourceId] ?? {}), [field]: v } }));
  }, []);

  /* ---------------- page ops ---------------- */
  const onGoTo = useCallback((id: string) => {
    setCurrentPageId(id);
    requestAnimationFrame(() => {
      document.querySelector(`[data-page-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }, []);

  /* ---------------- full-document search ---------------- */
  const runSearch = useCallback(
    async (q: string) => {
      const query = q.trim();
      if (!query) {
        setSearchState(null);
        return;
      }
      if (query.length < 2) {
        // Keep the typed text visible in the controlled input; just don't
        // run the document search until there are at least 2 characters.
        // (Clearing the state here would snap the input back to '' and make
        // it impossible to ever type a second character.)
        setSearchState({ q, matches: [], idx: -1, busy: false });
        return;
      }
      setSearchState({ q: query, matches: [], idx: 0, busy: true });
      const matches = await searchDocument(query, doc.pages, doc.sources, proxiesRef.current);
      setSearchState((prev) => (prev && prev.q === query ? { q: query, matches, idx: matches.length ? 0 : -1, busy: false } : prev));
      if (matches.length) {
        const first = matches[0];
        onGoTo(doc.pages[first.pageIndex]?.id ?? '');
      }
    },
    [doc.pages, doc.sources, onGoTo],
  );

  const gotoMatch = useCallback(
    (delta: number) => {
      setSearchState((prev) => {
        if (!prev || prev.matches.length === 0) return prev;
        const idx = (prev.idx + delta + prev.matches.length) % prev.matches.length;
        const m = prev.matches[idx];
        const p = doc.pages[m.pageIndex];
        if (p) onGoTo(p.id);
        return { ...prev, idx };
      });
    },
    [doc.pages, onGoTo],
  );

  const rotatePage = useCallback(
    (id: string, cw: boolean) => {
      const p = doc.pages.find((pg) => pg.id === id);
      if (!p || p.src === null) return; // rotating blank pages is disabled
      dispatch({ type: 'rotate', pageId: id, cw });
    },
    [doc.pages],
  );

  const flipPage = useCallback(
    (id: string, mode: 'h' | 'v') => {
      const p = doc.pages.find((pg) => pg.id === id);
      if (!p || p.src === null) return;
      dispatch({ type: 'flipPage', pageId: id, mode });
      toast(t(mode === 'h' ? 'app.mirroredH' : 'app.mirroredV'));
    },
    [doc.pages, toast],
  );

  /** re-encode /Rotate so pages carrying intrinsic rotation display upright */
  const makePagesUpright = useCallback(() => {
    const rots: Record<string, number> = {};
    for (const p of doc.pages) {
      if (!p.src || p.page === null || p.rot !== 0) continue;
      const src = doc.sources.find((s) => s.id === p.src);
      const intrinsic = src?.pages[p.page]?.rot ?? 0;
      if (intrinsic !== 0) rots[p.id] = ((360 - intrinsic) % 360 + 360) % 360;
    }
    const n = Object.keys(rots).length;
    if (!n) return;
    dispatch({ type: 'setPageRots', rots });
    setRotNoticeDismissed(true);
    toast(t('app.upright', { count: n }));
  }, [doc.pages, doc.sources, toast]);

  /** plain-text context of every page (used by the private AI panel) */
  const gatherContext = useCallback(async (): Promise<string> => {
    const parts: string[] = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const p = doc.pages[i];
      if (p.src && p.page !== null) {
        const proxy = proxiesRef.current.get(p.src);
        if (proxy) {
          try {
            const pp = await proxy.getPage(p.page + 1);
            const text = await pagePlainText(pp);
            parts.push(`\n--- Page ${i + 1} ---\n${text}`);
            continue;
          } catch {
            /* fall through to placeholder */
          }
        }
      }
      parts.push(`\n--- Page ${i + 1} (blank) ---`);
    }
    return parts.join('\n') || '(the document contains no extractable text)'; // eslint-disable-line no-control-regex
  }, [doc.pages]);

  const addBlankAfter = useCallback(
    (afterId: string | null, size: keyof typeof BLANK_SIZES = 'Letter') => {
      const { w, h } = BLANK_SIZES[size];
      dispatch({ type: 'insertBlank', afterPageId: afterId, w, h });
      toast(t('app.blankInserted'));
    },
    [toast],
  );

  /** OCR the current page (Tesseract WASM, fully local) and rewrite its text as editable annotations */
  const runOcrOnCurrent = useCallback(async () => {
    const page = doc.pages.find((p) => p.id === currentPageId);
    if (!page || page.src === null) {
      toast(t('app.pickPageContent'));
      return;
    }
    if (rotationFor(page) % 180 !== 0) {
      toast(t('app.ocrRotate'));
      return;
    }
    const el = document.querySelector(`[data-page-id="${page.id}"] .sheet-canvas`) as HTMLCanvasElement | null;
    if (!el) return;
    setOcrBusy(t('app.ocrStarting'));
    try {
      const lines = await runOcr(el, ocrLang, (m) => setOcrBusy(t('app.ocrProgress', { m })));
      if (!lines.length) {
        toast(t('app.ocrNoText'));
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const s = fitScale * (zoom / 100);
      const vp = makeViewport({ x: page.bx, y: page.by, w: page.w, h: page.h }, s, 0);
      const ctx = el.getContext('2d', { willReadFrequently: true });
      const sample = (px0: number, py0: number, px1: number, py1: number): string => {
        if (!ctx) return '#ffffff';
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let gx = 0; gx < 5; gx++) {
          for (let gy = 0; gy < 3; gy++) {
            const sx = Math.min(el.width - 2, Math.max(1, Math.round(px0 + ((px1 - px0) * gx) / 4)));
            const sy = Math.min(el.height - 2, Math.max(1, Math.round(py0 + ((py1 - py0) * gy) / 2)));
            const d = ctx.getImageData(sx, sy, 1, 1).data;
            r += d[0];
            g += d[1];
            b += d[2];
            n++;
          }
        }
        const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
        return `#${hex(r)}${hex(g)}${hex(b)}`;
      };
      const toContent = (px: number, py: number) => cssToContent(vp, { x: px / dpr, y: py / dpr });
      let added = 0;
      for (const ln of lines) {
        const tl = toContent(ln.x0, ln.y0);
        const br = toContent(ln.x1, ln.y1);
        const x = Math.max(0, Math.min(tl.x, br.x));
        const y = Math.max(0, Math.min(tl.y, br.y));
        const w = Math.min(page.w - x, Math.abs(br.x - tl.x));
        const h = Math.min(page.h - y, Math.abs(br.y - tl.y));
        if (w < 3 || h < 3) continue;
        const ann: Annotation = {
          id: uid(),
          pageId: page.id,
          type: 'edit',
          x,
          y,
          w,
          h,
          text: ln.text,
          origText: ln.text,
          size: Math.max(5, Math.min(40, h * 0.85)),
          color: '#17171b',
          bg: sample(ln.x0, ln.y0, ln.x1, ln.y1),
        };
        dispatch({ type: 'annAdd', ann });
        added++;
      }
      toast(t('app.ocrDone', { count: added }));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    } finally {
      setOcrBusy('');
    }
  }, [doc.pages, currentPageId, rotationFor, fitScale, zoom, toast, ocrLang]);

  const deletePage = useCallback(
    (id: string) => {
      const idx = doc.pages.findIndex((pg) => pg.id === id);
      if (idx < 0) return;
      dispatch({ type: 'deletePage', pageId: id });
      if (currentPageId === id) {
        const next = doc.pages[idx + 1] ?? doc.pages[idx - 1];
        setCurrentPageId(next?.id ?? null);
      }
      if (selectedId && doc.anns.some((a) => a.pageId === id && a.id === selectedId)) setSelectedId(null);
      toast(t('app.pageDeleted'));
    },
    [doc.pages, currentPageId, selectedId, doc.anns, toast],
  );

  const dupPage = useCallback(
    (id: string) => {
      dispatch({ type: 'duplicatePage', pageId: id });
      toast(t('app.pageDuplicated'));
    },
    [toast],
  );

  const onReorder = useCallback(
    (fromId: string, toId: string) => {
      dispatch({ type: 'reorder', fromId, toId });
      toast(t('app.pagesReordered'));
    },
    [toast],
  );

  /* ---------------- annotation ops ---------------- */
  const addAnn = useCallback(
    (ann: Annotation) => {
      dispatch({ type: 'annAdd', ann });
      setSelectedId(ann.id);
    },
    [],
  );
  const updAnn = useCallback((id: string, patch: Partial<Annotation>) => dispatch({ type: 'annUpd', id, patch }), []);
  const delAnn = useCallback(
    (id: string) => {
      dispatch({ type: 'annDel', id });
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId],
  );

  const getNextNoteN = useCallback(() => ++noteCounter.current, []);

  /* ---------------- signature / image placement ---------------- */
  const placeSpecialAt = useCallback(
    (kind: 'sign' | 'image', pt: Point, pageId: string, dataUrl: string, aspect: number, label: string) => {
      const page = doc.pages.find((p) => p.id === pageId);
      if (!page) return;
      const isSign = kind === 'sign';
      let w = isSign ? Math.min(170, page.w * 0.4) : 200;
      if (!isSign) w = Math.min(240, page.w * 0.7);
      let h = Math.max(12, w / aspect);
      if (h > page.h * 0.45) {
        h = page.h * 0.45;
        w = h * aspect;
      }
      let x = pt.x - w / 2;
      let y = pt.y - h / 2;
      x = Math.max(2, Math.min(x, page.w - w - 2));
      y = Math.max(2, Math.min(y, page.h - h - 2));
      const ann: Annotation = {
        id: uid(),
        pageId,
        type: 'image',
        x,
        y,
        w,
        h,
        dataUrl,
        label,
      };
      dispatch({ type: 'annAdd', ann });
      setSelectedId(ann.id);
      if (isSign) {
        signRef.current = { dataUrl, w, h };
        setSignOpen(false);
        toast(t('app.signStamped'));
        setTool('select');
      } else {
        toast(t('app.imagePlaced'));
      }
    },
    [doc.pages],
  );

  const onPlaceSpecial = useCallback(
    (kind: 'sign' | 'image', pt: Point, pageId: string) => {
      if (kind === 'sign' && signRef.current) {
        placeSpecialAt(kind, pt, pageId, signRef.current.dataUrl, signRef.current.w / signRef.current.h, 'signature');
        return;
      }
      pendingSpecial.current = { kind, pt, pageId };
      if (kind === 'sign') setSignOpen(true);
      else imageInputRef.current?.click();
    },
    [placeSpecialAt],
  );

  const onImageChosen = useCallback(
    async (file: File | undefined) => {
      const pending = pendingSpecial.current;
      if (!file || !pending) return;
      const dataUrl = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = rej;
        fr.readAsDataURL(file);
      });
      const dims = await new Promise<{ w: number; h: number }>((res, rej) => {
        const im = new Image();
        im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = rej;
        im.src = dataUrl;
      });
      placeSpecialAt('image', pending.pt, pending.pageId, dataUrl, dims.w / dims.h, file.name);
      pendingSpecial.current = null;
    },
    [placeSpecialAt],
  );

  /* ---------------- fit & zoom ---------------- */
  const measureFit = useCallback(() => {
    const el = canvasAreaRef.current;
    if (!el) return;
    const maxW = doc.pages.reduce((m, p) => {
      const r = p.rot % 180 === 90 ? 90 : 0;
      const w = r ? p.h : p.w;
      return Math.max(m, w);
    }, 0);
    if (maxW <= 0) return;
    setFitScale(Math.min(3, Math.max(0.2, (el.clientWidth - 64) / maxW)));
  }, [doc.pages]);

  useEffect(() => {
    measureFit();
    const onResize = () => measureFit();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measureFit]);

  const scale = fitScale * (zoom / 100);

  /* ---------------- two-finger pinch-to-zoom (touch) ----------------
     One-finger pan stays native (the canvas scrolls; `touch-action: pan-x pan-y`
     in CSS keeps the browser from hijacking the gesture for page zoom while
     still delivering both pointers' events to us). When a second touch pointer
     lands we begin a pinch: zoom around the fingers' midpoint and keep the
     content under the midpoint pinned by counter-scrolling. The second
     pointerdown is stopped in the capture phase so the page sheets never see
     it (no half-drawn mark), and PageSheet's in-progress single-finger gesture
     is cancelled via pinchCancel. */
  const pinchRef = useRef<{
    pts: Map<number, { x: number; y: number }>;
    lastDist: number;
    lastZoom: number; // precise, unrounded — avoids rounding drift
    startZoom: number;
    startOx: number; // midpoint offset inside the page column (css px, start scale)
    startOy: number;
    mid: { x: number; y: number }; // last known midpoint, viewport px
    active: boolean;
  } | null>(null);

  const pinchDist = (m: Map<number, { x: number; y: number }>) => {
    const [a, b] = [...m.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const onCanvasPinchDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch') return;
    let st = pinchRef.current;
    if (!st) st = pinchRef.current = { pts: new Map(), lastDist: 0, lastZoom: zoom, startZoom: zoom, startOx: 0, startOy: 0, mid: { x: 0, y: 0 }, active: false };
    if (st.pts.has(e.pointerId)) return;
    st.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pts.size === 2) {
      e.stopPropagation();
      e.preventDefault();
      st.active = true;
      st.lastDist = pinchDist(st.pts);
      st.lastZoom = zoom;
      st.startZoom = zoom;
      // remember the content point under the midpoint (column css px at the
      // start scale) so it can be pinned there for the whole gesture
      const el = canvasAreaRef.current;
      const col = el?.querySelector('.page-column');
      const cr = col?.getBoundingClientRect();
      const [a, b] = [...st.pts.values()];
      st.startOx = cr ? (a.x + b.x) / 2 - cr.left : 0;
      st.startOy = cr ? (a.y + b.y) / 2 - cr.top : 0;
      st.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setPinchCancel((c) => c + 1);
    }
  };

  /** closed-loop focal pinning: nudge the scroll so the content point recorded
      at pinch start sits under the CURRENT midpoint. Measures the live layout
      each call, so it self-corrects even when React hasn't committed the
      latest zoom yet (pointermove outruns rendering). */
  const pinPinchFocal = (st: NonNullable<typeof pinchRef.current>) => {
    const el = canvasAreaRef.current;
    if (!el || !(st.startZoom > 0)) return;
    const col = el.querySelector('.page-column');
    if (!col) return;
    const appliedTotal = st.lastZoom / st.startZoom;
    const cr = col.getBoundingClientRect();
    const midXvp = st.mid.x;
    const midYvp = st.mid.y;
    // viewport-x where the column's left edge must sit for the recorded
    // content point to land under the midpoint at the current logical zoom
    el.scrollLeft -= midXvp - st.startOx * appliedTotal - cr.left;
    el.scrollTop -= midYvp - st.startOy * appliedTotal - cr.top;
  };

  const onCanvasPinchMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = pinchRef.current;
    if (!st || !st.active || !st.pts.has(e.pointerId)) return;
    st.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pts.size !== 2) return;
    const dist = pinchDist(st.pts);
    if (!(dist > 0) || !(st.lastDist > 0)) return;
    const factor = dist / st.lastDist;
    if (!Number.isFinite(factor) || factor === 1) return;
    const clamped = Math.min(400, Math.max(20, st.lastZoom * factor));
    st.lastDist = dist;
    const [a, b] = [...st.pts.values()];
    st.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (clamped !== st.lastZoom) {
      st.lastZoom = clamped;
      setZoom(Math.round(clamped));
    }
    pinPinchFocal(st);
  };

  const onCanvasPinchUp = (e: React.PointerEvent<HTMLElement>) => {
    const st = pinchRef.current;
    if (!st || !st.pts.has(e.pointerId)) return;
    st.pts.delete(e.pointerId);
    if (st.pts.size < 2) st.active = false;
    if (st.pts.size === 0) {
      // settle: one last closed-loop pin after React commits the final zoom,
      // fixing any residual from pointermoves that outran rendering
      const snap = { ...st, pts: new Map() };
      requestAnimationFrame(() => requestAnimationFrame(() => pinPinchFocal(snap)));
      pinchRef.current = null;
    }
  };

  /* ---------------- autosave / session restore ---------------- */
  const saveSession = useRef<number | null>(null);
  const hasDocNow = doc.pages.length > 0;
  useEffect(() => {
    if (!hasDocNow) return;
    if (!sessionAutosaveAllowed()) return; // memory-only mode: document state stays in memory
    if (saveSession.current) window.clearTimeout(saveSession.current);
    saveSession.current = window.setTimeout(() => {
      try {
        const blob: SessionBlob = {
          name: doc.name,
          at: Date.now(),
          files: doc.sources.map((s) => ({ id: s.id, name: s.name, b64: bytesToB64(s.bytes) })),
          pages: doc.pages.map((p) => ({ id: p.id, src: p.src, page: p.page, w: p.w, h: p.h, bx: p.bx, by: p.by, rot: p.rot })),
          anns: doc.anns,
          meta,
          formValues,
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(blob));
      } catch {
        /* quota — session too large to persist; acceptable */
      }
    }, 900);
    return () => {
      if (saveSession.current) window.clearTimeout(saveSession.current);
    };
  }, [doc, meta, formValues, hasDocNow, settings.memoryOnly]);
  useEffect(() => {
    if (currentPageId && !doc.pages.some((p) => p.id === currentPageId)) setCurrentPageId(null);
  }, [doc.pages, currentPageId]);
  // clear stale selection
  useEffect(() => {
    if (selectedId && !doc.anns.some((a) => a.id === selectedId)) setSelectedId(null);
  }, [doc.anns, selectedId]);

  /* ---------------- keyboard ---------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setLauncherOpen((v) => !v);
        return;
      }
      if (launcherOpen) {
        if (e.key === 'Escape') setLauncherOpen(false);
        return;
      }
      if (modal || signOpen) return;
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openInputRef.current?.click();
        return;
      }
      if (mod && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (hasDocNow) void printPdf();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        quickSave();
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) dispatch({ type: 'redo' });
        else dispatch({ type: 'undo' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
        return;
      }
      if (typing) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          delAnn(selectedId);
        }
        return;
      }
      if (e.key === 'Escape') {
        setSelectedId(null);
        return;
      }
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        setZoom((z) => Math.min(400, Math.round(z * 1.2)));
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(20, Math.round(z / 1.2)));
        return;
      }
      if (e.key === '0') {
        setZoom(100);
      }
      // single-key tool shortcuts (V/E/T/H/… as shown on the rail)
      const shortcutTool = TOOL_SHORTCUTS[e.key.toLowerCase()];
      if (shortcutTool && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setTool(shortcutTool);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, signOpen, launcherOpen, selectedId, delAnn, quickSave, hasDocNow, printPdf]);

  /* ---------------- drag & drop ---------------- */
  const onGlobalDrop = useCallback(
    async (e: React.DragEvent, mode: 'open' | 'merge') => {
      e.preventDefault();
      setDropState('none');
      const file = e.dataTransfer.files?.[0];
      if (!file) return;
      if (!/\.pdf$/i.test(file.name)) {
        toast(t('app.dropPdfOnly'));
        return;
      }
      if (mode === 'open') await openFile(file);
      else await mergeFile(file);
    },
    [openFile, mergeFile, toast],
  );

  /* ================= render ================= */
  const hasDoc = doc.pages.length > 0;
  const undoCount = model.past.length;
  const redoCount = model.future.length;
  const currentIndex = currentPageId ? doc.pages.findIndex((p) => p.id === currentPageId) : -1;

  return (
    <div className="app">
      <StudioBar onOpenLauncher={() => setLauncherOpen(true)} />
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">
            <Icon.logo />
          </span>
          <span className="brand-name">
            PDF Studio
            <small>
              <a href="https://navigatorslab.com/" className="brand-home-link">
                by NavigatorsLab
              </a>
            </small>
          </span>
        </div>

        {!hasDoc ? (
          <span
            className="local-ram-pill"
            title="100% client-side: pdf-lib, pdfjs-dist, and Tesseract WASM execute strictly inside local browser memory — works offline with 0 bytes uploaded."
          >
            <span className="local-ram-dot" aria-hidden="true" />
            Local RAM · 0 Uploads
          </span>
        ) : null}

        {hasDoc ? (
          <>
            <div className="docname" title={doc.name}>
              <Icon.file />
              <span>{doc.name}</span>
              <b>{t('app.pagesShort', { count: doc.pages.length })}</b>
            </div>
            <div className="tb-sep" />
            <button className="tb-btn" onClick={() => openInputRef.current?.click()} title={t('app.openTitle')}>
              <Icon.open /> {t('app.open')}
            </button>
            <button className="tb-btn" onClick={() => mergeInputRef.current?.click()} title={t('app.mergeTitle')}>
              <Icon.plus /> {t('app.merge')}
            </button>
            <div className="tb-sep" />
            <button className="tb-btn icon" disabled={!undoCount} onClick={() => dispatch({ type: 'undo' })} title={t('app.undo')}>
              <Icon.undo />
            </button>
            <button className="tb-btn icon" disabled={!redoCount} onClick={() => dispatch({ type: 'redo' })} title={t('app.redo')}>
              <Icon.redo />
            </button>
            <button className="tb-btn icon zoom-mobile" onClick={() => setZoom((z) => Math.max(20, Math.round(z * 0.8)))} title={t('app.zoomOut')}>
              −
            </button>
            <button className="tb-btn icon zoom-mobile" onClick={() => setZoom((z) => Math.min(400, Math.round(z * 1.25)))} title={t('app.zoomIn')}>
              +
            </button>
            <span className="tb-spacer" />
            <input
              className="search-box"
              type="search"
              placeholder={t('app.searchPh')}
              value={searchState?.q ?? ''}
              onChange={(e) => {
                const q = e.target.value;
                if (!q.trim()) setSearchState(null);
                else void runSearch(q);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  gotoMatch(e.shiftKey ? -1 : 1);
                }
              }}
            />
            {searchState && (
              <span className="search-count">
                {searchState.busy ? '…' : searchState.matches.length ? `${searchState.idx + 1}/${searchState.matches.length}` : '0'}
              </span>
            )}
            <button className="tb-btn collapsible" onClick={() => setModal('forms')} title={t('app.formsTitle')}>
              <Icon.check /> {t('app.forms')}
            </button>
            <button className="tb-btn collapsible" onClick={() => setModal('compare')} title={t('app.compareTitle')}>
              <Icon.copy /> {t('app.compare')}
            </button>
            <button className="tb-btn icon collapsible" onClick={() => setModal('ai')} title={t('app.aiTitle')}>
              <Icon.sparkle />
            </button>
            <button className="tb-btn icon collapsible" onClick={() => setModal('help')} title={t('app.help')}>
              <Icon.info />
            </button>
            <button className="tb-btn icon collapsible" onClick={() => void printPdf()} title={t('app.printTitle')}>
              <Icon.print />
            </button>
            <button
              className={`tb-btn icon collapsible ${styleOpen ? 'active' : ''}`}
              onClick={() => setStyleOpen((v) => !v)}
              title={t('app.styleTitle')}
            >
              <Icon.palette />
            </button>
            <button className="tb-btn icon collapsible" onClick={() => setModal('export')} title={t('app.exportTitle')}>
              <Icon.props />
            </button>
            {lastReceipt ? (
              <button
                type="button"
                className="tb-btn collapsible"
                onClick={() => downloadRedactionReceipt(lastReceipt)}
                title="Download verifiable SHA-256 zero-upload redaction compliance receipt (REDACTION_RECEIPT.json)"
              >
                ✓ Receipt JSON
              </button>
            ) : null}
            <button className="tb-btn icon save-icon-btn" onClick={quickSave} title={t('app.saveTitle')}>
              <Icon.download />
            </button>
            <button className="btn primary save-cta" onClick={quickSave}>
              <Icon.download /> {t('app.save')}
            </button>
          </>
        ) : (
          <>
            <span className="tb-spacer" />
            <button className="tb-btn" onClick={() => setModal('help')} title={t('app.help')}>
              <Icon.info /> {t('app.help')}
            </button>
          </>
        )}
        <select
          className="lang-select"
          value={lang}
          onChange={(e) => setLanguage(e.target.value)}
          title={t('app.language')}
          aria-label={t('app.language')}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </header>

      {!hasDoc ? (
        <Landing
          busy={!!busy}
          onOpen={() => openInputRef.current?.click()}
          onDemo={loadDemo}
          onImages={() => newPdfInputRef.current?.click()}
          saved={savedSession}
          onRestore={() => void restoreSession()}
          onForget={forgetSession}
          onDropFile={(e) => {
            void onGlobalDrop(e, 'open');
          }}
        />
      ) : (
        <div className="app-body">
          <ToolRail tool={tool} onTool={setTool} />
          <ThumbStrip
            pages={doc.pages}
            proxies={proxiesRef.current}
            currentId={currentPageId}
            rotationFor={rotationFor}
            onGoTo={onGoTo}
            onReorder={onReorder}
            onRotate={rotatePage}
            onFlip={flipPage}
            onDelete={deletePage}
            onDuplicate={dupPage}
            onInsertBlank={(afterId) => addBlankAfter(afterId)}
            onAddBlankAtEnd={() => addBlankAfter(null)}
          />

          <main
            className="canvas-area"
            data-tool={tool}
            ref={canvasAreaRef}
            onPointerDownCapture={onCanvasPinchDown}
            onPointerMove={onCanvasPinchMove}
            onPointerUp={onCanvasPinchUp}
            onPointerCancel={onCanvasPinchUp}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                setZoom((z) => Math.min(400, Math.max(20, Math.round(z * (e.deltaY < 0 ? 1.1 : 0.9)))));
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setDropState('over');
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setDropState('none');
            }}
            onDrop={(e) => {
              if (dropState === 'over') {
                void onGlobalDrop(e, 'merge');
              }
            }}
          >
            {sidewaysPages.length > 0 && (
              <div className="normalize-banner">
                <span>📱 {sidewaysPages.length} page(s) carry rotation metadata and are not shown upright.</span>
                <button className="btn primary tiny" onClick={makePagesUpright}>
                  Turn upright
                </button>
                <button className="btn ghost tiny" onClick={() => setRotNoticeDismissed(true)}>
                  Not now
                </button>
              </div>
            )}
            <div className="page-column">
              {doc.pages.map((p, i) => (
                <PageSheet
                  key={p.id}
                  page={p}
                  index={i}
                  proxy={p.src ? (proxiesRef.current.get(p.src) ?? null) : null}
                  scale={scale}
                  rotation={p.src ? rotationFor(p) : 0}
                  anns={doc.anns.filter((a) => a.pageId === p.id)}
                  searchHits={(searchState?.matches ?? []).filter((m) => m.pageId === p.id).map((m) => m.rect)}
                  formFields={
                    showFormWidgets && p.src
                      ? (formFieldsBySource.get(p.src) ?? [])
                          .filter((f) => f.pageIndex === p.page)
                          .map((f) => ({
                            name: f.name,
                            kind: f.kind,
                            rect: f.rect,
                            filled: f.kind === 'checkbox' ? formValues[p.src!]?.[f.name] === true : String(formValues[p.src!]?.[f.name] ?? '').length > 0,
                            focused: focusedFormField === f.name,
                          }))
                      : undefined
                  }
                  onFormFieldClick={(name) => {
                    setFocusedFormField(name);
                    setModal('forms');
                    setTimeout(() => {
                      document.querySelector(`[data-field="${CSS.escape(name)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }, 60);
                  }}
                  tool={tool}
                  settings={settings}
                  selectedId={selectedId}
                  isCurrent={p.id === currentPageId}
                  onSetCurrent={setCurrentPageId}
                  onSelect={setSelectedId}
                  onAdd={addAnn}
                  onUpd={updAnn}
                  onDel={delAnn}
                  getNextNoteN={getNextNoteN}
                  onPlaceSpecial={onPlaceSpecial}
                  externalCancel={pinchCancel}
                />
              ))}
              <button className="add-page-bottom" onClick={() => addBlankAfter(null)}>
                <Icon.plus /> Add blank page at end
              </button>
            </div>
            <div className="empty-hint-space" />
          </main>

          <Inspector
            tool={tool}
            settings={settings}
            onSettings={setSettings}
            selected={selectedAnn}
            onUpd={updAnn}
            onDel={delAnn}
            onOcr={() => void runOcrOnCurrent()}
            ocrBusy={ocrBusy}
            ocrLang={ocrLang}
            setOcrLang={(l) => {
              setOcrLang(l);
              try {
                localStorage.setItem(OCR_LANG_KEY, l);
              } catch {
                /* private mode — default next time */
              }
            }}
            drawerOpen={styleOpen}
            onDrawerClose={() => setStyleOpen(false)}
          />

          {dropState === 'over' && (
            <div
              className="drop-veil"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => void onGlobalDrop(e, 'merge')}
              onClick={() => setDropState('none')}
            >
              <div className="drop-card" onClick={(e) => e.stopPropagation()}>
                <h2>{t('app.dropTitle')}</h2>
                <p>{t('app.dropBody')}</p>
                <p className="muted small"><Trans i18nKey="app.dropReplace" components={{ b: <b /> }} /></p>
                <div className="drop-actions">
                  <button className="btn ghost" onClick={() => setDropState('none')}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {hasDoc && (
        <footer className="statusbar">
          <span className="st-left">
            {currentIndex >= 0 ? t('app.pageOf', { a: currentIndex + 1, b: doc.pages.length }) : t('app.pagesCount', { count: doc.pages.length })}
            {' · '}
            {t('app.marks', { count: doc.anns.length })}
            {' · '}
            tool: <b>{t(`tools.${tool}.label`)}</b>
            {tool === 'edit' && (
              <button className="mini-btn ocr-mini" disabled={!!ocrBusy} onClick={() => void runOcrOnCurrent()}>
                {ocrBusy ? '…' : t('app.ocrPage')}
              </button>
            )}
          </span>
          <span className="st-right">
            <span className="privacy-chip">{t('app.privateChip')}</span>
            <a
              className="mini-btn suite-link"
              href="https://navigatorslab.com/reimagine/"
              target="_blank"
              rel="noreferrer"
              title={t('app.reimagineTitle')}
            >
              {t('app.reimagine')}
            </a>
            <button className="mini-btn" onClick={() => setZoom((z) => Math.max(20, Math.round(z * 0.8)))} title={t('app.zoomOut')}>
              −
            </button>
            <button className="mini-btn pct" onClick={() => setZoom(100)} title={t('app.fitWidth')}>
              {Math.round(zoom)}%
            </button>
            <button className="mini-btn" onClick={() => setZoom((z) => Math.min(400, Math.round(z * 1.25)))} title={t('app.zoomIn')}>
              +
            </button>
          </span>
        </footer>
      )}

      {/* hidden file inputs */}
      <input
        ref={openInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      <input
        ref={mergeInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void mergeFile(f);
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void onImageChosen(f);
        }}
      />
      <input
        ref={newPdfInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) void openImages(files);
        }}
      />

      {modal === 'export' && (
        <ExportDialog fileName={doc.name} pageCount={doc.pages.length} pageAspect={doc.pages[0] ? doc.pages[0].w / Math.max(1, doc.pages[0].h) : 8.5 / 11} meta={meta} stamps={exportStamps} setStamps={setExportStamps} onExport={(p) => void doExport(p)} onSplit={(p) => void doSplit(p)} onPagePng={() => void downloadPagePng()} onClose={() => setModal(null)} />
      )}
      {modal === 'help' && (
        <HelpModal
          onClose={() => setModal(null)}
          memoryOnly={settings.memoryOnly === true}
          onMemoryOnly={setMemoryOnly}
          onClearSaved={forgetSession}
        />
      )}
      {modal === 'compare' && <CompareDialog onClose={() => setModal(null)} />}
      {modal === 'forms' && (
        <FormsDialog
          docName={doc.name}
          sources={doc.sources}
          pages={doc.pages}
          values={formValues}
          onChange={setFormValue}
          onJump={(i) => {
            const p = doc.pages[i];
            if (p) onGoTo(p.id);
          }}
          onExport={() => void exportFlattenedForms()}
          showOnPages={showFormWidgets}
          onToggleShow={(v) => setShowFormWidgets(v)}
          focusedField={focusedFormField}
          onClose={() => {
            setFocusedFormField(null);
            setModal(null);
          }}
        />
      )}
      {modal === 'ai' && <AIDialog docName={doc.name} getContext={gatherContext} onClose={() => setModal(null)} />}
      {signOpen && (
        <SignPadModal
          onSave={(dataUrl) => {
            const dims = new Image();
            dims.src = dataUrl;
            dims.onload = () => {
              const pending = pendingSpecial.current;
              if (pending) placeSpecialAt('sign', pending.pt, pending.pageId, dataUrl, dims.naturalWidth / dims.naturalHeight, 'signature');
              pendingSpecial.current = null;
            };
          }}
          onClose={() => {
            setSignOpen(false);
            pendingSpecial.current = null;
          }}
        />
      )}

      {busy && (
        <div className="busy-veil">
          <div className="busy-card">
            <span className="spinner" />
            {busy}
          </div>
        </div>
      )}

      <QuickLauncher
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        onSelectTool={(nextTool) => {
          setTool(nextTool);
          toast(`Switched to ${t(`tools.${nextTool}.label`)}`);
        }}
      />

      <PostExportStrip />

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
