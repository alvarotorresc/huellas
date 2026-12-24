// Routes that need no account.
import {
  publicShelterPageSchema,
  shelterCardSchema,
  shelterDirectoryQuerySchema,
  shelterPinQuerySchema,
  shelterPinSchema,
} from '@huellas/shared';
import type {
  PublicShelterPage,
  ShelterCard,
  ShelterDirectoryQuery,
  ShelterPin,
  ShelterPinQuery,
} from '@huellas/shared';
import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import type { Page } from '../common/page.js';
import { Respond, RespondPage, ZodPipe } from '../common/validation.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { DirectoryService } from './directory.service.js';

@Controller('v1/public/shelters')
export class DirectoryController {
  constructor(
    private readonly directory: DirectoryService,
    private readonly limits: RateLimitService,
  ) {}

  @Get()
  @RespondPage(shelterCardSchema)
  async list(
    @Req() request: Request,
    @Query(new ZodPipe(shelterDirectoryQuerySchema)) query: ShelterDirectoryQuery,
  ): Promise<Page<ShelterCard>> {
    await this.limits.enforce(request, this.limits.forOrigin(request, LIMITS.explore));
    return this.directory.list(query);
  }

  /** Declared before `:id`, which would take it for the name of a shelter. */
  @Get('pins')
  @Respond(z.array(shelterPinSchema))
  async pins(
    @Req() request: Request,
    @Query(new ZodPipe(shelterPinQuerySchema)) { q }: ShelterPinQuery,
  ): Promise<ShelterPin[]> {
    await this.limits.enforce(request, this.limits.forOrigin(request, LIMITS.explore));
    return this.directory.pins(q);
  }

  @Get(':id')
  @Respond(publicShelterPageSchema)
  page(@Param('id') id: string): Promise<PublicShelterPage> {
    const parsed = z.uuid().safeParse(id);
    if (!parsed.success) throw new AppError('NOT_AVAILABLE', 404);
    return this.directory.page(parsed.data);
  }
}
