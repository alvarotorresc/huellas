import { existsSync } from 'node:fs';
import { defineProject } from 'vitest/config';

// Tests run against the database of the local `.env`, when there is one.
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineProject({
  // NestJS resolves constructor dependencies from the decorator metadata.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: { name: 'api', include: ['src/**/*.test.ts', 'test/**/*.test.ts'] },
});
