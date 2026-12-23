// The web renders some pages on its server and calls this API from there, maybe
// through the same proxy as everybody else: it says who it is calling for.
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { clientAddress, relayedByWebServer, siteSubject } from './origin.js';

const KEY = 'k'.repeat(32);

/** What the API believes about a request, after the check of the web server. */
function received(headers: Record<string, string>, configured: boolean = true) {
  const request = {
    headers: { 'x-forwarded-for': '198.51.100.20', ...headers },
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as Request;
  const next = vi.fn();
  relayedByWebServer(configured ? KEY : undefined)(request, {} as never, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

const reader = { 'x-web-server-key': KEY, 'x-web-client-address': '203.0.113.9' };

describe('a call of the web server', () => {
  it('should count against the reader it names', () => {
    expect(clientAddress(received(reader), 1)).toBe('203.0.113.9');
  });

  it('should count a reader with IPv6 by their network and site', () => {
    const request = received({ ...reader, 'x-web-client-address': '2001:db8:1:2::3' });

    expect(clientAddress(request, 1)).toBe('2001:db8:1:2');
    expect(siteSubject(request, 1)).toBe('site:2001:db8:1');
  });

  it.each([
    ['without the key', { 'x-web-client-address': '203.0.113.9' }],
    ['with another key', { ...reader, 'x-web-server-key': 'x'.repeat(32) }],
    ['naming no address', { ...reader, 'x-web-client-address': 'everybody' }],
  ])('should be taken as it arrives %s', (_case, headers) => {
    expect(clientAddress(received(headers), 1)).toBe('198.51.100.20');
  });

  it('should name nobody when no key is configured', () => {
    expect(clientAddress(received(reader, false), 1)).toBe('198.51.100.20');
  });
});
