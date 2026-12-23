import { appConfig } from '@huellas/shared';
import { z } from 'zod';

type NodeEnv = 'development' | 'test' | 'production';

function parseOrigin(name: 'WEB_URL' | 'API_URL', value: string | undefined, fallback: string) {
  const url = z
    .url({ protocol: /^https?$/ })
    .default(fallback)
    .safeParse(value || undefined);
  if (!url.success) throw new Error(`Invalid environment variable: ${name}`);
  return url.data.replace(/\/+$/, '');
}

/** Where the web application is, for the links inside messages. `WEB_URL`. */
export function parseWebUrl(source: Record<string, string | undefined>, nodeEnv: NodeEnv): string {
  const fallback =
    nodeEnv === 'production' ? `https://${appConfig.domain}` : 'http://localhost:3100';
  return parseOrigin('WEB_URL', source.WEB_URL, fallback);
}

/** Where the API is, for the photos inside an email. `API_URL`. */
export function parseApiUrl(source: Record<string, string | undefined>, nodeEnv: NodeEnv): string {
  const fallback =
    nodeEnv === 'production' ? `https://api.${appConfig.domain}` : 'http://localhost:3101';
  return parseOrigin('API_URL', source.API_URL, fallback);
}
