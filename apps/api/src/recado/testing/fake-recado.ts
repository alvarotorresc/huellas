// A stand-in for the notification service on this machine: it keeps what it is asked
// for, answers a repeated key as the real one does, and can be told to be down.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RecadoClient } from 'recado-client';
import type { Device, NotificationInput, NotificationStatus } from 'recado-client';

export async function fakeRecado() {
  const notifications: NotificationInput[] = [];
  const devices = new Map<string, Device[]>();
  const forgotten: string[] = [];
  const state = { down: false };
  /** What became of every notification, when it is asked. */
  const service: { status: NotificationStatus } = { status: 'sent' };

  const answer = (method: string, path: string, key: string, body: unknown): [number, object?] => {
    if (state.down) return [503];
    if (path === '/v1/notifications') {
      const asked = { idempotencyKey: key, ...(body as object) } as NotificationInput;
      const before = notifications.find((each) => each.idempotencyKey === key);
      if (before) {
        return JSON.stringify(before) === JSON.stringify(asked)
          ? [200, { id: key, status: 'pending' }]
          : [409, { error: { code: 'idempotency_conflict' } }];
      }
      notifications.push(asked);
      const reachable = asked.email ?? (devices.get(asked.userRef!) ?? []).length > 0;
      return [202, { id: key, status: reachable ? 'pending' : 'skipped' }];
    }
    if (method === 'GET') return [200, { status: service.status }];
    const [, userRef = '', rest] = /^\/v1\/users\/([^/]+)(\/devices)?$/.exec(path) ?? [];
    if (method === 'PUT' && rest) devices.set(userRef, (body as { devices: Device[] }).devices);
    if (method === 'DELETE') forgotten.push(userRef);
    return [204];
  };

  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString();
      const key = String(request.headers['idempotency-key'] ?? '');
      const [status, body] = answer(
        request.method!,
        request.url!,
        key,
        text ? (JSON.parse(text) as unknown) : undefined,
      );
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(body && JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    client: new RecadoClient({ url: `http://127.0.0.1:${port}`, apiKey: 'key' }),
    notifications,
    devices,
    forgotten,
    state,
    set status(status: NotificationStatus) {
      service.status = status;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
export type FakeRecado = Awaited<ReturnType<typeof fakeRecado>>;
