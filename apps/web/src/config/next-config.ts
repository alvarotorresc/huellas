import { DEFAULT_LOCALE } from '@huellas/shared';
import type { NextConfig } from 'next';

/**
 * The same code is built twice: a served application, and a static export that
 * the Android app packages.
 *
 * With `showcase`, both also carry the internal page that shows the design
 * system. Its files are named `page.showcase.tsx`, which is only a page when
 * that extension is listed, so a production build cannot include it by mistake.
 */
export function nextConfig(target = 'server', showcase = false): NextConfig {
  if (target !== 'server' && target !== 'static') {
    throw new Error(`BUILD_TARGET must be "server" or "static", not "${target}"`);
  }

  const shared: NextConfig = {
    env: { BUILD_TARGET: target },
    poweredByHeader: false,
    pageExtensions: showcase ? ['showcase.tsx', 'tsx', 'ts'] : ['tsx', 'ts'],
    // Otherwise `next dev` creates files in the project on its first run.
    agentRules: false,
    // There is one root layout per language, so no layout can render the 404.
    experimental: { globalNotFound: true, agentUpgrade: false, agentFeedback: false },
  };

  if (target === 'static') {
    return { ...shared, output: 'export', distDir: 'dist-static' };
  }

  return {
    ...shared,
    // Not `.next`: a static export writes its intermediate build there and would
    // overwrite the served one.
    distDir: 'dist-server',
    // One URL per language. The static export has no server to redirect with,
    // so there `/` renders the default language itself.
    redirects: () =>
      Promise.resolve([{ source: '/', destination: `/${DEFAULT_LOCALE}`, permanent: false }]),
    headers: () =>
      Promise.resolve([
        {
          source: '/:path*',
          headers: [
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'X-Frame-Options', value: 'DENY' },
            { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
            { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          ],
        },
      ]),
  };
}
