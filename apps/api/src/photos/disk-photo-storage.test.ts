import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { afterAll, describe, expect, it } from 'vitest';
import type { PhotoVariant } from '../common/ports/photo-storage.port.js';
import { DiskPhotoStorage, isPhotoVariant } from './disk-photo-storage.js';
import { hasValidSignature, mediaUrl } from './media-url.js';

const parent = mkdtempSync(join(tmpdir(), 'photos-'));
const root = join(parent, 'root');
const storage = new DiskPhotoStorage(root, 'secret');
const newKey = () => randomBytes(16).toString('hex');
afterAll(() => rmSync(parent, { recursive: true, force: true }));

const filesUnder = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);

describe('DiskPhotoStorage', () => {
  it('should keep each variant and remove them all', async () => {
    const key = newKey();
    await storage.put(key, 'original', Buffer.from('big'));
    await storage.put(key, 'thumb', Buffer.from('small'));
    await storage.put(key, 'thumb', Buffer.from('small again'));

    expect(String(await buffer(await storage.get(key, 'original')))).toBe('big');
    expect(String(await buffer(await storage.get(key, 'thumb')))).toBe('small again');

    await storage.delete(key);
    await storage.delete(key);

    await expect(storage.get(key, 'original')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(filesUnder(root)).toEqual([]);
  });

  it.each([
    '../../etc/passwd',
    '..',
    '',
    `${'a'.repeat(30)}/.`,
    'A'.repeat(32),
    `${'a'.repeat(32)}/../../x`,
    `${'a'.repeat(32)}\n`,
  ])('should refuse the key "%s"', async (key) => {
    await expect(storage.put(key, 'original', Buffer.from('x'))).rejects.toThrow('Invalid');
    await expect(storage.get(key, 'original')).rejects.toThrow('Invalid');
    await expect(storage.delete(key)).rejects.toThrow('Invalid');
    expect(readdirSync(parent).filter((name) => name !== 'root')).toEqual([]);
  });

  it('should refuse a variant that would leave the folder', async () => {
    const variant = '../../escape' as PhotoVariant;

    await expect(storage.put(newKey(), variant, Buffer.from('x'))).rejects.toThrow('variant');
    await expect(storage.get(newKey(), variant)).rejects.toThrow('variant');
    expect(isPhotoVariant('medium')).toBe(true);
    expect(isPhotoVariant(variant)).toBe(false);
  });

  it('should leave no half written file when a write fails', async () => {
    const key = newKey();
    // A folder where the file should go makes the last step fail.
    mkdirSync(join(root, key.slice(0, 2), key, 'original.webp'), { recursive: true });

    await expect(storage.put(key, 'original', Buffer.from('x'))).rejects.toThrow();

    expect(filesUnder(root)).toEqual([]);
  });

  it('should pass on a failure that is not a missing file', async () => {
    const broken = new DiskPhotoStorage(join(parent, 'root', 'file'), 'secret');
    writeFileSync(join(parent, 'root', 'file'), 'not a folder');

    await expect(broken.get(newKey(), 'original')).rejects.toMatchObject({ code: 'ENOTDIR' });
  });
});

describe('the stored keys', () => {
  const keysOf = async (from: DiskPhotoStorage) => {
    const keys: string[] = [];
    for await (const { storageKey } of from.storedKeys()) keys.push(storageKey);
    return keys;
  };

  it('should list the folders of photos and skip anything else', async () => {
    const folder = join(parent, 'listed');
    const listed = new DiskPhotoStorage(folder, 'secret');
    expect(await keysOf(listed)).toEqual([]);
    await listed.deleteTemporaryFiles(new Date());

    const key = newKey();
    await listed.put(key, 'thumb', Buffer.from('x'));
    mkdirSync(join(folder, key.slice(0, 2), 'not-a-key'));
    writeFileSync(join(folder, 'a-file'), 'x');

    expect(await keysOf(listed)).toEqual([key]);
  });

  it('should pass on a folder that cannot be read', async () => {
    // A link that points to itself can be listed by nobody, not even an administrator.
    const looped = join(parent, 'looped');
    symlinkSync(looped, looped);

    await expect(keysOf(new DiskPhotoStorage(looped, 'secret'))).rejects.toMatchObject({
      code: 'ELOOP',
    });
  });
});

describe('media addresses', () => {
  const now = Date.now();
  const id = '0192f3a1-7b1c-7abc-8def-123456789012';
  const queryOf = (url: string) =>
    Object.fromEntries(new URL(url, 'http://localhost').searchParams) as Record<string, string>;

  it('should give a plain address for a public photo', () => {
    expect(storage.urlFor(id, 'thumb', { signed: false })).toBe(`/api/v1/media/${id}/thumb`);
  });

  it('should open only the signed photo and variant, for an hour', () => {
    const query = queryOf(mediaUrl('secret', id, 'thumb', { signed: true }, now));
    const valid = (changes: object, variant: PhotoVariant = 'thumb', at = now) =>
      hasValidSignature('secret', id, variant, { ...query, ...changes }, at);

    expect(valid({})).toBe(true);
    expect(valid({}, 'original')).toBe(false);
    expect(valid({}, 'thumb', now + 3_601_000)).toBe(false);
    expect(valid({ expires: String(Number(query.expires) + 60) })).toBe(false);
    expect(valid({ signature: `${query.signature}x` })).toBe(false);
    expect(valid({ signature: ['a', 'b'] })).toBe(false);
    expect(valid({ expires: 'soon' })).toBe(false);
    expect(hasValidSignature('other', id, 'thumb', query, now)).toBe(false);
    expect(hasValidSignature('secret', id, 'thumb', {}, now)).toBe(false);
  });
});
