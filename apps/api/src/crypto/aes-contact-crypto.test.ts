import { describe, expect, it } from 'vitest';
import { AesContactCrypto, ContactDecryptionError } from './aes-contact-crypto.js';
import { addContactKey, generateContactKeys } from './contact-keys.js';
import { contactAad } from './encrypted-columns.js';

const keys = generateContactKeys();
const crypto = new AesContactCrypto(keys);
const aad = contactAad('sighting_contacts', 'row-1', 'phone_ciphertext');

describe('AesContactCrypto', () => {
  it.each(['+34612345678', 'ana@example.org', 'ñandú 🐕', ''])('should give back "%s"', (value) => {
    const { data, keyVersion } = crypto.encrypt(value, aad);

    expect(keyVersion).toBe(1);
    expect(data).toHaveLength(12 + 16 + Buffer.byteLength(value));
    expect(crypto.decrypt(data, keyVersion, aad)).toBe(value);
  });

  it('should not write the same bytes twice nor the value in clear', () => {
    const first = crypto.encrypt('612345678', aad).data;
    const second = crypto.encrypt('612345678', aad).data;

    expect(first).not.toEqual(second);
    expect(Buffer.from(first).includes('612345678')).toBe(false);
  });

  it.each([
    ['another row', contactAad('sighting_contacts', 'row-2', 'phone_ciphertext')],
    ['another column', contactAad('sighting_contacts', 'row-1', 'email_ciphertext')],
    ['another table', contactAad('lost_reports', 'row-1', 'phone_ciphertext')],
  ])('should not decrypt a value moved to %s', (_case, elsewhere) => {
    const { data } = crypto.encrypt('612345678', aad);

    expect(() => crypto.decrypt(data, 1, elsewhere)).toThrow(ContactDecryptionError);
  });

  it.each([
    ['the vector', 0],
    ['the tag', 12],
    ['the ciphertext', 28],
  ])('should notice a change in %s', (_part, position) => {
    const { data } = crypto.encrypt('612345678', aad);
    data[position]! ^= 1;

    expect(() => crypto.decrypt(data, 1, aad)).toThrow(ContactDecryptionError);
  });

  it('should refuse a truncated value, an unknown version and another key', () => {
    const { data } = crypto.encrypt('612345678', aad);

    expect(() => crypto.decrypt(data.subarray(0, 20), 1, aad)).toThrow(ContactDecryptionError);
    expect(() => crypto.decrypt(data, 9, aad)).toThrow(ContactDecryptionError);
    expect(() => new AesContactCrypto(generateContactKeys()).decrypt(data, 1, aad)).toThrow(
      'A stored value cannot be decrypted',
    );
  });

  it('should write with the active version and still read the old ones', () => {
    const old = crypto.encrypt('612345678', aad);
    const rotated = new AesContactCrypto(addContactKey(keys));

    expect(rotated.activeVersion).toBe(2);
    expect(rotated.encrypt('612345678', aad).keyVersion).toBe(2);
    expect(rotated.decrypt(old.data, old.keyVersion, aad)).toBe('612345678');
  });

  it('should hash an address regardless of case and spaces, with a key', () => {
    const digest = crypto.digest('Ana@Example.org ');

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(crypto.digest('ana@example.org')).toBe(digest);
    expect(crypto.digest('bea@example.org')).not.toBe(digest);
    expect(new AesContactCrypto(generateContactKeys()).digest('ana@example.org')).not.toBe(digest);
  });
});
