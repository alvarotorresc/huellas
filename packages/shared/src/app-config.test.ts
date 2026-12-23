import { describe, expect, it } from 'vitest';
import { appConfig } from './app-config.js';

declare global {
  interface ImportMeta {
    glob(patterns: string[], options: object): Record<string, string>;
  }
}

// Source files of every package and application, as text.
const sources = import.meta.glob(
  [
    '../../*/src/**/*.{ts,tsx,json}',
    '../../../apps/*/src/**/*.{ts,tsx,json}',
    '!**/*.test.{ts,tsx}',
    '!**/generated/**',
    '!**/i18n/**',
  ],
  { query: '?raw', import: 'default', eager: true },
);

describe('appConfig', () => {
  it('should use an identifier that Android accepts', () => {
    expect(appConfig.applicationId).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
  });

  it('should be the only source file that writes the name or a personal domain', () => {
    const paths = Object.keys(sources);
    const offenders = paths.filter((path) => {
      const content = sources[path] ?? '';
      return content.includes(appConfig.displayName) || content.includes('alvarotc');
    });

    expect(paths.length).toBeGreaterThan(5);
    expect(offenders).toEqual([expect.stringContaining('app-config.ts')]);
  });
});
