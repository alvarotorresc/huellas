import { Module } from '@nestjs/common';
import { StorageAllowance } from '../common/storage-allowance.js';
import { PublicModule } from '../public/public.module.js';
import { AuthorSightings } from './author-sightings.js';
import { AuthorController } from './author.controller.js';
import { CustodyQuestionClock } from './custody-question.clock.js';
import { CustodySilenceClock } from './custody-silence.clock.js';
import { MagicLinksService } from './magic-links.service.js';
import { OwnSightingsService } from './own-sightings.service.js';
import { PublishSightingService } from './publish-sighting.service.js';
import { SeenExpiryClock } from './seen-expiry.clock.js';
import { SightingAccess } from './sighting-access.js';
import { SightingPhotos } from './sighting-photos.js';
import { SightingTokens } from './sighting-tokens.js';
import { SightingsErasureStep } from './sightings-erasure.step.js';
import { SightingsController } from './sightings.controller.js';

@Module({
  // A place marked on the map comes without the name of its town.
  imports: [PublicModule],
  controllers: [SightingsController, AuthorController],
  providers: [
    AuthorSightings,
    MagicLinksService,
    OwnSightingsService,
    PublishSightingService,
    SightingAccess,
    SightingPhotos,
    SightingTokens,
    StorageAllowance,
    SightingsErasureStep,
    SeenExpiryClock,
    CustodyQuestionClock,
    CustodySilenceClock,
  ],
})
export class SightingsModule {}
