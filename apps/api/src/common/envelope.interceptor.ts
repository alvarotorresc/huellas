import type { ApiSuccess } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { Page } from './page.js';

const envelope = (data: unknown): ApiSuccess<unknown> => {
  if (!(data instanceof Page)) return { data: data ?? null };
  const { items, nextCursor } = data as Page<unknown>;
  return { data: items, meta: { nextCursor, hasMore: nextCursor !== null } };
};

/** Wraps every successful response in `{ data }`, with `meta` for a page. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<ApiSuccess<unknown>> {
    return next.handle().pipe(map(envelope));
  }
}
