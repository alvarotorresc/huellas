import js from '@eslint/js';
import eslintReact from '@eslint-react/eslint-plugin';
import next from '@next/eslint-plugin-next';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Rules that need type information load the whole program. The pre-commit hook
// turns them off to stay fast; `pnpm lint` and CI run everything.
const typeAware = process.env.ESLINT_TYPE_AWARE !== 'off';

export default defineConfig(
  globalIgnores([
    '**/dist/**',
    '**/dist-server/**',
    '**/dist-static/**',
    '**/.next/**',
    '**/coverage/**',
    '**/next-env.d.ts',
    'apps/api/src/generated/**',
    'apps/android/android/**',
    // Local, untracked folders.
    'docs/**',
    'design/**',
  ]),
  {
    // A directive for a type-aware rule looks unused when those rules are off.
    linterOptions: { reportUnusedDisableDirectives: typeAware ? 'warn' : 'off' },
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [typeAware ? tseslint.configs.recommendedTypeChecked : tseslint.configs.recommended],
    languageOptions: {
      parserOptions: {
        projectService: typeAware && { allowDefaultProject: ['vitest.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': 'error',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [
      eslintReact.configs['recommended-typescript'],
      reactHooks.configs.flat.recommended,
      next.configs['core-web-vitals'],
    ],
    settings: { next: { rootDir: 'apps/web' } },
  },
  prettier,
);
