import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { Env } from '../config/env.js';
import { scrub } from './scrub.js';

const PERSONAL_KEYS = [
  'email',
  'phone',
  'password',
  'token',
  'accessCode',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'address',
];

interface LoggedError {
  type?: string;
  code?: string;
  message?: string;
  stack?: string;
}

/**
 * Structured logs that never carry personal data: no headers, bodies, query
 * strings or client addresses, and free text is scrubbed.
 */
export function loggerParams(env: Env, destination?: DestinationStream): Params {
  const options = {
    level: env.LOG_LEVEL,
    redact: {
      paths: PERSONAL_KEYS.flatMap((key) => [key, `*.${key}`]),
      censor: '[redacted]',
    },
    genReqId: () => randomUUID(),
    serializers: {
      req: ({ id, method, url }: { id: string; method: string; url: string }) => ({
        id,
        method,
        path: url.split('?')[0],
      }),
      res: ({ statusCode }: { statusCode: number }) => ({ statusCode }),
      // An allow list: database errors carry the offending values in other fields.
      err: ({ type, code, message, stack }: LoggedError) => ({
        type,
        code,
        message: message && scrub(message),
        stack: stack && scrub(stack),
      }),
    },
    hooks: {
      logMethod(
        this: unknown,
        args: unknown[],
        method: (this: unknown, ...values: unknown[]) => void,
      ) {
        method.apply(
          this,
          args.map((arg) => (typeof arg === 'string' ? scrub(arg) : arg)),
        );
      },
    },
  };

  return { pinoHttp: destination ? [options, destination] : options };
}
