// Routes that need no account.
import {
  codeLookupSchema,
  exploreCardSchema,
  exploreQuerySchema,
  lostReportPhoneRequestSchema,
  lostReportPhoneSchema,
  mapPointSchema,
  mapQuerySchema,
  publicLostReportSchema,
  publicSightingSchema,
} from '@huellas/shared';
import type {
  CodeLookup,
  ExploreCard,
  ExploreQuery,
  LostReportPhone,
  LostReportPhoneRequest,
  MapPoint,
  MapQuery,
  PublicLostReport,
  PublicSighting,
} from '@huellas/shared';
import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import type { Page } from '../common/page.js';
import { Respond, RespondPage, ZodPipe } from '../common/validation.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ExploreService } from './explore.service.js';
import { PhoneService } from './phone.service.js';
import { notAvailable, PublicPagesService } from './public-pages.service.js';

// Longer than any code or identifier that could be real.
const code = new ZodPipe(z.string().max(40));

@Controller('v1/public')
export class PublicController {
  constructor(
    private readonly pages: PublicPagesService,
    private readonly explore: ExploreService,
    private readonly phones: PhoneService,
    private readonly rates: RateLimitService,
  ) {}

  @Get('explore')
  @RespondPage(exploreCardSchema)
  async list(
    @Req() request: Request,
    @Query(new ZodPipe(exploreQuerySchema)) query: ExploreQuery,
  ): Promise<Page<ExploreCard>> {
    await this.rates.enforce(request, this.rates.forOrigin(request, LIMITS.explore));
    return this.explore.list(query);
  }

  @Get('map')
  @Respond(z.array(mapPointSchema))
  async map(
    @Req() request: Request,
    @Query(new ZodPipe(mapQuerySchema)) query: MapQuery,
  ): Promise<MapPoint[]> {
    await this.rates.enforce(request, this.rates.forOrigin(request, LIMITS.explore));
    return this.explore.map(query);
  }

  @Get('codes/:code')
  @Respond(codeLookupSchema)
  async byCode(@Req() request: Request, @Param('code', code) input: string): Promise<CodeLookup> {
    await this.rates.enforce(request, this.rates.forOrigin(request, LIMITS.codeSearch));
    return this.pages.byCode(input);
  }

  @Get('lost-reports/:code')
  @Respond(publicLostReportSchema)
  lostReport(@Param('code', code) input: string): Promise<PublicLostReport> {
    return this.pages.lostReport(input);
  }

  @Post('lost-reports/:code/phone')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Respond(lostReportPhoneSchema)
  phone(
    @Req() request: Request,
    @Param('code', code) input: string,
    @Body(new ZodPipe(lostReportPhoneRequestSchema)) { captcha }: LostReportPhoneRequest,
  ): Promise<LostReportPhone> {
    return this.phones.show(request, input, captcha);
  }

  @Get('sightings/:id')
  @Respond(publicSightingSchema)
  sighting(@Param('id') id: string): Promise<PublicSighting> {
    const parsed = z.uuid().safeParse(id);
    if (!parsed.success) throw notAvailable();
    return this.pages.sighting(parsed.data);
  }
}
