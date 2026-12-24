import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

/** Recreates the test databases from the migrations, so every run starts empty. */
export default async function setup(project: TestProject): Promise<void> {
  const { MIGRATION_DATABASE_URL, CONSTRAINTS_DATABASE_URL, ERASURES_DATABASE_URL } = project.config
    .env as Record<string, string>;
  const main = new URL(MIGRATION_DATABASE_URL!);
  const copies = [CONSTRAINTS_DATABASE_URL!, ERASURES_DATABASE_URL!].map((url) => new URL(url));
  const [database, ...others] = [main, ...copies].map((url) =>
    pg.escapeIdentifier(url.pathname.slice(1)),
  );

  const server = new URL(main);
  server.pathname = '/postgres';
  const client = new pg.Client({ connectionString: server.href });
  await client.connect();
  try {
    for (const name of [database, ...others]) {
      await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    }
    await client.query(`CREATE DATABASE ${database}`);
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: { ...process.env, MIGRATION_DATABASE_URL },
      stdio: 'pipe',
    });
    for (const copy of others) {
      await client.query(`CREATE DATABASE ${copy} TEMPLATE ${database}`);
    }
  } finally {
    await client.end();
  }
}
