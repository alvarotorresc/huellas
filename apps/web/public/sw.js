/* global self */
// Shows what the API pushes, says that it arrived and opens the exact screen it
// is about. Its address carries the origin of the API, which a static file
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

self.addEventListener('push', (event) => {
  let message;
  try {
    message = event.data.json();
  } catch {
    return;
  }
  const { notificationId, token, title, body, url, tag } = message;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, { body, tag, data: { url }, lang: 'es' }),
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
  event.waitUntil(show(addressOf(event.notification.data?.url)));
});
