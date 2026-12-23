import { Global, Module } from '@nestjs/common';

// Global: whoever needs GeoQueries injects the port without importing this module.
@Global()
@Module({})
export class GeoModule {}
