/**
 * Same-origin IndexedDB Local-RAM Tool Chaining (`navigatorslab_local_chain_v1`).
 *
 * Passes files directly between https://navigatorslab.com/, /pdf-studio/, and /tools/*
 * without uploading a single byte over the network. Entries expire after 10 minutes
 * and are deleted immediately on consumption.
 */

export const CHAIN_DB_NAME = 'navigatorslab_local_chain_v1';
export const CHAIN_STORE_NAME = 'handoff';
export const CHAIN_KEY = 'latest';
export const CHAIN_TTL_MS = 10 * 60 * 1000;
export const CHAIN_MAX_BYTES = 120 * 1024 * 1024;

export interface ChainRecord {
  name: string;
  type: string;
  bytes: ArrayBuffer;
  sourceTool: string;
  createdAt: number;
}

export interface ChainTarget {
  id: string;
  label: string;
  href: string;
}

export function getChainTargetsForFile(
  filename: string,
  mimeType = '',
  currentTool = 'pdf-studio',
): ChainTarget[] {
  const lower = filename.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lower.endsWith('.pdf');
  const isImg =
    mimeType.startsWith('image/') ||
    /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(lower);

  const targets: ChainTarget[] = [];
  if (isPdf) {
    if (currentTool !== 'pdf-studio') {
      targets.push({
        id: 'pdf-studio',
        label: 'Redact in PDF Studio →',
        href: '/pdf-studio/?handoff=1&tool=redact',
      });
    }
    if (currentTool !== 'metadata') {
      targets.push({
        id: 'metadata',
        label: 'Audit Metadata →',
        href: '/tools/metadata.html?handoff=1',
      });
    }
    if (currentTool !== 'pdfpages') {
      targets.push({
        id: 'pdfpages',
        label: 'Reorder Pages →',
        href: '/tools/pdfpages.html?handoff=1',
      });
    }
  } else if (isImg) {
    if (currentTool !== 'exif') {
      targets.push({
        id: 'exif',
        label: 'Strip EXIF GPS →',
        href: '/tools/exif.html?handoff=1',
      });
    }
    if (currentTool !== 'shrink') {
      targets.push({
        id: 'shrink',
        label: 'Compress Image →',
        href: '/tools/shrink.html?handoff=1',
      });
    }
    if (currentTool !== 'ocr') {
      targets.push({
        id: 'ocr',
        label: 'OCR to Text/CSV →',
        href: '/tools/ocr.html?handoff=1',
      });
    }
    if (currentTool !== 'pdf-studio') {
      targets.push({
        id: 'pdf-studio',
        label: 'Convert to PDF →',
        href: '/pdf-studio/?handoff=1',
      });
    }
  }
  return targets.slice(0, 3);
}

function openChainDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CHAIN_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CHAIN_STORE_NAME)) {
          db.createObjectStore(CHAIN_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function stashChainFile(
  blob: Blob,
  filename: string,
  sourceTool: string,
): Promise<boolean> {
  if (!blob || blob.size === 0 || blob.size > CHAIN_MAX_BYTES) return false;
  const db = await openChainDb();
  if (!db) return false;
  try {
    const bytes = await blob.arrayBuffer();
    const rec: ChainRecord = {
      name: filename || 'document',
      type: blob.type || 'application/octet-stream',
      bytes,
      sourceTool,
      createdAt: Date.now(),
    };
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(CHAIN_STORE_NAME, 'readwrite');
      tx.objectStore(CHAIN_STORE_NAME).put(rec, CHAIN_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    db.close();
    return false;
  }
}

export async function consumeChainFile(nowMs = Date.now()): Promise<{
  file: File;
  sourceTool: string;
} | null> {
  const db = await openChainDb();
  if (!db) return null;
  try {
    const rec = await new Promise<ChainRecord | null>((resolve) => {
      const tx = db.transaction(CHAIN_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CHAIN_STORE_NAME);
      const getReq = store.get(CHAIN_KEY);
      getReq.onsuccess = () => {
        const val = (getReq.result as ChainRecord | undefined) ?? null;
        store.delete(CHAIN_KEY);
        resolve(val);
      };
      getReq.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    });
    if (!rec || !rec.bytes || nowMs - rec.createdAt > CHAIN_TTL_MS) {
      return null;
    }
    const file = new File([rec.bytes], rec.name, {
      type: rec.type || 'application/octet-stream',
      lastModified: rec.createdAt,
    });
    return { file, sourceTool: rec.sourceTool };
  } catch {
    db.close();
    return null;
  }
}
