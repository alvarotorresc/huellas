import { Global, Module } from '@nestjs/common';

// Global: whoever needs PhotoStorage injects the port without importing this module.
@Global()
@Module({})
export class PhotosModule {}
