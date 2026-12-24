import { Global, Module } from '@nestjs/common';
import { SHELTER_CUSTODY } from '../common/ports/shelter-custody.port.js';
import { SightingPhotos } from '../sightings/sighting-photos.js';
import { ShelterClaimAnswers } from './claims.service.js';
import { ShelterCustodyService } from './custody.js';
import { ShelterPanelService } from './panel.service.js';
import { PublishShelterSightingService } from './publish.service.js';
import { ShelterSightingsController } from './shelter-sightings.controller.js';

// Global: whoever needs ShelterCustody injects the port without importing this module.
@Global()
@Module({
  controllers: [ShelterSightingsController],
  providers: [
    { provide: SHELTER_CUSTODY, useClass: ShelterCustodyService },
    SightingPhotos,
    ShelterPanelService,
    ShelterClaimAnswers,
    PublishShelterSightingService,
  ],
  exports: [SHELTER_CUSTODY],
})
export class ShelterSightingsModule {}
