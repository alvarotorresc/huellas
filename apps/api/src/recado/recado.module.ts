import { Global, Module } from '@nestjs/common';
import { parseRecado, RECADO } from './recado.config.js';
import { PeopleSync } from './people-sync.js';

// Global: mail and push both send through it when it is there.
@Global()
@Module({
  providers: [{ provide: RECADO, useFactory: () => parseRecado(process.env) }, PeopleSync],
  exports: [RECADO, PeopleSync],
})
export class RecadoModule {}
