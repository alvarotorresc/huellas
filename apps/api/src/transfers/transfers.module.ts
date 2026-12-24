import { Module } from '@nestjs/common';
import { SightingAccess } from '../sightings/sighting-access.js';
import { SightingTokens } from '../sightings/sighting-tokens.js';
import { SightingTransfersService } from './sighting-transfers.service.js';
import { TakeIn } from './take-in.js';
import { TransferExpiryClock } from './transfer-expiry.clock.js';
import { TransfersErasureStep } from './transfers-erasure.step.js';
import { ShelterTransfersController, TransferRequestsController } from './transfers.controller.js';

@Module({
  controllers: [TransferRequestsController, ShelterTransfersController],
  providers: [
    // Who may act on a sighting is decided the same way as when editing it.
    SightingAccess,
    SightingTokens,
    SightingTransfersService,
    TakeIn,
    TransferExpiryClock,
    TransfersErasureStep,
  ],
})
export class TransfersModule {}
