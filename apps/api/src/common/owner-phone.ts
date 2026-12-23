import type { ContactCrypto } from './ports/contact-crypto.port.js';

/** What the encrypted number of a report is bound to: its table, row and column. */
const aadOf = (reportId: string) => `lost_reports:${reportId}:owner_phone_ciphertext`;

export function encryptOwnerPhone(crypto: ContactCrypto, reportId: string, phone: string) {
  const { data, keyVersion } = crypto.encrypt(phone, aadOf(reportId));
  return { ownerPhoneCiphertext: data, ownerPhoneKeyVersion: keyVersion };
}

export function decryptOwnerPhone(
  crypto: ContactCrypto,
  report: {
    id: string;
    ownerPhoneCiphertext: Uint8Array | null;
    ownerPhoneKeyVersion: number | null;
  },
): string | null {
  const { id, ownerPhoneCiphertext, ownerPhoneKeyVersion } = report;
  if (!ownerPhoneCiphertext || ownerPhoneKeyVersion === null) return null;
  return crypto.decrypt(ownerPhoneCiphertext, ownerPhoneKeyVersion, aadOf(id));
}
