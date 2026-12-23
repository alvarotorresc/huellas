import { appConfig } from '@huellas/shared';
import { z } from 'zod';

/** Where the web application is, for the links inside messages. `WEB_URL`. */
export function parseWebUrl(
  source: Record<string, string | undefined>,
  nodeEnv: 'development' | 'test' | 'production',
): string {
  const fallback =
    nodeEnv === 'production' ? `https://${appConfig.domain}` : 'http://localhost:3100';
  const url = z
    .url({ protocol: /^https?$/ })
    .default(fallback)
    .safeParse(source.WEB_URL || undefined);
  if (!url.success) throw new Error('Invalid environment variable: WEB_URL');
  return url.data.replace(/\/+$/, '');
}
