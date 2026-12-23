// @vitest-environment node
// The service worker is a plain file outside the bundle: it is run here against a
// browser made of spies.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const code = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

type Listener = (event: Record<string, unknown>) => void;

function worker(windows: unknown[] = []) {
  const listeners: Record<string, Listener> = {};
  const self = {
    location: new URL('https://web.test/sw.js?api=https%3A%2F%2Fapi.test'),
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
    skipWaiting: vi.fn(),
    clients: {
      claim: vi.fn(),
      matchAll: vi.fn(() => Promise.resolve(windows)),
      openWindow: vi.fn(),
    },
    registration: { showNotification: vi.fn(() => Promise.resolve()) },
  };
  const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('self', 'fetch', code) as (global: object, send: object) => void;
  run(self, fetch);

  const fire = async (name: string, event: Record<string, unknown>) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[name]!({ ...event, waitUntil: (work: Promise<unknown>) => (done = work) });
    await done;
  };
  return { self, fetch, fire };
}

const message = {
  notificationId: 'n1',
  token: 't1',
  title: 'Toby: hay un aviso',
  body: 'Lo han visto en Triana.',
  url: 'https://web.test/n/n1',
  tag: 'n1',
};

describe('the service worker', () => {
  let tab: { navigate: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    tab = { navigate: vi.fn(), focus: vi.fn() };
    tab.navigate.mockResolvedValue(tab);
  });

  it('should show a push and say to the API that it arrived', async () => {
    const { self, fetch, fire } = worker();

    await fire('push', { data: { json: () => message } });

    expect(self.registration.showNotification).toHaveBeenCalledWith(message.title, {
      body: message.body,
      tag: 'n1',
      data: { url: message.url },
      lang: 'es',
    });
    const [address, options] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(address.href).toBe('https://api.test/api/v1/push-acks');
    expect(JSON.parse(options.body as string)).toEqual({ notificationId: 'n1', token: 't1' });
  });

  it('should ignore a push it cannot read', async () => {
    const { self, fire } = worker();

    await fire('push', {
      data: {
        json: () => {
          throw new SyntaxError();
        },
      },
    });

    expect(self.registration.showNotification).not.toHaveBeenCalled();
  });

  it('should move the open window to the screen of the notification', async () => {
    const { self, fire } = worker([tab]);
    const close = vi.fn();

    await fire('notificationclick', { notification: { close, data: { url: message.url } } });

    expect(close).toHaveBeenCalled();
    expect(tab.navigate).toHaveBeenCalledWith(message.url);
    expect(tab.focus).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it('should open a window when there is none, and never another site', async () => {
    const { self, fire } = worker();

    await fire('notificationclick', {
      notification: { close: vi.fn(), data: { url: 'https://elsewhere.test/n/1' } },
    });

    expect(self.clients.openWindow).toHaveBeenCalledWith('https://web.test/');
  });
});
