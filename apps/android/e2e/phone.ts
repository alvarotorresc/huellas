// A phone made of spies: the files of the APK served at the address they have
// inside Android, and Capacitor's own bridge talking to answers written here.
import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_URL } from './settings.ts';

const assets = fileURLToPath(new URL('../android/app/src/main/assets/public', import.meta.url));
const bridge = join(
  dirname(createRequire(import.meta.url).resolve('@capacitor/android/package.json')),
  'capacitor/src/main/assets/native-bridge.js',
);

/** As the app serves them: the page of each screen, and the home for the rest. */
function fileFor(pathname: string): string {
  if (pathname === '/') return 'index.html';
  if (extname(pathname)) return pathname;
  return existsSync(join(assets, `${pathname}.html`)) ? `${pathname}.html` : 'index.html';
}

export interface Call {
  plugin: string;
  method: string;
  options: Record<string, unknown>;
}

interface Android {
  /** The link the app is opened with. */
  launch?: string;
}

/** Runs in the page before anything else. */
function stand({ launch }: Android) {
  const calls: Call[] = [];
  const kept = new Map<string, string>();
  const listeners = new Map<string, { callbackId: string; pluginId: string }>();
  interface Sent {
    callbackId: string;
    pluginId: string;
    methodName: string;
    options: Record<string, string>;
  }
  const answer = (
    to: { callbackId: string; pluginId: string },
    data: unknown,
    save = false,
  ): void => {
    setTimeout(() => {
      android.onmessage?.({ data: JSON.stringify({ ...to, success: true, data, save }) });
    }, 0);
  };
  const android = {
    onmessage: null as null | ((event: { data: string }) => void),
    postMessage(raw: string) {
      const call = JSON.parse(raw) as Sent;
      const { pluginId: plugin, methodName: method, options } = call;
      calls.push({ plugin, method, options });
      if (method === 'addListener') {
        listeners.set(options.eventName!, call);
        // Android keeps the link until somebody listens for it.
        if (options.eventName === 'appUrlOpen' && launch && !sessionStorage.getItem('opened')) {
          sessionStorage.setItem('opened', 'yes');
          answer(call, { url: launch }, true);
        }
        return;
      }
      const answers: Record<string, () => unknown> = {
        'Vault.get': () => ({
          value: kept.get(options.name!) ?? sessionStorage.getItem(`vault:${options.name}`),
        }),
        'Vault.set': () => {
          kept.set(options.name!, options.value!);
          sessionStorage.setItem(`vault:${options.name}`, options.value!);
        },
        'Push.status': () => ({ state: 'unsupported' }),
        'Push.current': () => ({ token: null }),
        'Shell.capture': () => ({ uri: 'file:///cache/shared/poster.png' }),
      };
      answer(call, answers[`${plugin}.${method}`]?.() ?? {});
    },
  };
  Object.assign(window, {
    androidBridge: android,
    phone: {
      calls,
      emit: (event: string, data: unknown) => answer(listeners.get(event)!, data, true),
    },
    violations: [] as string[],
  });
  document.addEventListener('securitypolicyviolation', (event) => {
    // The validation library tries whether it may evaluate, and carries on without.
    if (event.blockedURI === 'eval') return;
    (window as unknown as { violations: string[] }).violations.push(
      `${event.violatedDirective} ${event.blockedURI}`,
    );
  });
}

/** The plugins that Android would declare. */
function declare() {
  const plugins = {
    App: ['addListener', 'removeListener', 'minimizeApp'],
    Share: ['share'],
    Browser: ['open'],
    Shell: ['vibrate', 'print', 'capture', 'paint'],
    Vault: ['get', 'set', 'remove'],
    Push: ['status', 'subscribe', 'current', 'unsubscribe', 'openSettings'],
  };
  const capacitor = (window as unknown as { Capacitor: { PluginHeaders: unknown } }).Capacitor;
  capacitor.PluginHeaders = Object.entries(plugins).map(([name, methods]) => ({
    name,
    methods: methods.map((method) => ({
      name: method,
      rtype: method === 'addListener' || method === 'removeListener' ? 'callback' : 'promise',
    })),
  }));
}

export const test = base.extend<{ android: Android; problems: string[] }>({
  android: [{}, { option: true }],
  // Playwright wants the first argument taken apart, even with nothing to take.
  // eslint-disable-next-line no-empty-pattern
  problems: async ({}, use) => {
    await use([]);
  },
  page: async ({ page, android, problems }, use) => {
    await page.route(`${APP_URL}/**`, (route) =>
      route.fulfill({ path: join(assets, fileFor(new URL(route.request().url()).pathname)) }),
    );
    await page.addInitScript(stand, android);
    await page.addInitScript({ path: bridge });
    await page.addInitScript(declare);
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      // A refusal of the API, expected on a screen of its own, is logged by Chrome.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        problems.push(message.text());
      }
    });
    await use(page);
  },
});

export { expect };

export const callsTo = (page: Page, name: string): Promise<Call[]> =>
  page.evaluate(
    (wanted) =>
      (window as unknown as { phone: { calls: Call[] } }).phone.calls.filter(
        (call) => `${call.plugin}.${call.method}` === wanted,
      ),
    name,
  );

export const emit = (page: Page, event: string, data: unknown): Promise<void> =>
  page.evaluate(
    ([name, value]) =>
      (window as unknown as { phone: { emit: (e: string, d: unknown) => void } }).phone.emit(
        name,
        value,
      ),
    [event, data] as const,
  );

export const violations = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { violations: string[] }).violations);
