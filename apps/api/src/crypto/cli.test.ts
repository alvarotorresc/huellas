import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AesContactCrypto } from './aes-contact-crypto.js';
import { runContactKeysCli } from './cli.js';
import { readContactKeysFile } from './contact-keys.js';
import { seedEncryptedRows } from './testing/encrypted-rows.js';
import { createIsolatedDatabase } from './testing/isolated-database.js';
import type { IsolatedDatabase } from './testing/isolated-database.js';

let database: IsolatedDatabase;
let userId: string;
const directory = mkdtempSync(join(tmpdir(), 'cli-'));
const path = join(directory, 'keys.json');

beforeAll(async () => {
  database = await createIsolatedDatabase('cli');
}, 60_000);
afterAll(async () => {
  await database.drop();
  rmSync(directory, { recursive: true, force: true });
}, 60_000);

async function run(args: string[], env: Record<string, string | undefined> = {}) {
  const lines: string[] = [];
  const code = await runContactKeysCli(args, {
    env: { CONTACT_KEYS_FILE: path, DATABASE_URL: database.url, ...env },
    write: (line) => lines.push(line),
  });
  return { code, output: lines.join('\n') };
}

const auditLog = () => database.prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'asc' } });

describe('the contact keys commands', () => {
  it('should create the file only once', async () => {
    expect(await run(['init'])).toMatchObject({ code: 0 });
    expect(await run(['init'])).toMatchObject({ code: 1 });
    expect(readContactKeysFile(path).active).toBe(1);
    ({ userId } = await seedEncryptedRows(
      database.prisma,
      new AesContactCrypto(readContactKeysFile(path)),
    ));
  });

  it('should add a version, rotate to it and say who did', async () => {
    await run(['add-key']);

    const withoutAdmin = await run(['rotate']);

    expect(withoutAdmin.code).toBe(0);
    expect(withoutAdmin.output).toContain('4 rows encrypted with version 2, 0 left.');
    expect(withoutAdmin.output).toContain('write this operation down');
    expect(await auditLog()).toEqual([]);

    await database.prisma.user.update({ where: { id: userId }, data: { isAdmin: true } });
    await run(['add-key']);
    await run(['rotate']);

    expect(await auditLog()).toMatchObject([
      { adminUserId: userId, action: 'CONTACT_KEYS_ROTATED', details: { version: 3, rotated: 4 } },
    ]);
  });

  it('should retire a version only when no row uses it', async () => {
    await run(['add-key']);

    expect(await run(['retire', '3'])).toMatchObject({
      code: 1,
      output: '4 rows still use version 3. Run rotate first.',
    });
    expect(await run(['retire', '2'])).toMatchObject({ code: 0 });
    expect([...readContactKeysFile(path).keys.keys()]).toEqual([1, 3, 4]);
    expect((await auditLog()).at(-1)).toMatchObject({ action: 'CONTACT_KEY_RETIRED' });
    await expect(run(['retire', '4'])).rejects.toThrow('active key');
  });

  it('should fail when something cannot be read', async () => {
    expect(await run(['verify'])).toEqual({
      code: 0,
      output: '4 encrypted rows checked, 0 cannot be read.',
    });
    const other = join(directory, 'other.json');
    await run(['init'], { CONTACT_KEYS_FILE: other });

    const verified = await run(['verify'], { CONTACT_KEYS_FILE: other });
    const rotated = await run(['rotate'], { CONTACT_KEYS_FILE: other });

    expect(verified.code).toBe(1);
    expect(verified.output).toContain(`Cannot be read: admin_second_factors ${userId}`);
    expect(rotated.code).toBe(1);
    expect(rotated.output).toContain('4 left');
  });

  it('should explain what it needs', async () => {
    expect(await run(['unknown'])).toMatchObject({ code: 1 });
    expect((await run(['retire', 'x'])).output).toContain('Usage');
    expect(await run(['verify'], { CONTACT_KEYS_FILE: undefined })).toMatchObject({ code: 1 });
    await expect(run(['verify'], { DATABASE_URL: undefined })).rejects.toThrow('DATABASE_URL');
  });
});
