import { describe, expect, it } from "vitest";
import {
  bytesToBase64Url,
  LICENSE_TOKEN_PREFIX,
  PRO_LICENSE_UI_ENABLED,
  verifyOfflineLicenseKey,
  type OfflineLicensePayload,
} from "./offlineLicense";

async function mintTestKey(payload: OfflineLicensePayload) {
  const kp = (await globalThis.crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const pubRaw = new Uint8Array(await globalThis.crypto.subtle.exportKey("raw", kp.publicKey));
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const msg = new TextEncoder().encode(`${LICENSE_TOKEN_PREFIX}.${payloadB64}`);
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign("Ed25519", kp.privateKey, msg));
  const key = `${LICENSE_TOKEN_PREFIX}.${payloadB64}.${bytesToBase64Url(sig)}`;
  return { key, pubRaw };
}

describe("Offline Ed25519 License Key Verifier (Dormant Phase 3)", () => {
  it("stays strictly dormant during the free growth phase", () => {
    expect(PRO_LICENSE_UI_ENABLED).toBe(false);
  });

  it("verifies a validly signed perpetual offline license with zero network calls", async () => {
    const payload: OfflineLicensePayload = {
      version: 1,
      product: "pdf-studio-pro",
      tier: "batch-offline",
      holder: "Acme Legal Ops",
      seats: 5,
      issuedAt: "2026-12-12T00:00:00Z",
      expiresAt: null,
    };
    const { key, pubRaw } = await mintTestKey(payload);
    const res = await verifyOfflineLicenseKey(key, pubRaw);
    expect(res.valid).toBe(true);
    expect(res.payload?.holder).toBe("Acme Legal Ops");
    expect(res.payload?.seats).toBe(5);
  });

  it("rejects tampered payloads, wrong public keys, and expired keys", async () => {
    const payload: OfflineLicensePayload = {
      version: 1,
      product: "pdf-studio-pro",
      tier: "team-ci",
      holder: "Security Team",
      seats: 2,
      issuedAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-06-01T00:00:00Z",
    };
    const { key, pubRaw } = await mintTestKey(payload);

    // Valid before expiry
    const before = await verifyOfflineLicenseKey(key, pubRaw, Date.parse("2026-03-01T00:00:00Z"));
    expect(before.valid).toBe(true);

    // Rejected after expiry
    const after = await verifyOfflineLicenseKey(key, pubRaw, Date.parse("2026-12-12T00:00:00Z"));
    expect(after.valid).toBe(false);
    expect(after.reason).toMatch(/expired/i);

    // Rejected on tampered payload
    const parts = key.split(".");
    const tampered = `${parts[0]}.${parts[1]}A.${parts[2]}`;
    const tamRes = await verifyOfflineLicenseKey(tampered, pubRaw, Date.parse("2026-03-01T00:00:00Z"));
    expect(tamRes.valid).toBe(false);

    // Rejected on wrong public key
    const wrongPub = new Uint8Array(32).fill(7);
    const wrongRes = await verifyOfflineLicenseKey(key, wrongPub, Date.parse("2026-03-01T00:00:00Z"));
    expect(wrongRes.valid).toBe(false);
  });
});
