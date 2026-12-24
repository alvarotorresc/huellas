// Where the check of the packaged screens runs. The ports are its own, so that it
// does not collide with a running application.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const API_PORT = Number(process.env.E2E_APP_API_PORT ?? 3171);
export const API_URL = `http://localhost:${API_PORT}`;
/** The origin the app has inside Android. */
export const APP_URL = 'https://localhost';

const scratch = join(tmpdir(), `lost-pets-app-${API_PORT}`);
export const MAIL_DIR = join(scratch, 'mail');

export const apiEnv: Record<string, string> = {
  NODE_ENV: 'development',
  API_PORT: String(API_PORT),
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://huellas_app@localhost:5439/huellas',
  CORS_ORIGINS: APP_URL,
  WEB_URL: 'http://localhost:3100',
  API_URL,
  LOG_LEVEL: 'warn',
  APP_SECRET: 'only-for-this-check-and-nothing-else-0123456789', // gitleaks:allow
  MAIL_TRANSPORT: 'sink',
  MAIL_SINK_DIR: MAIL_DIR,
  PHOTO_DIR: join(scratch, 'photos'),
};
