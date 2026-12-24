import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { ContactKeys } from './contact-keys.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Says nothing about the value, the key or what exactly did not match. */
export class ContactDecryptionError extends Error {
  override name = 'ContactDecryptionError';
  constructor() {
    super('A stored value cannot be decrypted');
  }
}

/**
 * AES-256-GCM. Each value is stored as `iv || tag || ciphertext`, and is bound to
 * its row and column by the additional data, so it cannot be moved elsewhere.
 */
export class AesContactCrypto implements ContactCrypto {
  constructor(private readonly contactKeys: ContactKeys) {}

  get activeVersion(): number {
    return this.contactKeys.active;
  }

  encrypt(plain: string, aad: string): { data: Uint8Array<ArrayBuffer>; keyVersion: number } {
    const iv = randomBytes(IV_BYTES);
    const keyVersion = this.contactKeys.active;
    const cipher = createCipheriv(ALGORITHM, this.contactKeys.keys.get(keyVersion)!, iv, {
      authTagLength: TAG_BYTES,
    });
    cipher.setAAD(Buffer.from(aad));
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const data = Uint8Array.from(Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
    return { data, keyVersion };
  }

  decrypt(data: Uint8Array, keyVersion: number, aad: string): string {
    const key = this.contactKeys.keys.get(keyVersion);
    if (!key || data.length < IV_BYTES + TAG_BYTES) throw new ContactDecryptionError();

    const bytes = Buffer.from(data);
    const decipher = createDecipheriv(ALGORITHM, key, bytes.subarray(0, IV_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    try {
      const plain = decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES));
      return Buffer.concat([plain, decipher.final()]).toString('utf8');
    } catch {
      throw new ContactDecryptionError();
    }
  }

  digest(email: string): string {
    return createHmac('sha256', this.contactKeys.digestKey)
      .update(email.trim().toLowerCase())
      .digest('hex');
  }
}
