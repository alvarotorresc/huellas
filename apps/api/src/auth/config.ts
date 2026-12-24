import { z } from 'zod';

/** An origin such as `https://example.org`, without a path. */
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, 'must be an origin');

const schema = z.object({
  /** Where the web application is served: redirects only ever go here. */
  WEB_URL: origin.default('http://localhost:3100'),
  /** Where the browser reaches this API, for Google to send people back. */
  API_URL: origin.default('http://localhost:3101'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  SIGN_IN_CODE_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  SIGN_IN_LINK_MINUTES: z.coerce.number().int().min(1).max(1440).default(120),
  SIGN_IN_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  SIGN_IN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(180),
  SIGN_IN_DAILY_EMAILS: z.coerce.number().int().min(1).default(200),
  SIGN_IN_RESERVED_EMAILS: z.coerce.number().int().min(0).default(50),
});

export interface AuthConfig {
  webUrl: string;
  apiUrl: string;
  /** `null` turns "Sign in with Google" off. */
  google: {
    clientId: string;
    clientSecret: string;
    authorizationUrl: string;
    tokenUrl: string;
    jwksUrl: string;
    issuers: string[];
  } | null;
  codeSeconds: number;
  linkSeconds: number;
  attempts: number;
  lockSeconds: number;
  sessionSeconds: number;
  /** Emails with a code or a link a day, all addresses together. */
  dailyEmails: number;
  /** Of those, kept for addresses that have signed in before. */
  reservedEmails: number;
}

export const AUTH_CONFIG = Symbol('AuthConfig');

export function parseAuthConfig(source: Record<string, string | undefined>): AuthConfig {
  // A variable left empty in a `.env` file is a variable that is not set.
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value));
  const result = schema.safeParse(set);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  if (source.NODE_ENV === 'production' && !(source.WEB_URL && source.API_URL)) {
    throw new Error('WEB_URL and API_URL are required in production');
  }
  const env = result.data;
  return {
    webUrl: env.WEB_URL,
    apiUrl: env.API_URL,
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
            tokenUrl: 'https://oauth2.googleapis.com/token',
            jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
            issuers: ['https://accounts.google.com', 'accounts.google.com'],
          }
        : null,
    codeSeconds: env.SIGN_IN_CODE_MINUTES * 60,
    linkSeconds: env.SIGN_IN_LINK_MINUTES * 60,
    attempts: env.SIGN_IN_ATTEMPTS,
    lockSeconds: env.SIGN_IN_LOCK_MINUTES * 60,
    sessionSeconds: env.SESSION_DAYS * 24 * 60 * 60,
    dailyEmails: env.SIGN_IN_DAILY_EMAILS,
    reservedEmails: env.SIGN_IN_RESERVED_EMAILS,
  };
}
