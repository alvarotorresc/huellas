export const CONTACT_CRYPTO = Symbol('ContactCrypto');

export interface ContactCrypto {
  /** `aad` is `table:rowId:column`, so a value copied elsewhere does not decrypt. */
  encrypt(plain: string, aad: string): { data: Uint8Array<ArrayBuffer>; keyVersion: number };
  decrypt(data: Uint8Array, keyVersion: number, aad: string): string;
  /** Keyed hash of a lowercased email address, to find it without decrypting. */
  digest(email: string): string;
}
