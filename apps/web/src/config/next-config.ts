import { appConfig, DEFAULT_LOCALE } from '@huellas/shared';
import type { NextConfig } from 'next';
import { apiUrlOf } from '../api/config';
import { contentSecurityPolicy } from './csp';

/** The address printed on posters and sent around: the prefix and the code. */
const SHORT_LINK = `/:code(${appConfig.codePrefix}-[0-9A-Za-z]{5,8})`;

/**
 * The same code is built twice: a served application, and a static export that
 * the Android app packages. A file that only one of them can build says so in its
 * name: `page.server.tsx` or `page.static.tsx`.
 *
 * With `showcase`, both also carry the internal page that shows the design
 * system. Its files are named `page.showcase.tsx`, which is only a page when
 * that extension is listed, so a production build cannot include it by mistake.
 */
export function nextConfig(
  target = 'server',
  showcase = false,
  env: {
    API_URL?: string;
    WEB_URL?: string;
    GOOGLE_SIGN_IN?: string;
    GOOGLE_SERVER_CLIENT_ID?: string;
  } = {},
): NextConfig {
  if (target !== 'server' && target !== 'static') {
    throw new Error(`BUILD_TARGET must be "server" or "static", not "${target}"`);
  }

  const only = target === 'server' ? ['server.tsx', 'server.ts'] : ['static.tsx', 'static.ts'];
  const shared: NextConfig = {
    // Empty means the default of `api/config.ts`.
    env: {
      BUILD_TARGET: target,
      API_URL: env.API_URL ?? '',
      WEB_URL: env.WEB_URL ?? '',
      // `1` when the API has its Google keys: only then is the button offered.
      GOOGLE_SIGN_IN: env.GOOGLE_SIGN_IN ?? '',
      // The web client of Google, for the sign-in button of the Android app.
      GOOGLE_SERVER_CLIENT_ID: env.GOOGLE_SERVER_CLIENT_ID ?? '',
    },
    poweredByHeader: false,
    pageExtensions: [...only, ...(showcase ? ['showcase.tsx'] : []), 'tsx', 'ts'],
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
    rewrites: () =>
      Promise.resolve({
        // The map is one page for everybody. Opened on a sighting it is drawn apart, so
        // that a message can say which one: only the first page somebody asks for, as
        // moving inside the application (`rsc`) needs the map to stay where it is.
        beforeFiles: [
          {
            source: '/:locale/explore',
            has: [{ type: 'query', key: 'sighting', value: '(?<sighting>[0-9a-fA-F-]{36})' }],
            missing: [{ type: 'header', key: 'rsc' }],
            destination: '/:locale/explore/:sighting',
          },
        ],
        afterFiles: [
          { source: SHORT_LINK, destination: `/${DEFAULT_LOCALE}/:code` },
          { source: `${SHORT_LINK}/poster`, destination: `/${DEFAULT_LOCALE}/:code/poster` },
        ],
        fallback: [],
      }),
    headers: () =>
      Promise.resolve([
        {
          source: '/:path*',
          headers: [
            {
              key: 'Content-Security-Policy',
              value: contentSecurityPolicy(
                apiUrlOf(env.API_URL, process.env.NODE_ENV === 'production'),
                { development: process.env.NODE_ENV === 'development' },
              ),
            },
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'X-Frame-Options', value: 'DENY' },
            { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            // The place of the device is asked by the pages themselves, and by
            // nothing that they embed.
            { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
            { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          ],
        },
      ]),
  };
}
