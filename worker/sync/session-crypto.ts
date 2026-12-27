export interface SyncSessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface EncryptedSyncSessionPayload {
  encryptedPayload: string;
  ivB64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** 32 bytes in standard Base64 with padding, as `openssl rand -base64 32` prints them. */
const SESSION_KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/;

/** Returns null unless the text is a 32-byte key in Base64. */
export function decodeSyncSessionKey(rawKey: string): Uint8Array<ArrayBuffer> | null {
  return SESSION_KEY_PATTERN.test(rawKey) ? base64ToBytes(rawKey) : null;
}

async function importAesGcmKey(keyBytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** Ties the ciphertext to its run: decrypting it for another run fails. */
function buildCipherParams(iv: Uint8Array<ArrayBuffer>, runId: string) {
  return { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(runId) };
}

export async function encryptSyncSessionTokens(
  tokens: SyncSessionTokens,
  runId: string,
  keyBytes: Uint8Array<ArrayBuffer>,
): Promise<EncryptedSyncSessionPayload> {
  const cryptoKey = await importAesGcmKey(keyBytes);
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(tokens));

  const ciphertext = await crypto.subtle.encrypt(
    buildCipherParams(iv, runId),
    cryptoKey,
    plaintext,
  );
  return {
    encryptedPayload: bytesToBase64(new Uint8Array(ciphertext)),
    ivB64: bytesToBase64(iv),
  };
}

/**
 * Returns null when the session cannot be read: the key has changed, the session belongs to another
 * run or was stored before sessions were tied to their run, or the row is damaged.
 */
export async function decryptSyncSessionTokens(
  encrypted: EncryptedSyncSessionPayload,
  runId: string,
  keyBytes: Uint8Array<ArrayBuffer>,
): Promise<SyncSessionTokens | null> {
  const cryptoKey = await importAesGcmKey(keyBytes);
  let parsed: unknown;
  try {
    const decrypted = await crypto.subtle.decrypt(
      buildCipherParams(base64ToBytes(encrypted.ivB64), runId),
      cryptoKey,
      base64ToBytes(encrypted.encryptedPayload),
    );
    parsed = JSON.parse(new TextDecoder().decode(decrypted));
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const { accessToken, refreshToken } = parsed as Record<string, unknown>;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    return null;
  }
  return { accessToken, refreshToken };
}
