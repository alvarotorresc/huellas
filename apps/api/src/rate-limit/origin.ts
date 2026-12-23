import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP, isIPv6 } from 'node:net';
import type { NextFunction, Request, Response } from 'express';

/** Header with the identifier a client generates for its own installation. */
export const DEVICE_HEADER = 'x-device-id';

const DEVICE_ID = /^[\w-]{8,64}$/;

/** An IPv6 client owns a whole /64, so limits apply to the network. */
function network(address: string): string {
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(plain)) return plain;

  const [head = '', tail] = plain.split('%')[0]!.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':');
}

/** The reader a call of the web server is for, once its key was checked. */
const relayed = new WeakMap<Request, string>();

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Pages rendered by the web call from its server, maybe through the same proxies as
 * everybody, which leaves only the address of that server. With the key both share,
 * it names its reader instead. Without a key configured, nobody can.
 */
export function relayedByWebServer(key: string | undefined) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const given = request.headers['x-web-server-key'];
    const address = request.headers['x-web-client-address'];
    if (
      key &&
      typeof given === 'string' &&
      typeof address === 'string' &&
      isIP(address) &&
      timingSafeEqual(digest(given), digest(key))
    ) {
      relayed.set(request, address);
    }
    next();
  };
}

/** `trustedHops` is the number of proxies in front that append to `X-Forwarded-For`. */
export function clientAddress(request: Request, trustedHops: number): string {
  const reader = relayed.get(request);
  if (reader) return network(reader);
  const forwarded = request.headers['x-forwarded-for'];
  if (trustedHops > 0 && typeof forwarded === 'string') {
    // Only the entries our own proxies wrote are believed: the last ones. With fewer
    // entries than proxies the client wrote them, so none is.
    const addresses = forwarded.split(',').map((item) => item.trim());
    const address = addresses[addresses.length - trustedHops];
    if (address) return network(address);
  }
  return network(request.socket.remoteAddress ?? 'unknown');
}

/**
 * The /48 an IPv6 address belongs to, `null` for IPv4. Whoever is given one holds
 * thousands of /64 networks, so what matters is counted for the whole of it too.
 */
export function siteSubject(request: Request, trustedHops: number): string | null {
  const address = clientAddress(request, trustedHops);
  return address.includes(':') ? `site:${address.split(':').slice(0, 3).join(':')}` : null;
}

/**
 * Who a request comes from. The address and the device are limited separately:
 * a new device identifier must not give a new allowance.
 */
export function originSubjects(request: Request, trustedHops: number): string[] {
  const subjects = [`ip:${clientAddress(request, trustedHops)}`];
  const device = request.headers[DEVICE_HEADER];
  if (typeof device === 'string' && DEVICE_ID.test(device)) {
    subjects.push(`device:${device}`);
  }
  return subjects;
}
