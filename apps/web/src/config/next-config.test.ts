import { describe, expect, it } from 'vitest';
import { nextConfig } from './next-config';

describe('nextConfig', () => {
  describe('served build', () => {
    it('should be the default target', () => {
      expect(nextConfig()).toMatchObject({
        distDir: 'dist-server',
        env: { BUILD_TARGET: 'server' },
      });
      expect(nextConfig().output).toBeUndefined();
    });

    it('should send the root to the default language', async () => {
      await expect(nextConfig('server').redirects?.()).resolves.toEqual([
        { source: '/', destination: '/es', permanent: false },
      ]);
    });

    it('should set security headers on every path', async () => {
      const rules = await nextConfig('server').headers?.();
      const keys = rules?.[0]?.headers.map((header) => header.key);

      expect(rules?.[0]?.source).toBe('/:path*');
      expect(keys).toContain('X-Content-Type-Options');
      expect(keys).toContain('Strict-Transport-Security');
    });
  });

  describe('static build', () => {
    it('should export files without anything that needs a server', () => {
      const config = nextConfig('static');

      expect(config).toMatchObject({ output: 'export', distDir: 'dist-static' });
      expect(config.redirects).toBeUndefined();
      expect(config.headers).toBeUndefined();
    });
  });

  it.each(['server', 'static'])('should not let the %s target write into the project', (target) => {
    expect(nextConfig(target)).toMatchObject({
      agentRules: false,
      experimental: { agentUpgrade: false, agentFeedback: false },
    });
  });

  it.each(['server', 'static'])(
    'should only make the sample page a page of %s when asked',
    (target) => {
      expect(nextConfig(target).pageExtensions).toEqual(['tsx', 'ts']);
      expect(nextConfig(target, true).pageExtensions).toEqual(['showcase.tsx', 'tsx', 'ts']);
    },
  );

  it('should reject an unknown target', () => {
    expect(() => nextConfig('mobile')).toThrow(/BUILD_TARGET/);
  });
});
