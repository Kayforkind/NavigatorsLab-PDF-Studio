/**
 * Dormant Zero-Upload Offline Ed25519 License Key Verifier (Phase 3 Scaffolding).
 *
 * Strictly preserves `connect-src 'none'` and Airplane-Mode privacy: verifies
 * cryptographically signed batch-mode license keys entirely inside browser RAM
 * via the native Web Crypto API (`Ed25519`) with zero outbound network calls.
 *
 * `PRO_LICENSE_UI_ENABLED` remains `false` during the free growth phase so 100%
 * of PDF Studio stays completely free and un-gated until Table-5 Gate #2 clears.
 */

export const PRO_LICENSE_UI_ENABLED = false;

export const LICENSE_TOKEN_PREFIX = "NLPRO1";

export interface OfflineLicensePayload {
  version: 1;
  product: "pdf-studio-pro";
  tier: "batch-offline" | "team-ci";
  holder: string;
  seats: number;
  issuedAt: string; // ISO-8601 UTC
  expiresAt?: string | null; // null = perpetual offline key
}

export interface OfflineLicenseCheckResult {
  valid: boolean;
  reason?: string;
  payload?: OfflineLicensePayload;
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (!b64url || !/^[A-Za-z0-9_-]+$/.test(b64url)) return null;
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Verifies a self-contained `NLPRO1.<payload_b64url>.<sig_b64url>` offline license
 * against a raw 32-byte Ed25519 public key (zero network calls).
 */
export async function verifyOfflineLicenseKey(
  licenseKey: string,
  publicKeyRaw: Uint8Array,
  nowMs = Date.now(),
): Promise<OfflineLicenseCheckResult> {
  const trimmed = String(licenseKey ?? "").trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_TOKEN_PREFIX) {
    return { valid: false, reason: "Invalid license key format (expected NLPRO1.<payload>.<sig>)" };
  }
  const [, payloadB64, sigB64] = parts;
  const payloadBytes = base64UrlToBytes(payloadB64 ?? "");
  const sigBytes = base64UrlToBytes(sigB64 ?? "");
  if (!payloadBytes || !sigBytes || sigBytes.length !== 64) {
    return { valid: false, reason: "Corrupted base64url payload or Ed25519 signature" };
  }
  if (publicKeyRaw.length !== 32) {
    return { valid: false, reason: "Invalid Ed25519 public key length" };
  }

  let cryptoKey: CryptoKey;
  try {
    cryptoKey = await globalThis.crypto.subtle.importKey(
      "raw",
      publicKeyRaw,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
  } catch {
    return { valid: false, reason: "Ed25519 Web Crypto verification unsupported in this runtime" };
  }

  const signingInput = new TextEncoder().encode(`${LICENSE_TOKEN_PREFIX}.${payloadB64}`);
  const sigOk = await globalThis.crypto.subtle.verify("Ed25519", cryptoKey, sigBytes, signingInput);
  if (!sigOk) {
    return { valid: false, reason: "Cryptographic Ed25519 signature mismatch" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { valid: false, reason: "Signed payload is not valid JSON" };
  }

  const p = parsed as Partial<OfflineLicensePayload>;
  if (
    p.version !== 1 ||
    p.product !== "pdf-studio-pro" ||
    (p.tier !== "batch-offline" && p.tier !== "team-ci") ||
    typeof p.holder !== "string" ||
    p.holder.trim().length < 2 ||
    typeof p.seats !== "number" ||
    !Number.isInteger(p.seats) ||
    p.seats < 1 ||
    typeof p.issuedAt !== "string"
  ) {
    return { valid: false, reason: "Signed license payload failed schema validation" };
  }

  if (p.expiresAt) {
    const expMs = Date.parse(p.expiresAt);
    if (!Number.isFinite(expMs) || nowMs > expMs) {
      return { valid: false, reason: "Offline license key has expired" };
    }
  }

  return {
    valid: true,
    payload: {
      version: 1,
      product: "pdf-studio-pro",
      tier: p.tier,
      holder: p.holder.trim(),
      seats: p.seats,
      issuedAt: p.issuedAt,
      expiresAt: p.expiresAt ?? null,
    },
  };
}
