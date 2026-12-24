/**
 * Deep Connect End-to-End Encryption (E2EE) Engine
 * Built natively on the browser Web Crypto API (SubtleCrypto).
 *
 * Architecture:
 * - Per-user Identity Key Pair: RSA-OAEP (2048-bit, SHA-256)
 *   - Public key (JWK) + SHA-256 fingerprint published to PostgreSQL.
 *   - Private key stored exclusively in browser IndexedDB (never sent in plaintext to the server).
 * - Per-channel Symmetric Key: AES-GCM (256-bit)
 *   - Generated client-side and wrapped individually per channel member with RSA-OAEP.
 *   - Supports forward key rotation (keyVersion 1, 2, ...).
 * - Message & File Content Encryption: AES-256-GCM with fresh 96-bit IV + AAD binding
 *   to conversationId and keyVersion so ciphertext cannot be replayed across channels.
 * - Optional Encrypted Key Backup: PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM.
 */

const IDB_NAME = 'deep_connect_e2ee_keystore';
const IDB_VERSION = 1;
const STORE_IDENTITY = 'identity_keys';

export interface StoredIdentityRecord {
  userId: number;
  publicKeyJwk: string;
  privateKeyJwk: string;
  fingerprint: string;
  createdAt: string;
}

export interface LoadedIdentityKeys {
  userId: number;
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyJwk: string;
  privateKeyJwk: string;
  fingerprint: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IDENTITY)) {
        db.createObjectStore(STORE_IDENTITY, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Unable to open local keystore.'));
  });
}

async function readLocalIdentity(userId: number): Promise<StoredIdentityRecord | null> {
  const db = await openKeystoreDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IDENTITY, 'readonly');
    const store = tx.objectStore(STORE_IDENTITY);
    const req = store.get(userId);
    req.onsuccess = () => resolve((req.result as StoredIdentityRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read local identity key.'));
  });
}

async function writeLocalIdentity(record: StoredIdentityRecord): Promise<void> {
  const db = await openKeystoreDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IDENTITY, 'readwrite');
    const store = tx.objectStore(STORE_IDENTITY);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to save local identity key.'));
  });
}

export async function clearLocalIdentity(userId: number): Promise<void> {
  try {
    const db = await openKeystoreDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_IDENTITY, 'readwrite');
      const req = tx.objectStore(STORE_IDENTITY).delete(userId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // non-fatal
  }
}

export async function computePublicKeyFingerprint(publicKey: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey('spki', publicKey);
  const digest = await crypto.subtle.digest('SHA-256', spki);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  // Format first 32 hex chars (128 bits) into clean 4-char verification groups
  const shortHex = hex.slice(0, 32);
  return shortHex.match(/.{1,4}/g)?.join('-') ?? shortHex;
}

async function importRsaPublicKey(jwkString: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkString) as JsonWebKey;
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt'],
  );
}

async function importRsaPrivateKey(jwkString: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkString) as JsonWebKey;
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['decrypt'],
  );
}

export async function generateIdentityKeyPair(userId: number): Promise<LoadedIdentityKeys> {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  );

  const pubJwkObj = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privJwkObj = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicKeyJwk = JSON.stringify(pubJwkObj);
  const privateKeyJwk = JSON.stringify(privJwkObj);
  const fingerprint = await computePublicKeyFingerprint(pair.publicKey);

  await writeLocalIdentity({
    userId,
    publicKeyJwk,
    privateKeyJwk,
    fingerprint,
    createdAt: new Date().toISOString(),
  });

  return {
    userId,
    publicKey: pair.publicKey,
    privateKey: pair.privateKey,
    publicKeyJwk,
    privateKeyJwk,
    fingerprint,
  };
}

export async function ensureLocalIdentityKeys(
  userId: number,
  serverFingerprint: string | null | undefined,
): Promise<{
  keys: LoadedIdentityKeys;
  shouldPublishPublicKey: boolean;
  mismatchWithServer: boolean;
}> {
  const existing = await readLocalIdentity(userId);
  if (existing) {
    const [publicKey, privateKey] = await Promise.all([
      importRsaPublicKey(existing.publicKeyJwk),
      importRsaPrivateKey(existing.privateKeyJwk),
    ]);
    const mismatchWithServer = Boolean(
      serverFingerprint && serverFingerprint !== existing.fingerprint,
    );
    return {
      keys: {
        userId,
        publicKey,
        privateKey,
        publicKeyJwk: existing.publicKeyJwk,
        privateKeyJwk: existing.privateKeyJwk,
        fingerprint: existing.fingerprint,
      },
      shouldPublishPublicKey: !serverFingerprint,
      mismatchWithServer,
    };
  }

  const generated = await generateIdentityKeyPair(userId);
  return {
    keys: generated,
    shouldPublishPublicKey: !serverFingerprint,
    mismatchWithServer: Boolean(serverFingerprint),
  };
}

// =========================================================================
// CHANNEL SYMMETRIC KEY (AES-256-GCM) + RSA-OAEP KEY WRAPPING
// =========================================================================

export async function generateChannelAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function wrapChannelKeyForUser(
  channelKey: CryptoKey,
  recipientPublicKeyJwk: string,
): Promise<string> {
  const rawAesBytes = new Uint8Array(await crypto.subtle.exportKey('raw', channelKey));
  const recipientPub = await importRsaPublicKey(recipientPublicKeyJwk);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    recipientPub,
    rawAesBytes,
  );
  return bytesToBase64(new Uint8Array(encrypted));
}

