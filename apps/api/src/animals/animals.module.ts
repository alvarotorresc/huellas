import { Global, Module } from '@nestjs/common';

// Global: whoever needs AnimalPort and ShortCodePort injects the port without importing this module.
@Global()
@Module({})
export class AnimalsModule {}
