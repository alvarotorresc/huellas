// The one door to the API: checks every answer against the shared schemas, turns
// every failure into a code with a text, and repeats only what is safe to repeat.
import { SIGHTING_TOKEN_HEADER } from '@huellas/shared';
import type { CursorMeta, ErrorCode, FieldError } from '@huellas/shared';
import { z } from 'zod';
import { apiCallUrl } from './config';
import { credentialHeaders, credentialsReady, sessionEnded, sessionUnread } from './credentials';
import { deviceId } from './device';
import { parseTolerant } from './tolerant';

/** Failures that the API cannot report because the answer never arrived. */
export type ClientErrorCode = 'OFFLINE' | 'TIMEOUT' | 'UNREACHABLE' | 'BAD_RESPONSE';
export type AnyErrorCode = ErrorCode | ClientErrorCode;

/** The request may have reached the server: only the very same one can be sent again. */
const UNCERTAIN: readonly AnyErrorCode[] = [
  'TIMEOUT',
  'UNREACHABLE',
  'BAD_RESPONSE',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
  'REQUEST_IN_PROGRESS',
];

export class ApiError extends Error {
  constructor(
    readonly code: AnyErrorCode,
    readonly status = 0,
    readonly details: FieldError[] = [],
  ) {
    super(code);
    this.name = 'ApiError';
  }

  get uncertain(): boolean {
    return UNCERTAIN.includes(this.code);
  }

  /** Worth trying again as soon as there is a connection. */
  get offline(): boolean {
    return this.code === 'OFFLINE' || this.code === 'UNREACHABLE' || this.code === 'TIMEOUT';
  }
}

/** A decision was refused because what it was taken on has been rewritten since. */
export const isContentChanged = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'CONTENT_CHANGED';

export interface RequestOptions<Schema extends z.ZodType> {
  /** Shape of `data`. */
  schema: Schema;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** `FormData` goes as it is, anything else as JSON. */
  body?: unknown;
  /** Makes a `POST` safe to repeat: the API creates the thing once. */
  idempotencyKey?: string;
  sightingToken?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  cache?: RequestCache;
}

export interface Answer<Data> {
  data: Data;
  meta?: CursorMeta;
}

export const RETRY_DELAYS_MS = [600, 1800];
const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 30_000;

const envelope = z.object({
  data: z.unknown(),
  meta: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }).optional(),
});

const failure = z.object({
  error: z.object({
    code: z.string(),
    details: z
      .array(z.object({ field: z.string(), code: z.string() }))
      .optional()
      .catch(undefined),
  }),
});

function headersOf(options: RequestOptions<z.ZodType>): Headers {
  const headers = new Headers(options.headers);
  for (const [name, value] of credentialHeaders()) headers.set(name, value);
  const device = deviceId();
  if (device) headers.set('x-device-id', device);
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  if (options.sightingToken) headers.set(SIGHTING_TOKEN_HEADER, options.sightingToken);
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  return headers;
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function attempt<Schema extends z.ZodType>(
  path: string,
  options: RequestOptions<Schema>,
): Promise<Answer<z.output<Schema>>> {
  const { method = 'GET', body, schema, signal, cache } = options;
  await credentialsReady();
  // Asked now: a session read while the request travels was not shown by it.
  const unshown = sessionUnread();
  const timeout = AbortSignal.timeout(
    options.timeoutMs ?? (method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
  );

  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(new URL(path, apiCallUrl()), {
      method,
      headers: headersOf(options),
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      // A signed-in browser publishes under its account.
      credentials: 'include',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache,
    });
    const text = await response.text();
    payload = text ? (JSON.parse(text) as unknown) : {};
  } catch (error) {
    if (signal?.aborted) throw error;
    if (isOffline()) throw new ApiError('OFFLINE');
    if (timeout.aborted) throw new ApiError('TIMEOUT');
    if (error instanceof SyntaxError) throw new ApiError('BAD_RESPONSE');
    throw new ApiError('UNREACHABLE');
  }

  if (!response.ok) {
    const parsed = failure.safeParse(payload);
    if (!parsed.success) {
      throw new ApiError(
        response.status >= 500 ? 'SERVICE_UNAVAILABLE' : 'BAD_RESPONSE',
        response.status,
      );
    }
    const { code, details } = parsed.data.error;
    // A session that was not shown has not ended: ending it would erase it.
    if (code === 'UNAUTHORIZED' && !unshown) sessionEnded();
    throw new ApiError(code as ErrorCode, response.status, details);
  }

  const wrapped = envelope.safeParse(response.status === 204 ? { data: undefined } : payload);
  const data = wrapped.success ? parseTolerant(schema, wrapped.data.data) : wrapped;
  if (!wrapped.success || !data.success) throw new ApiError('BAD_RESPONSE', response.status);
  return { data: data.data, meta: wrapped.data.meta };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads, and writes that carry an idempotency key, are tried again on a bad
 * connection. Anything else is sent once, and a refusal is never repeated.
 */
export async function request<Schema extends z.ZodType>(
  path: string,
  options: RequestOptions<Schema>,
): Promise<Answer<z.output<Schema>>> {
  const repeatable = (options.method ?? 'GET') === 'GET' || options.idempotencyKey !== undefined;

  for (let tries = 0; ; tries += 1) {
    try {
      return await attempt(path, options);
    } catch (error) {
      const delay = RETRY_DELAYS_MS[tries];
      if (!repeatable || delay === undefined || !(error instanceof ApiError) || !error.uncertain) {
        throw error;
      }
      await wait(delay);
      if (options.signal?.aborted) throw error;
    }
  }
}
