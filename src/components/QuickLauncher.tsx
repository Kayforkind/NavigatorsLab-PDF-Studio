import { useEffect, useMemo, useRef, useState } from 'react';
import type { ToolId } from '../types';

export interface QuickLaunchItem {
  id: string;
  label: string;
  group: 'PDF Studio' | '24 Browser Tools' | 'Intelligence & Studio';
  hint: string;
  keywords: string;
  href?: string;
  toolId?: ToolId;
}

const LAUNCH_ITEMS: ReadonlyArray<QuickLaunchItem> = [
  { id: 'pdf-redact', label: 'Redact PDF Permanently (+ SHA-256 Receipt)', group: 'PDF Studio', hint: 'Tool B', keywords: 'redact black box hipaa legal ssn pii sanitize', toolId: 'redact' },
  { id: 'pdf-edit', label: 'Edit Existing PDF Text In-Place', group: 'PDF Studio', hint: 'Tool E', keywords: 'edit text typo replace line offline', toolId: 'edit' },
  { id: 'pdf-sign', label: 'Sign PDF Offline (Draw or Stamp)', group: 'PDF Studio', hint: 'Tool G', keywords: 'sign signature contract nda initials', toolId: 'sign' },
  { id: 'pdf-highlight', label: 'Highlight & Annotate PDF Pages', group: 'PDF Studio', hint: 'Tool H', keywords: 'highlight marker note comment review', toolId: 'highlight' },
  { id: 'pdf-forms', label: 'Fill PDF Form Fields & Checkboxes', group: 'PDF Studio', hint: 'Tool F', keywords: 'form fill checkbox field acroform', toolId: 'formtext' },
  { id: 'tool-exif', label: 'Photo Privacy Kit (Strip EXIF GPS)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'exif gps photo strip camera metadata jpg png webp', href: 'https://navigatorslab.com/tools/exif.html' },
  { id: 'tool-metadata', label: 'Metadata Checker (PDF / DOCX / Image)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'metadata author audit docx pdf xlsx exif inspect', href: 'https://navigatorslab.com/tools/metadata.html' },
  { id: 'tool-shrink', label: 'Image Shrinker & WebP Compressor', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'compress resize shrink image webp jpg png', href: 'https://navigatorslab.com/tools/shrink.html' },
  { id: 'tool-pdfpages', label: 'PDF Pages (Fast Merge / Split / Rotate)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'merge split reorder rotate pages pdf', href: 'https://navigatorslab.com/tools/pdfpages.html' },
  { id: 'tool-ocr', label: 'Receipt OCR → Text & CSV (Local WASM)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'ocr scan receipt tesseract csv text extract', href: 'https://navigatorslab.com/tools/ocr.html' },
  { id: 'tool-scan', label: 'Document Scanner & Perspective Crop', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'scan camera document crop straighten pdf', href: 'https://navigatorslab.com/tools/scan.html' },
  { id: 'tool-sign', label: 'E-Sign Pad (Transparent Signature PNG)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'signature draw png transparent ink sign', href: 'https://navigatorslab.com/tools/sign.html' },
  { id: 'tool-receipts', label: 'Receipts-to-PDF Expense Bundler', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'receipts expense pdf bundle reimbursement', href: 'https://navigatorslab.com/tools/receipts.html' },
  { id: 'tool-invoice', label: 'Invoice PDF Generator', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'invoice billing pdf freelance generator', href: 'https://navigatorslab.com/tools/invoice.html' },
  { id: 'tool-textdiff', label: 'Text & Code Diff Checker', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'diff compare text contract json code', href: 'https://navigatorslab.com/tools/textdiff.html' },
  { id: 'tool-audio', label: 'Audio Trimmer (MP3 / WAV Waveform)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'audio trim cut mp3 wav voice memo', href: 'https://navigatorslab.com/tools/audio.html' },
  { id: 'tool-qr', label: 'Offline QR Code Generator (SVG / PNG)', group: '24 Browser Tools', hint: '0 Uploads', keywords: 'qr wifi vcard svg png barcode', href: 'https://navigatorslab.com/tools/qr.html' },
  { id: 'tool-breach', label: 'Password Breach Check (k-Anonymity)', group: '24 Browser Tools', hint: 'Local SHA-1', keywords: 'password breach pwned security check', href: 'https://navigatorslab.com/tools/breachcheck.html' },
  { id: 'tool-all', label: 'Browse All 24 Offline Browser Utilities', group: '24 Browser Tools', hint: 'Suite Hub', keywords: 'all tools utilities suite pwa offline', href: 'https://navigatorslab.com/tools/' },
  { id: 'nav-studio', label: 'NavigatorsLab Studio Home', group: 'Intelligence & Studio', hint: 'navigatorslab.com', keywords: 'home studio flagships architecture', href: 'https://navigatorslab.com/' },
  { id: 'nav-insights', label: 'Navigators Insights — Multi-Source News', group: 'Intelligence & Studio', hint: '4-Col Splits', keywords: 'insights news synthesis trends podcast maya liam', href: 'https://insights.navigatorslab.com/' },
  { id: 'nav-predictions', label: 'Navigators Predictions — Kalshi & Polymarket', group: 'Intelligence & Studio', hint: 'SHA-256 Ledger', keywords: 'predictions kalshi polymarket odds brier debate', href: 'https://predictions.navigatorslab.com/' },
  { id: 'nav-challenge', label: 'Beat the Engine — Daily 3-Market Challenge', group: 'Intelligence & Studio', hint: 'Daily Game', keywords: 'challenge game daily beat engine brier streak', href: 'https://predictions.navigatorslab.com/challenge' },
  { id: 'nav-arch', label: '$0/mo Cloudflare Edge Architecture Postmortem', group: 'Intelligence & Studio', hint: 'Engineering', keywords: 'architecture postmortem zero dollar cloudflare workers d1', href: 'https://navigatorslab.com/engineering/zero-dollar-edge-architecture' },
];

export function filterLaunchItems(query: string): QuickLaunchItem[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...LAUNCH_ITEMS];
  return LAUNCH_ITEMS.filter((item) => {
    const hay = `${item.label} ${item.group} ${item.hint} ${item.keywords}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
}

interface QuickLauncherProps {
  open: boolean;
  onClose: () => void;
  onSelectTool: (tool: ToolId) => void;
}

export function QuickLauncher({ open, onClose, onSelectTool }: QuickLauncherProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => filterLaunchItems(query), [query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const activate = (item: QuickLaunchItem | undefined) => {
    if (!item) return;
    onClose();
    if (item.toolId) {
      onSelectTool(item.toolId);
      return;
    }
    if (item.href) {
      window.location.href = item.href;
    }
  };

  return (
    <div
      className="nl-ql-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="NavigatorsLab Quick Utility Launcher"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nl-ql-panel">
        <div className="nl-ql-head">
          <input
            ref={inputRef}
            type="search"
            className="nl-ql-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any PDF tool, 24 local utilities, Insights, or Predictions…"
            aria-label="Search NavigatorsLab utilities"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, items.length - 1), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                activate(items[activeIdx]);
              }
            }}
          />
          <button type="button" className="nl-ql-esc" onClick={onClose}>
            Esc
          </button>
        </div>
        <div className="nl-ql-list" role="listbox">
          {items.length === 0 ? (
            <div className="nl-ql-empty">No matching tool or surface — try &ldquo;redact&rdquo;, &ldquo;exif&rdquo;, &ldquo;ocr&rdquo;, or &ldquo;challenge&rdquo;.</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`nl-ql-row${idx === activeIdx ? ' active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => activate(item)}
              >
                <span className="nl-ql-main">
                  <span className="nl-ql-group">{item.group}</span>
                  <span className="nl-ql-label">{item.label}</span>
                </span>
                <span className="nl-ql-hint">{item.hint}</span>
              </button>
            ))
          )}
        </div>
        <div className="nl-ql-foot">
          <span>↑↓ Navigate · Enter Launch · Esc Close</span>
          <span>100% Local RAM · Zero Uploads</span>
        </div>
      </div>
    </div>
  );
}
