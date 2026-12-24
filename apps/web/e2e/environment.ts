// Where the journeys run. The ports can be moved when the usual ones are taken.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3100);
export const API_PORT = Number(process.env.E2E_API_PORT ?? 3101);
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const API_URL = `http://localhost:${API_PORT}`;
export const GEOCODER_PORT = Number(process.env.E2E_GEOCODER_PORT ?? 3102);
export const GEOCODER_URL = `http://127.0.0.1:${GEOCODER_PORT}`;

/** A public Web Push key, the one of the example of RFC 8291. */
export const PUSH_KEY =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'; // gitleaks:allow

const scratch = join(tmpdir(), `lost-pets-e2e-${WEB_PORT}`);
export const MAIL_DIR = join(scratch, 'mail');
export const PHOTO_DIR = join(scratch, 'photos');

/** The report that the seed of the database publishes. */
export const SEEDED = { code: 'L-7K2QX', name: 'Toby' };
export const TRIANA = { latitude: 37.3836, longitude: -6.0022 };

export const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://huellas_app@localhost:5439/huellas';
/** The owner of the tables, for what the journeys write straight into them. */
export const MIGRATION_DATABASE_URL =
  process.env.MIGRATION_DATABASE_URL ?? 'postgresql://huellas@localhost:5439/huellas';

/** What the API of the journeys runs with, whichever port it listens on. */
export const apiEnv = (port: number): Record<string, string> => ({
  NODE_ENV: 'development',
  API_PORT: String(port),
  DATABASE_URL,
  CORS_ORIGINS: WEB_URL,
  WEB_URL,
  API_URL,
  LOG_LEVEL: 'warn',
  // A throwaway value shared by every process, so that a link written by one
  // works in another.
  APP_SECRET: 'only-for-the-journeys-and-nothing-else-0123456789', // gitleaks:allow
  // Lets each journey come from its own address, so that none uses up the
  // allowance of the others.
  TRUSTED_PROXY_HOPS: '1',
  MAIL_TRANSPORT: 'sink',
  MAIL_SINK_DIR: MAIL_DIR,
  PHOTO_DIR,
  GEOCODING_URL: GEOCODER_URL,
});
