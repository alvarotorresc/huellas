// What a page may load and whom it may talk to. It is the net under the rest: with
// it, a script slipped into a page cannot be fetched from elsewhere nor send what
// it reads anywhere else.

/** Where the map and the letters on it come from. */
const MAP_ORIGIN = 'https://tiles.openfreemap.org';

interface Options {
  /** The development server compiles in the browser and reloads over a socket. */
  development?: boolean;
  /** A `<meta>` element cannot say who may frame the page. */
  meta?: boolean;
}

export function contentSecurityPolicy(apiUrl: string, options: Options = {}): string {
  const { development = false, meta = false } = options;
  const api = new URL(apiUrl).origin;
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next writes its own scripts into the page, which have no address to allow.
    'script-src': ["'self'", "'unsafe-inline'", ...(development ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', api],
    // What the page holds in memory can be read back: none of it leaves the device.
    'connect-src': ["'self'", api, MAP_ORIGIN, 'data:', 'blob:', ...(development ? ['ws:'] : [])],
    // The map draws in a worker it builds itself.
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    ...(!meta && { 'frame-ancestors': ["'none'"] }),
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}
