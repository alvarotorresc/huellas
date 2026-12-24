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

/**
 * The mailbox answers go to, `MAIL_REPLY_TO`. Without one that somebody reads, no
 * message asks to be answered.
 */
export function parseReplyTo(source: Record<string, string | undefined>): string | undefined {
  const address = z
    .email()
    .optional()
    .safeParse(source.MAIL_REPLY_TO || undefined);
  if (!address.success) throw new Error('Invalid environment variable: MAIL_REPLY_TO');
  return address.data;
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
