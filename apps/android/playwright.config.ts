// The screens of the packaged app in Chrome without a window, at the size of a
// phone, with a stand-in for Android. It needs the local database, seeded:
//
//   pnpm db:up && pnpm db:migrate && pnpm db:seed
//   pnpm --filter @huellas/android check:screens
import { defineConfig } from '@playwright/test';
import { API_URL, apiEnv } from './e2e/settings.ts';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/runs',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  globalSetup: './e2e/build.ts',
  use: {
    channel: 'chrome',
    headless: true,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    // Chrome asks before a page reaches this computer. A WebView does not.
    permissions: ['local-network-access'],
    // The map needs WebGL, which a machine without a graphics card only has in software.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'pnpm run build && node dist/main.js',
    cwd: '../api',
    url: `${API_URL}/health`,
    timeout: 180_000,
    env: apiEnv,
  },
});
