import { Global, Module } from '@nestjs/common';
import { PHOTO_PROCESSOR } from '../common/ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { DiskPhotoStorage } from './disk-photo-storage.js';
import { MEDIA_URL_SECRET, MediaController } from './media.controller.js';
import { OrphanPhotosClock } from './orphan-photos.clock.js';
import { PHOTO_LIMITS, SandboxedPhotoProcessor } from './photo-processor.js';
import { parsePhotosConfig } from './photos.config.js';
import type { PhotosConfig } from './photos.config.js';

const CONFIG = Symbol('PhotosConfig');

// Global: whoever needs PhotoStorage injects the port without importing this module.
@Global()
@Module({
  controllers: [MediaController],
  providers: [
    {
      provide: CONFIG,
      inject: [ENV],
      useFactory: (env: Env) => parsePhotosConfig(process.env, env.NODE_ENV),
    },
    {
      provide: PHOTO_STORAGE,
      inject: [CONFIG],
      useFactory: ({ directory, urlSecret }: PhotosConfig) =>
        new DiskPhotoStorage(directory, urlSecret),
    },
    {
      provide: MEDIA_URL_SECRET,
      inject: [CONFIG],
      useFactory: ({ urlSecret }: PhotosConfig) => urlSecret,
    },
    {
      provide: PHOTO_PROCESSOR,
      inject: [{ token: SPEND, optional: true }],
      useFactory: (spend?: Spend) =>
        new SandboxedPhotoProcessor(
          PHOTO_LIMITS,
          async () => ((await spend?.diskLevel()) ?? 0) >= 1,
        ),
    },
    OrphanPhotosClock,
  ],
  exports: [PHOTO_STORAGE, PHOTO_PROCESSOR],
})
export class PhotosModule {}
