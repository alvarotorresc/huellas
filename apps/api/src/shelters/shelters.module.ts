import { Global, Module } from '@nestjs/common';
import { SHELTER_MODERATION } from '../common/ports/shelter-moderation.port.js';
import { DirectoryController } from './directory.controller.js';
import { DirectoryService } from './directory.service.js';
import { IdentityChanges } from './identity-changes.service.js';
import { MembersService } from './members.service.js';
import { ProfileService } from './profile.service.js';
import { ShelterAccess } from './shelter-access.js';
import {
  MembershipsErasureStep,
  VerificationRequestsErasureStep,
} from './shelters-erasure.steps.js';
import { SheltersController } from './shelters.controller.js';
import { AdminVerificationController, VerificationController } from './verification.controller.js';
import { VerificationService } from './verification.service.js';

// Global: shelter sightings, transfers and adoption ask who may act for a shelter,
// and the administration revokes one through its port.
@Global()
@Module({
  controllers: [
    DirectoryController,
    SheltersController,
    VerificationController,
    AdminVerificationController,
  ],
  providers: [
    ShelterAccess,
    DirectoryService,
    MembersService,
    ProfileService,
    IdentityChanges,
    VerificationService,
    { provide: SHELTER_MODERATION, useExisting: VerificationService },
    MembershipsErasureStep,
    VerificationRequestsErasureStep,
  ],
  exports: [ShelterAccess, SHELTER_MODERATION],
})
export class SheltersModule {}
