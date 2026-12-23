import { pushAckSchema, pushSubscriptionSchema } from '@huellas/shared';
import type { PushAck, PushSubscriptionInput } from '@huellas/shared';
import { Body, Controller, Delete, HttpCode, Post, Put } from '@nestjs/common';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { ZodPipe } from '../common/validation.js';
import { Acknowledgements } from './acknowledgements.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Controller('v1')
export class PushController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly acknowledgements: Acknowledgements,
  ) {}

  @Put('me/push-subscription')
  @HttpCode(204)
  @SignedIn()
  async subscribe(
    @CurrentUser() session: SessionUser,
    @Body(new ZodPipe(pushSubscriptionSchema)) body: PushSubscriptionInput,
  ): Promise<void> {
    await this.subscriptions.save(session, body);
  }

  @Delete('me/push-subscription')
  @HttpCode(204)
  @SignedIn()
  async unsubscribe(@CurrentUser() session: SessionUser): Promise<void> {
    await this.subscriptions.remove(session);
  }

  /** Open to anybody: the proof travels in the message itself. */
  @Post('push-acks')
  @HttpCode(204)
  async acknowledge(@Body(new ZodPipe(pushAckSchema)) body: PushAck): Promise<void> {
    await this.acknowledgements.receive(body);
  }
}
