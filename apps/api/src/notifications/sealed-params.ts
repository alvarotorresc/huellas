import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { SECRET_PARAMS } from './requirements.js';

// Codes, tokens and addresses that only the message itself needs. They are
// encrypted with the contact keys while the message waits and dropped once sent.

type Params = Record<string, string | number>;

const aad = (dedupeKey: string) => `notifications:${dedupeKey}:params`;

export function sealParams(
  crypto: ContactCrypto,
  dedupeKey: string,
  params: Record<string, string>,
): Params {
  const entries = Object.entries(params);
  const plain: Params = Object.fromEntries(
    entries.filter(([name]) => !SECRET_PARAMS.includes(name)),
  );
  const secrets = entries.filter(([name]) => SECRET_PARAMS.includes(name));
  if (secrets.length === 0) return plain;

  const { data, keyVersion } = crypto.encrypt(
    JSON.stringify(Object.fromEntries(secrets)),
    aad(dedupeKey),
  );
  return { ...plain, sealed: Buffer.from(data).toString('base64'), sealedVersion: keyVersion };
}

export function openParams(
  crypto: ContactCrypto,
  dedupeKey: string,
  params: Params,
): Record<string, string> {
  const { sealed, sealedVersion, ...plain } = params;
  const values = Object.fromEntries(Object.entries(plain).map(([name, v]) => [name, String(v)]));
  if (sealed === undefined) return values;

  const data = Buffer.from(String(sealed), 'base64');
  const secrets = crypto.decrypt(data, Number(sealedVersion), aad(dedupeKey));
  return { ...values, ...(JSON.parse(secrets) as Record<string, string>) };
}

export function withoutSealed(params: Params): Params {
  return Object.fromEntries(
    Object.entries(params).filter(([name]) => name !== 'sealed' && name !== 'sealedVersion'),
  );
}
