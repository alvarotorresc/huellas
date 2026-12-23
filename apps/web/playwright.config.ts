// The journeys of real people, in Chrome without a window, against the API and the
// web built from this checkout. They need the local database, migrated and seeded:
//
//   pnpm db:up && pnpm db:migrate && pnpm db:seed
//   pnpm --filter @huellas/web e2e
//
// They publish sightings into that database, so it must hold invented data only.
import { defineConfig } from '@playwright/test';
import {
  API_PORT,
  API_URL,
  GEOCODER_PORT,
  GEOCODER_URL,
  MAIL_DIR,
  PHOTO_DIR,
  PUSH_KEY,
  WEB_PORT,
  WEB_URL,
} from './e2e/environment';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  // Each journey writes to the same database and reads the same map.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    channel: 'chrome',
    headless: true,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-failure',
    // The map needs WebGL, which a machine without a graphics card only has in software.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: [
    {
      command: `node e2e/geocoder.mjs ${GEOCODER_PORT}`,
      url: GEOCODER_URL,
    },
    {
      command: 'pnpm run build && node dist/main.js',
      cwd: '../api',
      url: `${API_URL}/health`,
      timeout: 180_000,
      env: {
        NODE_ENV: 'development',
        API_PORT: String(API_PORT),
        DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://huellas_app@localhost:5439/huellas',
        CORS_ORIGINS: WEB_URL,
        WEB_URL,
        API_URL,
        LOG_LEVEL: 'warn',
        // Lets each journey come from its own address, so that none uses up the
        // allowance of the others.
        TRUSTED_PROXY_HOPS: '1',
        MAIL_TRANSPORT: 'sink',
        MAIL_SINK_DIR: MAIL_DIR,
        PHOTO_DIR,
        GEOCODING_URL: GEOCODER_URL,
      },
    },
    {
      command: `pnpm run build:server && pnpm exec next start --port ${WEB_PORT}`,
      url: `${WEB_URL}/es`,
      timeout: 300_000,
      env: {
        API_URL,
        WEB_URL,
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: PUSH_KEY,
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
