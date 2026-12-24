import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  addContactKey,
  defaultDevelopmentKeysFile,
  generateContactKeys,
  loadContactKeys,
  parseContactKeys,
  readContactKeysFile,
  removeContactKey,
  writeContactKeysFile,
} from './contact-keys.js';

const directory = mkdtempSync(join(tmpdir(), 'keys-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const base64 = (bytes: number, fill: string) => Buffer.alloc(bytes, fill).toString('base64');
const valid = { active: 1, keys: { '1': base64(32, 'a') }, digestKey: base64(32, 'd') };

describe('parseContactKeys', () => {
  it('should read every version', () => {
    const keys = parseContactKeys(
      JSON.stringify({ ...valid, active: 2, keys: { ...valid.keys, '2': base64(32, 'b') } }),
    );

    expect(keys.active).toBe(2);
    expect([...keys.keys.keys()]).toEqual([1, 2]);
    expect(keys.digestKey).toEqual(Buffer.alloc(32, 'd'));
  });

  it.each([
    ['text that is not JSON', `{"active":1,"keys":{"1":"${base64(32, 'z')}"`],
    ['a short key', JSON.stringify({ ...valid, keys: { '1': base64(16, 'z') } })],
    ['a key that is not base64', JSON.stringify({ ...valid, keys: { '1': '***' } })],
    ['a missing digest key', JSON.stringify({ active: 1, keys: valid.keys })],
    ['an unknown field', JSON.stringify({ ...valid, secret: base64(32, 'z') })],
    ['an active version without key', JSON.stringify({ ...valid, active: 2 })],
    ['a version zero', JSON.stringify({ ...valid, keys: { ...valid.keys, '0': base64(32, 'z') } })],
    [
      'a version too big for the column',
      JSON.stringify({ ...valid, keys: { ...valid.keys, '40000': base64(32, 'z') } }),
    ],
  ])('should refuse %s without quoting it', (_case, text) => {
    let message = '';
    try {
      parseContactKeys(text);
    } catch (error) {
      message = String(error);
    }

    expect(message).toContain('contact keys file');
    expect(message).not.toContain(base64(32, 'z').slice(0, 10));
    expect(message).not.toContain(base64(32, 'a').slice(0, 10));
  });
});

describe('versions', () => {
  it('should add an active version and keep the old ones', () => {
    const first = generateContactKeys();
    const second = addContactKey(first);

    expect(second.active).toBe(2);
    expect(second.keys.get(1)).toEqual(first.keys.get(1));
    expect(second.keys.get(2)).not.toEqual(first.keys.get(1));
    expect(second.digestKey).toEqual(first.digestKey);
  });

  it('should retire only an old version that exists', () => {
    const keys = addContactKey(generateContactKeys());

    expect([...removeContactKey(keys, 1).keys.keys()]).toEqual([2]);
    expect(() => removeContactKey(keys, 2)).toThrow('active key');
    expect(() => removeContactKey(keys, 7)).toThrow('no key with version 7');
  });
});

describe('the key file', () => {
  it('should be written for its owner only and read back', () => {
    const path = join(directory, 'nested', 'keys.json');
    const keys = addContactKey(generateContactKeys());

    writeContactKeysFile(path, keys);
    writeContactKeysFile(path, keys);

    expect(statSync(path).mode & 0o777).toBe(0o400);
    expect(readContactKeysFile(path, { ownerOnly: true })).toEqual(keys);
  });

  it('should be refused when others can read it, if asked to', () => {
    const path = join(directory, 'open.json');
    writeFileSync(path, JSON.stringify(valid));
    chmodSync(path, 0o644);

    expect(() => readContactKeysFile(path, { ownerOnly: true })).toThrow('chmod 400');
    expect(readContactKeysFile(path).active).toBe(1);
  });

  it('should be reported when it is not there', () => {
    expect(() => readContactKeysFile(join(directory, 'nothing'))).toThrow('cannot be read');
  });
});

describe('loadContactKeys', () => {
  it('should require a file in production', () => {
    expect(() => loadContactKeys({ nodeEnv: 'production' })).toThrow('CONTACT_KEYS_FILE');
  });

  it('should require an owner-only file in production', () => {
    const path = join(directory, 'production.json');
    writeFileSync(path, JSON.stringify(valid));
    chmodSync(path, 0o444);

    expect(() => loadContactKeys({ nodeEnv: 'production', path })).toThrow('owner');
    expect(loadContactKeys({ nodeEnv: 'development', path }).active).toBe(1);
  });

  it('should use throwaway keys in tests', () => {
    const first = loadContactKeys({ nodeEnv: 'test' });

    expect(loadContactKeys({ nodeEnv: 'test' }).keys.get(1)).not.toEqual(first.keys.get(1));
  });

  it('should create the development file once and keep using it', () => {
    const developmentPath = join(directory, 'dev.json');
    const onGenerate = vi.fn();

    const first = loadContactKeys({ nodeEnv: 'development', developmentPath, onGenerate });
    const second = loadContactKeys({ nodeEnv: 'development', developmentPath, onGenerate });

    expect(second).toEqual(first);
    expect(onGenerate).toHaveBeenCalledExactlyOnceWith(developmentPath);
  });

  it('should keep development keys in the home folder by default', () => {
    expect(defaultDevelopmentKeysFile()).toContain('dev-contact-keys.json');
  });
});
