import { Prisma } from '../generated/prisma/client.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { AesContactCrypto } from './aes-contact-crypto.js';

/**
 * Every column encrypted with the contact keys. A test compares this list with the
 * database, because a column missing here would be left behind by a rotation.
 */
export const ENCRYPTED_COLUMNS = [
  {
    table: 'sighting_contacts',
    id: 'sighting_id',
    version: 'key_version',
    columns: ['phone_ciphertext', 'email_ciphertext'],
  },
  {
    table: 'lost_reports',
    id: 'id',
    version: 'owner_phone_key_version',
    columns: ['owner_phone_ciphertext'],
  },
  {
    table: 'admin_second_factors',
    id: 'user_id',
    version: 'key_version',
    columns: ['secret_ciphertext'],
  },
  {
    table: 'signup_waitlist_entries',
    id: 'id',
    version: 'key_version',
    columns: ['email_ciphertext'],
  },
] as const;

type EncryptedTable = (typeof ENCRYPTED_COLUMNS)[number];

/** The additional data a value is bound to. Whoever encrypts a column uses this. */
export function contactAad(table: string, rowId: string, column: string): string {
  return `${table}:${rowId}:${column}`;
}

export interface UnreadableRow {
  table: string;
  id: string;
}

interface Row extends Record<string, unknown> {
  id: string;
  version: number;
}

const BATCH_SIZE = 100;
const FIRST_ID = '00000000-0000-0000-0000-000000000000';

// Table and column names come only from the constant above; values are parameters.
function selectRows(
  { table, id, version, columns }: EncryptedTable,
  where: Prisma.Sql,
  after: string,
  lock: boolean,
): Prisma.Sql {
  return Prisma.sql`
    SELECT ${Prisma.raw(id)}::text AS id, ${Prisma.raw(version)} AS version,
           ${Prisma.raw(columns.join(', '))}
    FROM ${Prisma.raw(table)}
    WHERE ${where} AND ${Prisma.raw(id)} > ${after}::uuid
    ORDER BY ${Prisma.raw(id)}
    LIMIT ${BATCH_SIZE} ${Prisma.raw(lock ? 'FOR UPDATE' : '')}`;
}

/** The decrypted columns of a row, or nothing if any of them cannot be read. */
function decryptRow(crypto: AesContactCrypto, { table, columns }: EncryptedTable, row: Row) {
  try {
    return columns.flatMap((column) => {
      const data = row[column] as Uint8Array | null;
      if (!data) return [];
      return [
        { column, plain: crypto.decrypt(data, row.version, contactAad(table, row.id, column)) },
      ];
    });
  } catch {
    return undefined;
  }
}

/** Reads every encrypted value. It is how a restored backup is proved usable. */
export async function verifyContactKeys(
  prisma: PrismaClient,
  crypto: AesContactCrypto,
): Promise<{ checked: number; unreadable: UnreadableRow[] }> {
  let checked = 0;
  const unreadable: UnreadableRow[] = [];

  for (const target of ENCRYPTED_COLUMNS) {
    const where = Prisma.sql`${Prisma.raw(target.version)} IS NOT NULL`;
    let after = FIRST_ID;
    for (;;) {
      const rows = await prisma.$queryRaw<Row[]>(selectRows(target, where, after, false));
      for (const row of rows) {
        checked += 1;
        if (!decryptRow(crypto, target, row)) unreadable.push({ table: target.table, id: row.id });
      }
      if (rows.length < BATCH_SIZE) break;
      after = rows.at(-1)!.id;
    }
  }
  return { checked, unreadable };
}

/** Rows still encrypted with a version other than the active one. */
export async function countRowsOnOtherVersions(
  prisma: PrismaClient,
  version: { equals: number } | { not: number },
): Promise<number> {
  let total = 0;
  for (const { table, version: column } of ENCRYPTED_COLUMNS) {
    const condition =
      'equals' in version
        ? Prisma.sql`${Prisma.raw(column)} = ${version.equals}`
        : Prisma.sql`${Prisma.raw(column)} <> ${version.not}`;
    const [row] = await prisma.$queryRaw<[{ count: bigint }]>(
      Prisma.sql`SELECT count(*) AS count FROM ${Prisma.raw(table)} WHERE ${condition}`,
    );
    total += Number(row.count);
  }
  return total;
}

/**
 * Encrypts again with the active key whatever uses another one, in batches and
 * locking each batch. It can be stopped and run again at any point.
 */
export async function rotateContactKeys(
  prisma: PrismaClient,
  crypto: AesContactCrypto,
): Promise<{ rotated: number; unreadable: UnreadableRow[]; remaining: number }> {
  const active = crypto.activeVersion;
  let rotated = 0;
  const unreadable: UnreadableRow[] = [];

  for (const target of ENCRYPTED_COLUMNS) {
    const { table, id, version } = target;
    const where = Prisma.sql`${Prisma.raw(version)} <> ${active}`;
    let after: string | undefined = FIRST_ID;
    while (after !== undefined) {
      const from: string = after;
      after = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Row[]>(selectRows(target, where, from, true));
        for (const row of rows) {
          const values = decryptRow(crypto, target, row);
          if (!values) {
            unreadable.push({ table, id: row.id });
            continue;
          }
          const assignments = values.map(({ column, plain }) => {
            const { data } = crypto.encrypt(plain, contactAad(table, row.id, column));
            return Prisma.sql`${Prisma.raw(column)} = ${data}`;
          });
          assignments.push(Prisma.sql`${Prisma.raw(version)} = ${active}`);
          await tx.$executeRaw(Prisma.sql`
            UPDATE ${Prisma.raw(table)} SET ${Prisma.join(assignments)}
            WHERE ${Prisma.raw(id)} = ${row.id}::uuid`);
          rotated += 1;
        }
        return rows.length < BATCH_SIZE ? undefined : rows.at(-1)!.id;
      });
    }
  }
  const remaining = await countRowsOnOtherVersions(prisma, { not: active });
  return { rotated, unreadable, remaining };
}
