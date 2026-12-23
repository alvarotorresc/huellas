import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { appConfig } from '@huellas/shared';
import { z } from 'zod';

const KEY_BYTES = 32;
/** The database stores the version in a `smallint`. */
const MAX_VERSION = 32767;

export interface ContactKeys {
  /** Version that encrypts new values. */
  active: number;
  /** Every version that can still decrypt. */
  keys: ReadonlyMap<number, Buffer>;
  /** Key of the hashes that find an email address without decrypting it. */
  digestKey: Buffer;
}

const key = z
  .base64()
  .transform((text) => Buffer.from(text, 'base64'))
  .refine((bytes) => bytes.length === KEY_BYTES);

const version = z.number().int().min(1).max(MAX_VERSION);

const fileSchema = z.strictObject({
  active: version,
  keys: z.record(z.string().regex(/^[1-9]\d{0,4}$/), key),
  digestKey: key,
});

/** Errors name what is wrong, never the content: it is key material. */
export class ContactKeysError extends Error {
  override name = 'ContactKeysError';
}

export function parseContactKeys(text: string): ContactKeys {
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    // The message of JSON.parse quotes the text it could not read.
    throw new ContactKeysError('The contact keys file is not valid JSON');
  }

  const result = fileSchema.safeParse(content);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.') || 'file');
    throw new ContactKeysError(`The contact keys file is not valid: check ${fields.join(', ')}`);
  }
  const { active, digestKey } = result.data;
  const keys = new Map(Object.entries(result.data.keys).map(([name, value]) => [+name, value]));
  if (!keys.has(active) || [...keys.keys()].some((number) => number > MAX_VERSION)) {
    throw new ContactKeysError('The contact keys file is not valid: check active, keys');
  }
  return { active, keys, digestKey };
}

export function generateContactKeys(): ContactKeys {
  return {
    active: 1,
    keys: new Map([[1, randomBytes(KEY_BYTES)]]),
    digestKey: randomBytes(KEY_BYTES),
  };
}

/** A new version, active from now on. The old ones keep decrypting. */
export function addContactKey({ keys, digestKey }: ContactKeys): ContactKeys {
  const next = Math.max(...keys.keys()) + 1;
  return { active: next, keys: new Map([...keys, [next, randomBytes(KEY_BYTES)]]), digestKey };
}

export function removeContactKey(contactKeys: ContactKeys, retired: number): ContactKeys {
  if (retired === contactKeys.active) {
    throw new ContactKeysError('The active key cannot be retired');
  }
  if (!contactKeys.keys.has(retired)) {
    throw new ContactKeysError(`There is no key with version ${retired}`);
  }
  const keys = new Map([...contactKeys.keys].filter(([number]) => number !== retired));
  return { ...contactKeys, keys };
}

/** Replaces the file in one step, readable only by its owner. */
export function writeContactKeysFile(path: string, contactKeys: ContactKeys): void {
  const content = {
    active: contactKeys.active,
    keys: Object.fromEntries(
      [...contactKeys.keys].map(([number, value]) => [number, value.toString('base64')]),
    ),
    digestKey: contactKeys.digestKey.toString('base64'),
  };
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(content, null, 2)}\n`, { mode: 0o400, flag: 'wx' });
  chmodSync(temporary, 0o400);
  renameSync(temporary, path);
}

export function readContactKeysFile(path: string, { ownerOnly = false } = {}): ContactKeys {
  let text: string;
  let mode: number;
  try {
    mode = statSync(path).mode;
    text = readFileSync(path, 'utf8');
  } catch {
    throw new ContactKeysError(`The contact keys file cannot be read: ${path}`);
  }
  if (ownerOnly && (mode & 0o077) !== 0) {
    throw new ContactKeysError(`Only its owner may read the contact keys file: chmod 400 ${path}`);
  }
  return parseContactKeys(text);
}

export function defaultDevelopmentKeysFile(): string {
  return join(homedir(), '.local', 'share', appConfig.applicationId, 'dev-contact-keys.json');
}

export interface ContactKeysSource {
  nodeEnv: 'development' | 'test' | 'production';
  /** `CONTACT_KEYS_FILE`. */
  path?: string;
  developmentPath?: string;
  onGenerate?: (path: string) => void;
}

/**
 * In production the keys come from a file that is mounted only in the API. Tests
 * use throwaway keys, and a development machine creates its file once.
 */
export function loadContactKeys({
  nodeEnv,
  path,
  developmentPath = defaultDevelopmentKeysFile(),
  onGenerate,
}: ContactKeysSource): ContactKeys {
  if (path) return readContactKeysFile(path, { ownerOnly: nodeEnv === 'production' });
  if (nodeEnv === 'production') {
    throw new ContactKeysError('CONTACT_KEYS_FILE is required in production');
  }
  if (nodeEnv === 'test') return generateContactKeys();

  if (!statSync(developmentPath, { throwIfNoEntry: false })) {
    writeContactKeysFile(developmentPath, generateContactKeys());
    onGenerate?.(developmentPath);
  }
  return readContactKeysFile(developmentPath);
}
