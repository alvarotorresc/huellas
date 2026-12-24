// The API as the screens see it: routes answering over a stubbed `fetch`.
import { vi } from 'vitest';

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  /** Parsed JSON, or the `FormData` as sent. */
  body: unknown;
}

export interface Reply {
  status?: number;
  data?: unknown;
  meta?: unknown;
  error?: string;
}

/** `'network'` makes the request fail as a lost connection does. */
type Route = Reply | 'network' | ((call: Call) => Reply | 'network' | Promise<Reply | 'network'>);

const respond = ({ status, data, meta, error }: Reply): Response => {
  const code = status ?? (error ? 400 : 200);
  const body = error ? { error: { code: error, message: error } } : { data: data ?? null, meta };
  return new Response(code === 204 ? null : JSON.stringify(body), { status: code });
};

/** Routes are named `GET /api/v1/...`. A list answers one call each, then repeats its last. */
export function fakeApi(routes: Record<string, Route | Route[]>) {
  const calls: Call[] = [];
  const served: Record<string, number> = {};

  const fetch = vi.fn(async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const name = `${method} ${url.pathname}`;
    const call: Call = {
      method,
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body,
    };
    calls.push(call);

    const route = routes[name];
    if (!route) throw new Error(`No fake route for ${name}`);
    const index = served[name] ?? 0;
    served[name] = index + 1;
    const step = Array.isArray(route) ? route[Math.min(index, route.length - 1)]! : route;
    const reply = typeof step === 'function' ? await step(call) : step;
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return respond(reply);
  });
  vi.stubGlobal('fetch', fetch);

  return {
    calls,
    /** The calls to one route, in order. */
    of: (name: string) => calls.filter((call) => `${call.method} ${call.path}` === name),
    routes,
  };
}

/** The JSON that travels in the `data` field of a publication. */
export const dataOf = (call: Call): Record<string, unknown> =>
  JSON.parse((call.body as FormData).get('data') as string) as Record<string, unknown>;
