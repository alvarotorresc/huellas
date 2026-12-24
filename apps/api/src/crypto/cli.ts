// Operator commands for the contact keys:
//
//   node dist/crypto/cli.js init | add-key | rotate | verify | retire <version>
//
// They read CONTACT_KEYS_FILE and DATABASE_URL. See README.md next to this file.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { AesContactCrypto } from './aes-contact-crypto.js';
import {
  addContactKey,
  generateContactKeys,
  readContactKeysFile,
  removeContactKey,
  writeContactKeysFile,
} from './contact-keys.js';
import {
  countRowsOnOtherVersions,
  rotateContactKeys,
  verifyContactKeys,
} from './encrypted-columns.js';

const USAGE = 'Usage: contact-keys init | add-key | rotate | verify | retire <version>';

export interface CliContext {
  env: Record<string, string | undefined>;
  write: (line: string) => void;
}

/** Records who changed the keys and when, in the administration log. */
async function audit(prisma: PrismaClient, action: string, details: object, context: CliContext) {
  const admin = await prisma.user.findFirst({ where: { isAdmin: true }, select: { id: true } });
  if (!admin) {
    context.write('There is no administrator account: write this operation down by hand.');
    return;
  }
  await prisma.adminAuditLog.create({
    data: { adminUserId: admin.id, action, targetType: 'CONTACT_KEYS', details },
  });
}

async function withDatabase<Result>(
  context: CliContext,
  run: (prisma: PrismaClient) => Promise<Result>,
): Promise<Result> {
  const connectionString = context.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    return await run(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

/** Returns the exit code. */
export async function runContactKeysCli(args: string[], context: CliContext): Promise<number> {
  const [command, argument] = args;
  const path = context.env.CONTACT_KEYS_FILE;
  if (!path) {
    context.write('CONTACT_KEYS_FILE is required');
    return 1;
  }

  if (command === 'init') {
    if (existsSync(path)) {
      context.write('The file already exists. Use add-key to add a version.');
      return 1;
    }
    writeContactKeysFile(path, generateContactKeys());
    context.write('Created version 1. Keep a copy apart from the database backups.');
    return 0;
  }

  if (command === 'add-key') {
    const next = addContactKey(readContactKeysFile(path));
    writeContactKeysFile(path, next);
    context.write(`Version ${next.active} is active. Restart the API and then run rotate.`);
    return 0;
  }

  const keys = readContactKeysFile(path);
  const crypto = new AesContactCrypto(keys);

  if (command === 'verify') {
    const { checked, unreadable } = await withDatabase(context, (prisma) =>
      verifyContactKeys(prisma, crypto),
    );
    for (const { table, id } of unreadable) context.write(`Cannot be read: ${table} ${id}`);
    context.write(`${checked} encrypted rows checked, ${unreadable.length} cannot be read.`);
    return unreadable.length === 0 ? 0 : 1;
  }

  if (command === 'rotate') {
    return withDatabase(context, async (prisma) => {
      const { rotated, unreadable, remaining } = await rotateContactKeys(prisma, crypto);
      for (const { table, id } of unreadable) context.write(`Cannot be read: ${table} ${id}`);
      context.write(`${rotated} rows encrypted with version ${keys.active}, ${remaining} left.`);
      await audit(
        prisma,
        'CONTACT_KEYS_ROTATED',
        { version: keys.active, rotated, remaining },
        context,
      );
      return remaining === 0 ? 0 : 1;
    });
  }

  if (command === 'retire' && argument && /^\d+$/.test(argument)) {
    const version = Number(argument);
    const next = removeContactKey(keys, version);
    return withDatabase(context, async (prisma) => {
      const inUse = await countRowsOnOtherVersions(prisma, { equals: version });
      if (inUse > 0) {
        context.write(`${inUse} rows still use version ${version}. Run rotate first.`);
        return 1;
      }
      writeContactKeysFile(path, next);
      await audit(prisma, 'CONTACT_KEY_RETIRED', { version }, context);
      context.write(`Version ${version} removed. Restart the API.`);
      return 0;
    });
  }

  context.write(USAGE);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = (line: string) => process.stdout.write(`${line}\n`);
  try {
    process.exitCode = await runContactKeysCli(process.argv.slice(2), { env: process.env, write });
  } catch (error) {
    write(error instanceof Error ? error.message : 'Failed');
    process.exitCode = 1;
  }
}
