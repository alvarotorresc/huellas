import { complaintSchema } from '@huellas/shared';
import type { ComplaintInput } from '@huellas/shared';
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { NoStore } from '../common/no-store.js';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort } from '../common/ports/session.port.js';
import { ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { ComplaintIntakeService } from './intake.service.js';

@Controller('v1/complaints')
@NoStore()
export class ComplaintsController {
  constructor(
    private readonly intake: ComplaintIntakeService,
    @Inject(SESSION_PORT) private readonly sessions: SessionPort,
  ) {}

  /** The answer is always the same: whoever reports hears nothing more. */
  @Post()
  @HttpCode(202)
  async file(
    @Req() request: Request,
    @Body(new ZodPipe(complaintSchema)) input: ComplaintInput,
  ): Promise<object> {
    const session = await this.sessions.authenticate(request);
    await this.intake.file({
      userId: session?.userId ?? null,
      request,
      idempotencyKey: idempotencyKey(request),
      input,
    });
    return {};
  }
}
