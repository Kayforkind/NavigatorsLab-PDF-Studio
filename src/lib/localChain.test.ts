import { describe, expect, it } from 'vitest';
import { getChainTargetsForFile, CHAIN_DB_NAME, CHAIN_TTL_MS } from './localChain';
import { filterLaunchItems } from '../components/QuickLauncher';

describe('localChain targets and quick launcher', () => {
  it('routes exported PDFs from pdf-studio to metadata audit and page organizer', () => {
    const targets = getChainTargetsForFile('contract-redacted.pdf', 'application/pdf', 'pdf-studio');
    expect(targets.map((t) => t.id)).toEqual(['metadata', 'pdfpages']);
    expect(targets[0].href).toContain('handoff=1');
  });

  it('routes exported PNG pages from pdf-studio to exif, shrink, and ocr', () => {
    const targets = getChainTargetsForFile('page-1.png', 'image/png', 'pdf-studio');
    expect(targets.map((t) => t.id)).toEqual(['exif', 'shrink', 'ocr']);
  });

  it('returns empty chain list for unknown binary types', () => {
    expect(getChainTargetsForFile('archive.bin', 'application/octet-stream', 'pdf-studio')).toEqual([]);
    expect(CHAIN_DB_NAME).toBe('navigatorslab_local_chain_v1');
    expect(CHAIN_TTL_MS).toBe(600_000);
  });

  it('filters quick launcher items by multi-token fuzzy search', () => {
    const hits = filterLaunchItems('redact receipt');
    expect(hits.some((h) => h.id === 'pdf-redact')).toBe(true);
    const challenge = filterLaunchItems('beat engine');
    expect(challenge.some((h) => h.id === 'nav-challenge')).toBe(true);
  });
});
