import { useEffect, useRef, useState } from 'react';
import { downloadRedactionReceipt, type RedactionReceipt } from '../lib/redactionReceipt';
import { getChainTargetsForFile, stashChainFile } from '../lib/localChain';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const MUTE_KEY = 'nl_pdf_export_strip_mute_until';
const SESSION_ACTED_KEY = 'nl_pdf_export_strip_acted';

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    nav.standalone === true
  );
}

function isMuted(): boolean {
  try {
    if (sessionStorage.getItem(SESSION_ACTED_KEY) === '1') return true;
    const until = Number(localStorage.getItem(MUTE_KEY) || '0');
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

/**
 * Zero-Interruption Post-Export Confirmation Strip for PDF Studio.
 * - Listens for `nl-pdf-exported` events dispatched *after* synchronous file download.
 * - Uses a 600ms trailing debounce so multi-page `doSplit` bursts collapse into ONE calm banner.
 * - Captures `beforeinstallprompt` for 1-click desktop/Android offline PWA installation, with
 *   progressive Bookmark (⌘D / Ctrl+D) + Copy Tool Link fallbacks for Safari/Firefox.
 */
export function PostExportStrip() {
  const [visibleCount, setVisibleCount] = useState<number>(0);
  const [receipt, setReceipt] = useState<RedactionReceipt | null>(null);
  const [lastExport, setLastExport] = useState<{ blob: Blob; filename: string } | null>(null);
  const [chainingTo, setChainingTo] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState<boolean>(false);
  const [bmTip, setBmTip] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const burstRef = useRef<number>(0);
  const pendingReceiptRef = useRef<RedactionReceipt | null>(null);
  const pendingExportRef = useRef<{ blob: Blob; filename: string } | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptRef.current = e as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      setCanInstall(false);
    };
    const onExported = (ev: Event) => {
      const detail = (ev as CustomEvent<{ receipt?: RedactionReceipt; blob?: Blob; filename?: string }>).detail;
      const incomingReceipt = detail?.receipt ?? null;
      if (incomingReceipt) {
        pendingReceiptRef.current = incomingReceipt;
      }
      if (detail?.blob && detail?.filename) {
        pendingExportRef.current = { blob: detail.blob, filename: detail.filename };
      }
      if (!incomingReceipt && isMuted()) return;
      burstRef.current += 1;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        const count = burstRef.current;
        const latestReceipt = pendingReceiptRef.current;
        const latestExport = pendingExportRef.current;
        burstRef.current = 0;
        pendingReceiptRef.current = null;
        pendingExportRef.current = null;
        debounceTimerRef.current = null;
        if (!latestReceipt && isMuted()) return;
        setVisibleCount(count);
        setReceipt(latestReceipt);
        setLastExport(latestExport);
        setChainingTo(null);
        setBmTip(false);
        setCopied(false);
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
        }
        hideTimerRef.current = window.setTimeout(() => {
          setVisibleCount(0);
        }, latestReceipt ? 22_000 : isStandalonePwa() ? 6000 : 14_000);
      }, 600);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('nl-pdf-exported', onExported);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('nl-pdf-exported', onExported);
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  if (visibleCount <= 0) return null;

  const standalone = isStandalonePwa();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  const shortcut = isMac ? '⌘D' : 'Ctrl+D';

  const dismiss = (mute24h: boolean) => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setVisibleCount(0);
    if (mute24h) {
      try {
        localStorage.setItem(MUTE_KEY, String(Date.now() + 86_400_000));
      } catch {
        /* ignore */
      }
    }
  };

  const handleInstall = async () => {
    const p = deferredPromptRef.current;
    if (!p) return;
    try {
      await p.prompt();
      await p.userChoice;
    } catch {
      /* ignore */
    }
    deferredPromptRef.current = null;
    setCanInstall(false);
    try {
      sessionStorage.setItem(SESSION_ACTED_KEY, '1');
    } catch {
      /* ignore */
    }
    dismiss(false);
  };

  const handleBookmark = () => {
    setBmTip(true);
    try {
      sessionStorage.setItem(SESSION_ACTED_KEY, '1');
    } catch {
      /* ignore */
    }
    window.setTimeout(() => setBmTip(false), 3000);
  };

  const handleCopy = async () => {
    const cleanUrl = window.location.href.split('#')[0];
    let ok = false;
    try {
      await navigator.clipboard.writeText(cleanUrl);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = cleanUrl;
        ta.style.cssText = 'position:fixed;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      try {
        sessionStorage.setItem(SESSION_ACTED_KEY, '1');
      } catch {
        /* ignore */
      }
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const chainTargets = lastExport
    ? getChainTargetsForFile(lastExport.filename, lastExport.blob.type, 'pdf-studio')
    : [];

  const handleChain = async (targetId: string, href: string) => {
    if (!lastExport || chainingTo) return;
    setChainingTo(targetId);
    const ok = await stashChainFile(lastExport.blob, lastExport.filename, 'pdf-studio');
    if (ok) {
      window.location.href = href;
    } else {
      setChainingTo(null);
      window.location.href = href.replace(/([?&])handoff=1&?/, '$1').replace(/[?&]$/, '');
    }
  };

  return (
    <div className="nl-export-strip" role="status" aria-live="polite">
      <div className="nl-export-msg">
        <span className="nl-export-check" aria-hidden="true">✓</span>
        <span>
          <strong>
            {receipt
              ? `Verified 0 leaks (${receipt.redactionVerification.regions} redaction${receipt.redactionVerification.regions === 1 ? '' : 's'})`
              : visibleCount > 1
                ? `${visibleCount} files processed 100% in local RAM`
                : 'Processed 100% in local RAM'}
          </strong>{' '}
          — 0 bytes uploaded.
        </span>
      </div>
      <div className="nl-export-actions">
        {receipt ? (
          <button
            type="button"
            className="nl-exp-btn primary"
            onClick={() => downloadRedactionReceipt(receipt)}
            title="Download verifiable SHA-256 zero-upload compliance certificate"
          >
            ⬇ REDACTION_RECEIPT.json
          </button>
        ) : null}
        {chainTargets.map((target) => (
          <button
            key={target.id}
            type="button"
            className="nl-exp-btn nl-exp-chain"
            disabled={chainingTo !== null}
            onClick={() => void handleChain(target.id, target.href)}
            title="Transfer output directly in local browser IndexedDB — 0 bytes uploaded"
          >
            {chainingTo === target.id ? 'Transferring…' : target.label}
          </button>
        ))}
        {!standalone && canInstall ? (
          <button type="button" className="nl-exp-btn primary" onClick={() => void handleInstall()}>
            Install Offline App
          </button>
        ) : !standalone ? (
          <button type="button" className="nl-exp-btn" onClick={handleBookmark}>
            {bmTip ? `Press ${shortcut} to save` : `Bookmark (${shortcut})`}
          </button>
        ) : null}
        <button type="button" className="nl-exp-btn" onClick={() => void handleCopy()}>
          {copied ? 'Link Copied ✓' : 'Copy Tool Link'}
        </button>
        <button
          type="button"
          className="nl-exp-close"
          aria-label="Dismiss confirmation bar for 24 hours"
          onClick={() => dismiss(true)}
        >
          ×
        </button>
      </div>
    </div>
  );
}
