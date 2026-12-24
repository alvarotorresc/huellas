import { existsSync } from 'node:fs';
import { defineProject } from 'vitest/config';

// Tests run next to the database of the local `.env`, when there is one.
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

/** The same server as `url`, on a database that only the tests use. */
function testDatabase(url: string | undefined, role: string, suffix: string): string {
  const result = new URL(url ?? `postgresql://${role}@localhost:5439/huellas`);
  result.pathname += suffix;
  return result.href;
}

const { DATABASE_URL, MIGRATION_DATABASE_URL } = process.env;

export default defineProject({
  // NestJS resolves constructor dependencies from the decorator metadata.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    name: 'api',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['test/database/setup.ts'],
    // Every file starts the whole application against one database server, and
    // with all of them running at once a test can take several seconds.
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: testDatabase(DATABASE_URL, 'huellas_app', '_test'),
      MIGRATION_DATABASE_URL: testDatabase(MIGRATION_DATABASE_URL, 'huellas', '_test'),
      CONSTRAINTS_DATABASE_URL: testDatabase(
        MIGRATION_DATABASE_URL,
        'huellas',
        '_constraints_test',
      ),
      ERASURES_DATABASE_URL: testDatabase(MIGRATION_DATABASE_URL, 'huellas', '_erasures_test'),
      // No test calls the public geocoder: nothing listens on this port.
      GEOCODING_URL: 'http://127.0.0.1:9',
    },
  },
});
