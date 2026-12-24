import { Module } from '@nestjs/common';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { parseWebUrl } from '../notifications/notifications.config.js';
import { AdoptionErasureStep } from './adoption-erasure.step.js';
import { AdoptionListService } from './adoption-list.service.js';
import {
  AdoptionListController,
  AnimalTransfersController,
  InterestsController,
} from './adoption.controller.js';
import { HandoverService, WEB_ORIGIN } from './handover.service.js';
import { InterestsService } from './interests.service.js';
import { ShelterAnimalsController } from './shelter-animals.controller.js';
import { ShelterAnimalsService } from './shelter-animals.service.js';

@Module({
  controllers: [
    ShelterAnimalsController,
    AnimalTransfersController,
    AdoptionListController,
    InterestsController,
  ],
  providers: [
    {
      provide: WEB_ORIGIN,
      inject: [ENV],
      useFactory: (env: Env) => parseWebUrl(process.env, env.NODE_ENV),
    },
    StorageAllowance,
    PhotoAlbum,
    ShelterAnimalsService,
    AdoptionListService,
    HandoverService,
    InterestsService,
    AdoptionErasureStep,
  ],
})
export class AdoptionModule {}
