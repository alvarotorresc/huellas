import { defineConfig } from 'vitest/config';

/** Coverage required of a set of files. */
function minimum(percent: number) {
  return { lines: percent, functions: percent, branches: percent, statements: percent };
}

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/api', 'apps/web'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'apps/api/src/**/*.ts', 'apps/web/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        // Doubles and fixtures of the tests.
        '**/testing/**',
        'apps/api/src/generated/**',
        'apps/api/src/main.ts',
        // Declarations of what the modules offer each other.
        'apps/api/src/common/ports/**',
      ],
      reporter: ['text', 'lcov'],
      thresholds: {
        ...minimum(85),
        // Where a mistake shows a contact, an exact point or somebody else's data.
        'packages/shared/src/matching/**': minimum(95),
        'packages/shared/src/geo/fuzz.ts': minimum(95),
        'apps/api/src/auth/**': minimum(95),
        'apps/api/src/crypto/**': minimum(95),
      },
    },
  },
});
