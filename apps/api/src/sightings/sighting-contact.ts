// The only place of this module that reads or writes a contact. It leaves the
// database encrypted, and it is decrypted for its author alone: what an owner sees
// after accepting goes through the reveal, which records it.
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { SightingContact } from '../generated/prisma/client.js';

export interface Contact {
  phone?: string;
  email?: string;
}

const aad = (sightingId: string, column: 'phone' | 'email') =>
  `sighting_contacts:${sightingId}:${column}_ciphertext`;

/** The columns of the contact row of a sighting. */
export function sealContact(crypto: ContactCrypto, sightingId: string, contact: Contact) {
  const phone = contact.phone ? crypto.encrypt(contact.phone, aad(sightingId, 'phone')) : null;
  const email = contact.email ? crypto.encrypt(contact.email, aad(sightingId, 'email')) : null;

  return {
    phoneCiphertext: phone?.data ?? null,
    emailCiphertext: email?.data ?? null,
    emailDigest: contact.email ? crypto.digest(contact.email) : null,
    // Both values are written now, with the same active key.
    keyVersion: (phone ?? email)!.keyVersion,
  };
}

export function openContact(crypto: ContactCrypto, row: SightingContact): Contact {
  const { sightingId, phoneCiphertext, emailCiphertext, keyVersion } = row;

  return {
    ...(phoneCiphertext && {
      phone: crypto.decrypt(phoneCiphertext, keyVersion, aad(sightingId, 'phone')),
    }),
    ...(emailCiphertext && {
      email: crypto.decrypt(emailCiphertext, keyVersion, aad(sightingId, 'email')),
    }),
  };
}
