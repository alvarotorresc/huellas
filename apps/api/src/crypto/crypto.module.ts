import { Global, Logger, Module } from '@nestjs/common';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { AesContactCrypto } from './aes-contact-crypto.js';
import { loadContactKeys } from './contact-keys.js';

// Global: whoever needs ContactCrypto injects the port without importing this module.
@Global()
@Module({
  providers: [
    {
      provide: CONTACT_CRYPTO,
      inject: [ENV],
      useFactory: (env: Env) =>
        new AesContactCrypto(
          loadContactKeys({
            nodeEnv: env.NODE_ENV,
            path: process.env.CONTACT_KEYS_FILE,
            onGenerate: (path) =>
              new Logger('CryptoModule').warn(`Created development contact keys at ${path}`),
          }),
        ),
    },
  ],
  exports: [CONTACT_CRYPTO],
})
export class CryptoModule {}
