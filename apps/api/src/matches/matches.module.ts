import { Global, Module } from '@nestjs/common';

// Global: whoever needs MatchPort and RevealPort injects the port without importing this module.
@Global()
@Module({})
export class MatchesModule {}
