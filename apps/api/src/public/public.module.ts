import { Module } from '@nestjs/common';
import { z } from 'zod';
import { ExploreService } from './explore.service.js';
import { CARTOCIUDAD_URL, CartoCiudadGeocoder, GEOCODER } from './geocoder.js';
import { GeocodingController } from './geocoding.controller.js';
import { PhoneService } from './phone.service.js';
import { PublicPagesService } from './public-pages.service.js';
import { PublicController } from './public.controller.js';

// An empty variable is an unset one.
const geocoderUrl = z.preprocess(
  (value) => value || undefined,
  z.url({ protocol: /^https?$/ }).default(CARTOCIUDAD_URL),
);

@Module({
  controllers: [PublicController, GeocodingController],
  providers: [
    ExploreService,
    PhoneService,
    PublicPagesService,
    {
      provide: GEOCODER,
      useFactory: () => new CartoCiudadGeocoder(geocoderUrl.parse(process.env.GEOCODING_URL)),
    },
  ],
})
export class PublicModule {}
