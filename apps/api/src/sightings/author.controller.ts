// The ways back to one's own sightings: the list of an account, and the magic link
// of whoever has none.
import {
  authorSightingSchema,
  magicLinkRequestSchema,
  sightingLinkExchangeSchema,
  sightingSessionSchema,
} from '@huellas/shared';
import type { AuthorSighting } from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { CaptchaService } from '../captcha/index.js';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { AuthorSightings } from './author-sightings.js';
import { MagicLinksService } from './magic-links.service.js';

@Controller('v1')
@NoStore()
export class AuthorController {
  constructor(
    private readonly authored: AuthorSightings,
    private readonly magicLinks: MagicLinksService,
    private readonly captcha: CaptchaService,
    private readonly limits: RateLimitService,
  ) {}

  @Get('me/sightings')
  @SignedIn()
  @Respond(z.array(authorSightingSchema))
  list(@CurrentUser() user: SessionUser): Promise<AuthorSighting[]> {
    return this.authored.list(user.userId);
  }

  @Post('auth/sighting-link/exchange')
  @HttpCode(200)
  @Respond(sightingSessionSchema)
  exchange(
    @Body(new ZodPipe(sightingLinkExchangeSchema))
    { token }: z.output<typeof sightingLinkExchangeSchema>,
  ) {
    return this.magicLinks.exchange(token);
  }

  /** Always the same answer: it does not say whether the address is known. */
  @Post('sightings/magic-link')
  @HttpCode(202)
  async resend(
    @Req() request: Request,
    @Body(new ZodPipe(magicLinkRequestSchema)) body: z.output<typeof magicLinkRequestSchema>,
  ): Promise<object> {
    await this.captcha.assert(body.captcha);
    await this.limits.enforce(request, this.limits.forOrigin(request, LIMITS.magicLinkPerOrigin));
    this.magicLinks.resend(body.email);
    return {};
  }
}
