import {
  acceptAnimalTransferSchema,
  adoptionCardSchema,
  adoptionInterestSchema,
  adoptionListQuerySchema,
  animalSchema,
} from '@huellas/shared';
import type {
  AcceptAnimalTransfer,
  AdoptionCard,
  AdoptionInterestInput,
  AdoptionListQuery,
  AnimalDto,
} from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { Page } from '../common/page.js';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort, SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, RespondPage, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { AdoptionListService } from './adoption-list.service.js';
import { HandoverService } from './handover.service.js';
import { InterestsService } from './interests.service.js';

/** The adopter's side of the handover. */
@Controller('v1/animal-transfers')
@SignedIn()
@NoStore()
export class AnimalTransfersController {
  constructor(private readonly handover: HandoverService) {}

  @Post('accept')
  @HttpCode(200)
  @Respond(animalSchema)
  accept(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body(new ZodPipe(acceptAnimalTransferSchema)) body: AcceptAnimalTransfer,
  ): Promise<AnimalDto> {
    return this.handover.accept(request, user.userId, body);
  }
}

@Controller('v1/public/animals')
export class AdoptionListController {
  constructor(
    private readonly listed: AdoptionListService,
    private readonly limits: RateLimitService,
  ) {}

  @Get()
  @RespondPage(adoptionCardSchema)
  async list(
    @Req() request: Request,
    @Query(new ZodPipe(adoptionListQuerySchema)) query: AdoptionListQuery,
  ): Promise<Page<AdoptionCard>> {
    await this.limits.enforce(request, this.limits.forOrigin(request, LIMITS.explore));
    return this.listed.list(query);
  }
}

/** Open to anybody. It answers the same whatever the shelter does with it. */
@Controller('v1/public/animals')
export class InterestsController {
  constructor(
    private readonly interests: InterestsService,
    @Inject(SESSION_PORT) private readonly sessions: SessionPort,
  ) {}

  @Post(':code/interests')
  @HttpCode(202)
  async send(
    @Req() request: Request,
    @Param('code', new ZodPipe(z.string().max(40))) code: string,
    @Body(new ZodPipe(adoptionInterestSchema)) data: AdoptionInterestInput,
  ): Promise<object> {
    const session = await this.sessions.authenticate(request);
    return this.interests.send({
      request,
      userId: session?.userId ?? null,
      code,
      idempotencyKey: idempotencyKey(request),
      data,
    });
  }
}
