// A database of its own for the tests that read or change every row of a table,
// so that they neither see nor touch what other test files write.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../../generated/prisma/client.js';

const API_ROOT = new URL('../../../', import.meta.url);

export interface IsolatedDatabase {
  /** Connection of the API role. */
  url: string;
  prisma: PrismaClient;
  drop(): Promise<void>;
}

export async function createIsolatedDatabase(name: string): Promise<IsolatedDatabase> {
  const owner = new URL(process.env.MIGRATION_DATABASE_URL!);
  const app = new URL(process.env.DATABASE_URL!);
  const database = `${app.pathname.slice(1)}_${name}`;
  owner.pathname = app.pathname = `/${database}`;

  const onServer = async (...statements: string[]) => {
    const server = new URL(owner);
    server.pathname = '/postgres';
    const client = new pg.Client({ connectionString: server.href });
    await client.connect();
    try {
      for (const statement of statements) await client.query(statement);
    } finally {
      await client.end();
    }
  };
  const quoted = pg.escapeIdentifier(database);
  const drop = `DROP DATABASE IF EXISTS ${quoted} WITH (FORCE)`;

  await onServer(drop, `CREATE DATABASE ${quoted}`);
  execFileSync(
    fileURLToPath(new URL('node_modules/.bin/prisma', API_ROOT)),
    ['migrate', 'deploy'],
    {
      cwd: fileURLToPath(API_ROOT),
      env: { ...process.env, MIGRATION_DATABASE_URL: owner.href },
      stdio: 'pipe',
    },
  );

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: app.href }) });
  return {
    url: app.href,
    prisma,
    drop: async () => {
      await prisma.$disconnect();
      await onServer(drop);
    },
  };
}
