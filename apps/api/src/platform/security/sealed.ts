import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Encryption of a small secret before it is stored (the key of an authenticator app).
// AES-256-GCM: the value cannot be read without the key, and a changed value is refused.

const VERSION = 'v1';
const IV_BYTES = 12;

/** Encrypts `plaintext`. The result is text: `v1.<iv>.<ciphertext>.<tag>`. */
export function seal(key: Buffer, plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [VERSION, iv, ciphertext, cipher.getAuthTag()]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

/** Decrypts what `seal` made. Returns undefined when the value was changed or the key is wrong. */
export function unseal(key: Buffer, sealed: string): string | undefined {
  const [version, iv, ciphertext, tag] = sealed.split('.');
  if (version !== VERSION || iv === undefined || ciphertext === undefined || tag === undefined) {
    return undefined;
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return undefined;
  }
}
