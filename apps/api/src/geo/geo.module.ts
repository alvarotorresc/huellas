import { Global, Module } from '@nestjs/common';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import { PostgisGeoQueries } from './postgis-geo-queries.js';

// Global: whoever needs GeoQueries injects the port without importing this module.
@Global()
@Module({
  providers: [{ provide: GEO_QUERIES, useClass: PostgisGeoQueries }],
  exports: [GEO_QUERIES],
})
export class GeoModule {}
