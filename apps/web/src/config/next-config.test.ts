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

    it('should answer the short address of a poster with the page of the report', async () => {
      await expect(nextConfig('server').rewrites?.()).resolves.toMatchObject({
        afterFiles: [
          { source: '/:code(L-[0-9A-Za-z]{5,8})', destination: '/es/:code' },
          { source: '/:code(L-[0-9A-Za-z]{5,8})/poster', destination: '/es/:code/poster' },
        ],
      });
    });

    it('should draw the map apart only when it is opened on a sighting', async () => {
      const { beforeFiles } = (await nextConfig('server').rewrites!()) as {
        beforeFiles: { has: { value: string }[]; missing: unknown[] }[];
      };
      const sighting = new RegExp(`^${beforeFiles[0]!.has[0]!.value}$`);

      expect(beforeFiles).toHaveLength(1);
      expect(sighting.test('01890000-0000-7000-8000-000000000043')).toBe(true);
      expect(sighting.test('../../admin')).toBe(false);
      expect(beforeFiles[0]!.missing).toEqual([{ type: 'header', key: 'rsc' }]);
    });

    it('should let only its own pages ask for the location', async () => {
      const rules = await nextConfig('server').headers?.();

      expect(rules?.[0]?.headers).toContainEqual({
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(self)',
      });
    });

    it('should allow its pages nothing but itself, the API and the map', async () => {
      const rules = await nextConfig('server', false, { API_URL: 'https://api.example.test/' })
        .headers!();
      const policy = rules[0]!.headers.find(({ key }) => key === 'Content-Security-Policy')!.value;

      expect(policy).toContain("default-src 'self'");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).toContain("object-src 'none'");
      expect(policy).toContain(
        "connect-src 'self' https://api.example.test https://tiles.openfreemap.org",
      );
      expect(policy).not.toContain('unsafe-eval');
    });

    it('should run no handler written into the markup', async () => {
      const rules = await nextConfig('server').headers!();
      const policy = rules[0]!.headers.find(({ key }) => key === 'Content-Security-Policy')!.value;

      expect(policy).toContain("script-src-attr 'none'");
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
      expect(nextConfig(target).pageExtensions).not.toContain('showcase.tsx');
      expect(nextConfig(target, true).pageExtensions).toContain('showcase.tsx');
    },
  );

  it('should build in each target only the pages that it can', () => {
    expect(nextConfig('server').pageExtensions).toEqual(['server.tsx', 'server.ts', 'tsx', 'ts']);
    expect(nextConfig('static').pageExtensions).toEqual(['static.tsx', 'static.ts', 'tsx', 'ts']);
  });

  it('should pass the addresses it was given on to the pages', () => {
    const env = { API_URL: 'https://api.test', WEB_URL: 'https://web.test' };

    expect(nextConfig('server', false, env).env).toMatchObject(env);
    expect(nextConfig('static').env).toMatchObject({ API_URL: '', WEB_URL: '' });
  });

  it('should reject an unknown target', () => {
    expect(() => nextConfig('mobile')).toThrow(/BUILD_TARGET/);
  });
});
