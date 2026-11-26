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

async function importAesGcmKey(rawSecret: string): Promise<CryptoKey> {
  const trimmed = rawSecret.trim();
  if (trimmed.length < 16) {
    throw new Error("SYNC_SESSION_ENC_KEY must be at least 16 characters.");
  }

  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    const decoded = base64ToBytes(trimmed);
    if (decoded.byteLength === 32) {
      keyBytes = decoded;
    } else {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(trimmed));
      keyBytes = new Uint8Array(digest);
    }
  } catch {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(trimmed));
    keyBytes = new Uint8Array(digest);
  }

  return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptSyncSessionTokens(
  tokens: SyncSessionTokens,
  secretKey: string,
): Promise<EncryptedSyncSessionPayload> {
  const cryptoKey = await importAesGcmKey(secretKey);
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(tokens));

  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plaintext);
  return {
    encryptedPayload: bytesToBase64(new Uint8Array(ciphertext)),
    ivB64: bytesToBase64(iv),
  };
}

export async function decryptSyncSessionTokens(
  encrypted: EncryptedSyncSessionPayload,
  secretKey: string,
): Promise<SyncSessionTokens> {
  const cryptoKey = await importAesGcmKey(secretKey);
  const iv = base64ToBytes(encrypted.ivB64);
  const ciphertext = base64ToBytes(encrypted.encryptedPayload);

  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext);
  const parsed: unknown = JSON.parse(new TextDecoder().decode(decrypted));

  const candidate = parsed as Record<string, unknown>;
  const accessToken = candidate.accessToken;
  const refreshToken = candidate.refreshToken;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new Error("Decrypted sync session payload is malformed.");
  }

  return {
    accessToken,
    refreshToken,
  };
}
