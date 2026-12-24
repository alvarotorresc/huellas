// What the pages rendered on the server send along with their calls to the API, so
// that it limits the reader and not this server.
import { headers } from 'next/headers';

/**
 * With the key the API also has, the address of the reader is named outright, which
 * holds however many proxies stand between the two. The last address of the list is
 * the one that the proxy of this server wrote.
 */
export async function readerHeaders(): Promise<Record<string, string> | undefined> {
  const forwarded = (await headers()).get('x-forwarded-for');
  if (!forwarded) return undefined;

  const key = process.env.WEB_SERVER_KEY;
  if (!key) return { 'x-forwarded-for': forwarded };
  return {
    'x-web-server-key': key,
    'x-web-client-address': forwarded.split(',').at(-1)!.trim(),
  };
}
