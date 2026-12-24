import { Module } from '@nestjs/common';
import { z } from 'zod';
import { ExploreService } from './explore.service.js';
import { CARTOCIUDAD_URL, CartoCiudadGeocoder, GEOCODER } from './geocoder.js';
import { GeocodingController } from './geocoding.controller.js';
import { LIMITS } from '../rate-limit/index.js';
import { PHONE_DAILY_REQUESTS, PhoneService } from './phone.service.js';
import { PublicPagesService } from './public-pages.service.js';
import { PublicController } from './public.controller.js';

// An empty variable is an unset one.
const geocoderUrl = z.preprocess(
  (value) => value || undefined,
  z.url({ protocol: /^https?$/ }).default(CARTOCIUDAD_URL),
);

const phoneDailyRequests = z.preprocess(
  (value) => value || undefined,
  z.coerce.number().int().positive().default(LIMITS.phonesEveryone.limit),
);

@Module({
  controllers: [PublicController, GeocodingController],
  // Publishing a loss asks which town it happened in.
  exports: [GEOCODER],
  providers: [
    ExploreService,
    PhoneService,
    PublicPagesService,
    {
      provide: PHONE_DAILY_REQUESTS,
      useFactory: () => phoneDailyRequests.parse(process.env.PHONE_DAILY_REQUESTS),
    },
    {
      provide: GEOCODER,
      useFactory: () => new CartoCiudadGeocoder(geocoderUrl.parse(process.env.GEOCODING_URL)),
    },
  ],
})
export class PublicModule {}
