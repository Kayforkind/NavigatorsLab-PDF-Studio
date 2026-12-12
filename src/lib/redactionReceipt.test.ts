import { describe, expect, it } from 'vitest';
import {
  buildRedactionReceipt,
  receiptFileName,
  sha256Hex,
  verifyRedactionReceipt,
} from './redactionReceipt';

describe('redactionReceipt', () => {
  it('computes deterministic SHA-256 digests and verifies untampered receipts', async () => {
    const inputBytes = new TextEncoder().encode('%PDF-1.7 input secret SSN 123-45-6789');
    const outputBytes = new TextEncoder().encode('%PDF-1.7 redacted output [REMOVED]');

    const receipt = await buildRedactionReceipt({
      sources: [{ name: 'contract.pdf', bytes: inputBytes }],
      outputName: 'contract-edited.pdf',
      outputBytes,
      pages: 3,
      verification: { regions: 2, stringsChecked: 4, recoverable: 0 },
    });

    expect(receipt.schema).toBe('navigatorslab.redaction-receipt/v1');
    expect(receipt.inputFiles).toHaveLength(1);
    expect(receipt.inputFiles[0].sha256).toBe(await sha256Hex(inputBytes));
    expect(receipt.outputFile.sha256).toBe(await sha256Hex(outputBytes));
    expect(receipt.redactionVerification.passed).toBe(true);
    expect(receipt.executionGuarantee.bytesUploaded).toBe(0);
    expect(await verifyRedactionReceipt(receipt)).toBe(true);
    expect(receiptFileName('my contract.pdf')).toBe('REDACTION_RECEIPT-my-contract.json');
  });

  it('rejects tampered receipts and non-zero recoverable counts', async () => {
    const receipt = await buildRedactionReceipt({
      sources: [{ name: 'a.pdf', bytes: new Uint8Array([1, 2, 3]) }],
      outputName: 'a-edited.pdf',
      outputBytes: new Uint8Array([4, 5, 6]),
      pages: 1,
      verification: { regions: 1, stringsChecked: 1, recoverable: 0 },
    });

    const tampered = {
      ...receipt,
      outputFile: { ...receipt.outputFile, pages: 99 },
    };
    expect(await verifyRedactionReceipt(tampered)).toBe(false);

    const leaked = await buildRedactionReceipt({
      sources: [{ name: 'b.pdf', bytes: new Uint8Array([1, 2]) }],
      outputName: 'b-edited.pdf',
      outputBytes: new Uint8Array([3, 4]),
      pages: 1,
      verification: { regions: 1, stringsChecked: 2, recoverable: 1 },
    });
    expect(leaked.redactionVerification.passed).toBe(false);
    expect(await verifyRedactionReceipt(leaked)).toBe(false);
  });
});
