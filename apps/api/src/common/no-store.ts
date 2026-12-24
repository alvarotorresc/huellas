// For controllers whose answers hold a contact, an exact point or a credential:
//
//   @Controller('v1/sightings')
//   @NoStore()
import { Injectable, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import type { Observable } from 'rxjs';

@Injectable()
export class NoStoreInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Before the handler runs, so that a refusal carries it too.
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return next.handle();
  }
}

export function NoStore(): ClassDecorator {
  return UseInterceptors(NoStoreInterceptor);
}
