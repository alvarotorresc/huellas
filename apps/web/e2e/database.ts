// What only time or the administration could do, written straight into the
// database of the journeys.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { apiEnv, MIGRATION_DATABASE_URL } from './environment';

const API = fileURLToPath(new URL('../../api', import.meta.url));

export function sql(statement: string): void {
  execFileSync('pnpm', ['exec', 'prisma', 'db', 'execute', '--stdin'], {
    cwd: API,
    input: statement,
    env: { ...process.env, MIGRATION_DATABASE_URL },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

const CLOCK_PORT = 3103;

/**
 * The clocks run when the API starts and then every quarter of an hour. A second
 * one, started for the occasion, runs them now and sends what falls due.
 */
export async function runClocks(until: () => Promise<unknown>): Promise<void> {
  const api = spawn('node', ['dist/main.js'], {
    cwd: API,
    env: { ...process.env, ...apiEnv(Number(process.env.E2E_CLOCK_PORT ?? CLOCK_PORT)) },
    stdio: 'ignore',
  });
  try {
    await until();
  } finally {
    api.kill();
  }
}