export async function unwrapChannelKey(
  wrappedKeyBase64: string,
  myPrivateKey: CryptoKey,
): Promise<CryptoKey> {
  const encryptedBytes = base64ToBytes(wrappedKeyBase64);
  const rawAes = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    myPrivateKey,
    encryptedBytes,
  );
  return crypto.subtle.importKey(
    'raw',
    rawAes,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

// =========================================================================
// MESSAGE & ATTACHMENT ENCRYPTION (AES-256-GCM + AAD)
// =========================================================================

function buildMessageAad(conversationId: number, keyVersion: number): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(`dc:v1:conv:${conversationId}:kv:${keyVersion}`);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(encoded);
  return copy;
}

function buildFileAad(conversationId: number, keyVersion: number): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(`dc:v1:file:${conversationId}:kv:${keyVersion}`);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(encoded);
  return copy;
}

export async function encryptMessageText(
  channelKey: CryptoKey,
  conversationId: number,
  keyVersion: number,
  plaintext: string,
): Promise<{
  ciphertext: string;
  iv: string;
  encryptionAlgorithm: 'AES-GCM-256';
  keyVersion: number;
}> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = JSON.stringify({ t: plaintext });
  const encoded = new TextEncoder().encode(payload);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildMessageAad(conversationId, keyVersion),
    },
    channelKey,
    encoded,
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
    encryptionAlgorithm: 'AES-GCM-256',
    keyVersion,
  };
}

export async function decryptMessageText(
  channelKey: CryptoKey,
  conversationId: number,
  keyVersion: number,
  ciphertextBase64: string,
  ivBase64: string,
): Promise<string> {
  const ctBytes = base64ToBytes(ciphertextBase64);
  const ivBytes = base64ToBytes(ivBase64);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: ivBytes,
      additionalData: buildMessageAad(conversationId, keyVersion),
    },
    channelKey,
    ctBytes,
  );
  const jsonText = new TextDecoder().decode(decrypted);
  const parsed = JSON.parse(jsonText) as { t?: string };
  return typeof parsed.t === 'string' ? parsed.t : '';
}

export async function encryptFileForChannel(
  channelKey: CryptoKey,
  conversationId: number,
  keyVersion: number,
  file: File,
): Promise<{ encryptedBlob: Blob; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const rawBuffer = await file.arrayBuffer();
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildFileAad(conversationId, keyVersion),
    },
    channelKey,
    rawBuffer,
  );
  return {
    encryptedBlob: new Blob([encrypted], { type: 'application/octet-stream' }),
    iv: bytesToBase64(iv),
  };
}

export async function decryptFileForChannel(
  channelKey: CryptoKey,
  conversationId: number,
  keyVersion: number,
  encryptedBuffer: ArrayBuffer,
  ivBase64: string,
  originalMime: string,
): Promise<Blob> {
  const ivBytes = base64ToBytes(ivBase64);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: ivBytes,
      additionalData: buildFileAad(conversationId, keyVersion),
    },
    channelKey,
    encryptedBuffer,
  );
  return new Blob([decrypted], { type: originalMime || 'application/octet-stream' });
}

// =========================================================================
// PASSPHRASE-ENCRYPTED KEY BACKUP & RESTORE (PBKDF2-SHA256 + AES-256-GCM)
// =========================================================================

async function deriveBackupKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function createEncryptedKeyBackup(
  keys: LoadedIdentityKeys,
  passphrase: string,
): Promise<string> {
  const iterations = 210_000;
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const wrappingKey = await deriveBackupKey(passphrase, salt, iterations);
  const payload = JSON.stringify({
    publicKeyJwk: keys.publicKeyJwk,
    privateKeyJwk: keys.privateKeyJwk,
    fingerprint: keys.fingerprint,
  });
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    new TextEncoder().encode(payload),
  );

  return JSON.stringify({
    v: 1,
    alg: 'PBKDF2-SHA256-AES-GCM-256',
    iter: iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ct)),
  });
}

export async function restoreEncryptedKeyBackup(
  encryptedBackupJson: string,
  passphrase: string,
  userId: number,
): Promise<LoadedIdentityKeys> {
  const parsed = JSON.parse(encryptedBackupJson) as {
    v: number;
    iter: number;
    salt: string;
    iv: string;
    ct: string;
  };

  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ct = base64ToBytes(parsed.ct);
  const wrappingKey = await deriveBackupKey(passphrase, salt, parsed.iter || 210_000);

  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      wrappingKey,
      ct,
    );
  } catch {
    throw new Error('Incorrect recovery passphrase. Unable to decrypt key backup.');
  }

  const inner = JSON.parse(new TextDecoder().decode(plaintext)) as {
    publicKeyJwk: string;
    privateKeyJwk: string;
    fingerprint: string;
  };

  const [publicKey, privateKey] = await Promise.all([
    importRsaPublicKey(inner.publicKeyJwk),
    importRsaPrivateKey(inner.privateKeyJwk),
  ]);

  await writeLocalIdentity({
    userId,
    publicKeyJwk: inner.publicKeyJwk,
    privateKeyJwk: inner.privateKeyJwk,
    fingerprint: inner.fingerprint,
    createdAt: new Date().toISOString(),
  });

  return {
    userId,
    publicKey,
    privateKey,
    publicKeyJwk: inner.publicKeyJwk,
    privateKeyJwk: inner.privateKeyJwk,
    fingerprint: inner.fingerprint,
  };
}
