/* global self */
// Shows what the API pushes, says that it arrived and opens the exact screen it
// is about. Its buttons only open a screen too. Its address carries the origin of the API, which a static file
// cannot read from anywhere else.
const api = new URL(self.location.href).searchParams.get('api');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function acknowledge(notificationId, token) {
  if (!api || !notificationId || !token) return Promise.resolve();
  return fetch(new URL('/api/v1/push-acks', api), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notificationId, token }),
  }).catch(() => undefined);
}

/** The buttons of a message, which arrive as a JSON list of titles and addresses. */
function buttonsOf(actions) {
  try {
    const list = JSON.parse(actions || '[]');
    return list.filter((button) => button.title && button.url);
  } catch {
    return [];
  }
}

self.addEventListener('push', (event) => {
  let message;
  try {
    const { data, ...shown } = event.data.json();
    // Through the notification service, everything but the words comes in `data`.
    message = { ...data, ...shown };
  } catch {
    return;
  }
  const { notificationId, token, title, body, url, tag } = message;
  const buttons = buttonsOf(message.actions);
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        tag,
        lang: 'es',
        icon: '/notifications/icon.png',
        // The small mark of the status bar of a phone, white on nothing.
        badge: '/notifications/badge.png',
        actions: buttons.map((button, at) => ({ action: String(at), title: button.title })),
        data: { url, actions: buttons.map((button) => button.url) },
      }),
      acknowledge(notificationId, token),
    ]),
  );
});

/** Only ever a page of this web. */
function addressOf(url) {
  const target = new URL(url || '/', self.location.origin);
  return target.origin === self.location.origin ? target.href : `${self.location.origin}/`;
}

async function show(address) {
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (open) {
    // A window this worker does not control cannot be moved.
    const moved = await open.navigate(address).catch(() => null);
    if (moved) return moved.focus();
  }
  return self.clients.openWindow(address);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url, actions } = event.notification.data ?? {};
  // `action` is empty for a tap anywhere but on a button.
  const pressed = event.action ? actions?.[Number(event.action)] : undefined;
  event.waitUntil(show(addressOf(pressed ?? url)));
});
