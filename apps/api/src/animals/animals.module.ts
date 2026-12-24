import { randomBytes } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { SHORT_CODE_PORT } from '../common/ports/short-code.port.js';
import { AnimalPhotosService } from './animal-photos.service.js';
import { AnimalRecords } from './animal-records.js';
import { AnimalsErasureStep } from './animals-erasure.step.js';
import { AnimalsController } from './animals.controller.js';
import { AnimalsService } from './animals.service.js';
import { OwnedAnimals } from './owned-animals.js';
import { ShortCodes } from './short-codes.js';

// Global: whoever needs AnimalPort and ShortCodePort injects the port without importing this module.
@Global()
@Module({
  controllers: [AnimalsController],
  providers: [
    { provide: SHORT_CODE_PORT, useFactory: () => new ShortCodes(randomBytes) },
    { provide: ANIMAL_PORT, useClass: AnimalRecords },
    OwnedAnimals,
    AnimalsService,
    StorageAllowance,
    PhotoAlbum,
    AnimalPhotosService,
    AnimalsErasureStep,
  ],
  exports: [ANIMAL_PORT, SHORT_CODE_PORT],
})
export class AnimalsModule {}
