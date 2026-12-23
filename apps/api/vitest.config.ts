import { defineProject } from 'vitest/config';

export default defineProject({
  // NestJS resolves constructor dependencies from the decorator metadata.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: { name: 'api', include: ['src/**/*.test.ts', 'test/**/*.test.ts'] },
});
