import { geocodingQuerySchema, geocodingSuggestionSchema } from '@huellas/shared';
import type { GeocodingSuggestion } from '@huellas/shared';
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Respond, ZodPipe } from '../common/validation.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { GEOCODER } from './geocoder.js';
import type { Geocoder } from './geocoder.js';

@Controller('v1/geocoding')
export class GeocodingController {
  constructor(
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
    private readonly rates: RateLimitService,
  ) {}

  @Get('suggestions')
  @Respond(z.array(geocodingSuggestionSchema))
  async suggest(
    @Req() request: Request,
    @Query(new ZodPipe(geocodingQuerySchema)) { q }: z.output<typeof geocodingQuerySchema>,
  ): Promise<GeocodingSuggestion[]> {
    await this.rates.enforce(request, this.rates.forOrigin(request, LIMITS.geocoding));
    return this.geocoder.suggest(q);
  }
}
