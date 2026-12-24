/**
 * AES-256-GCM encryption for POS provider credentials at rest.
 *
 * Key: POS_CREDENTIALS_ENCRYPTION_KEY — 32 bytes, base64 or hex.
 * Generate one with:  openssl rand -base64 32
 *
 * Fail-closed: if the key is missing/invalid, encrypt/decrypt throw.
 * Credentials are never stored or logged in plaintext.
 *
 * Ciphertext format: v1.<iv>.<tag>.<data>  (base64url parts)
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

function loadKey(): Buffer {
  const raw = process.env.POS_CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error(
      'POS_CREDENTIALS_ENCRYPTION_KEY is not set. POS credentials cannot be stored or read without it (fail closed).'
    );
  }
  let key: Buffer | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, 'hex');
  else {
    try {
      const decoded = Buffer.from(raw, 'base64');
      if (decoded.length === 32) key = decoded;
    } catch {
      key = null;
    }
  }
  if (!key || key.length !== 32) {
    throw new Error(
      'POS_CREDENTIALS_ENCRYPTION_KEY must be 32 bytes (base64 or 64-char hex). Generate: openssl rand -base64 32'
    );
  }
  return key;
}

export function posEncryptionConfigured(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plaintext: string): string {
  const key = loadKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    data.toString('base64url'),
  ].join('.');
}

export function decryptSecret(ciphertext: string): string {
  const key = loadKey();
  const parts = String(ciphertext || '').split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Unrecognised POS credential ciphertext format');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export type PosCredentials = {
  apiKey: string;
  clientId?: string;
  webhookSecret?: string;
};

export function encryptCredentials(creds: PosCredentials): string {
  return encryptSecret(JSON.stringify(creds));
}

export function decryptCredentials(ciphertext: string): PosCredentials {
  const parsed = JSON.parse(decryptSecret(ciphertext)) as PosCredentials;
  if (!parsed || typeof parsed.apiKey !== 'string' || !parsed.apiKey) {
    throw new Error('Stored POS credentials are malformed');
  }
  return parsed;
}
