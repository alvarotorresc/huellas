import { Global, Module } from '@nestjs/common';

// Global: whoever needs ContactCrypto injects the port without importing this module.
@Global()
@Module({})
export class CryptoModule {}
