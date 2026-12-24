// Sign-ups stop before the disk of the photos is full. On the computer of whoever
// develops, how full its disk happens to be must not stop them.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createIsolatedDatabase } from '../../src/crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../../src/crypto/testing/isolated-database.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { SignupReopeningClock } from '../../src/system-flags/signup-reopening.clock.js';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { createTestApp } from '../app.js';
import type { TestApp } from '../app.js';

const disk = { percent: 95 };
const opened: { test: TestApp; database: IsolatedDatabase }[] = [];

afterAll(async () => {
  vi.unstubAllEnvs();
  for (const { test, database } of opened) {
    await test.app.close();
    await database.drop();
  }
});

async function start(name: string, env: Record<string, string>) {
  const database = await createIsolatedDatabase(name);
  const test = await createTestApp({
    env: { DATABASE_URL: database.url, ...env },
    overrides: [[DISK_PROBE, () => Promise.resolve({ used: disk.percent, capacity: 100 })]],
  });
  opened.push({ test, database });
  const prisma = test.app.get(PrismaService);
  /** One round of the clock that follows the disk, and whether sign-ups are stopped. */
  return async (percent: number) => {
    disk.percent = percent;
    await test.app.get(SignupReopeningClock).run(new Date());
    const flag = await prisma.systemFlag.findUnique({ where: { key: 'signups.paused' } });
    return flag?.value === true;
  };
}

describe('the disk and new accounts', () => {
  it('should stop them at 90 % in production and tests', async () => {
    const paused = await start('disk_default', {});

    expect(await paused(89)).toBe(false);
    expect(await paused(90)).toBe(true);
    expect(await paused(20)).toBe(false);
  });

  it('should not stop them in development, however full', async () => {
    const paused = await start('disk_development', { NODE_ENV: 'development' });

    expect(await paused(100)).toBe(false);
  });

  it('should stop them where the environment says, also in development', async () => {
    vi.stubEnv('SIGNUPS_PAUSE_DISK_PERCENT', '70');
    const paused = await start('disk_configured', { NODE_ENV: 'development' });
    vi.unstubAllEnvs();

    expect(await paused(69)).toBe(false);
    expect(await paused(70)).toBe(true);
  });
});
