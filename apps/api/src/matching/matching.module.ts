import { Global, Module } from '@nestjs/common';

// Global: whoever needs MatchingPort injects the port without importing this module.
@Global()
@Module({})
export class MatchingModule {}
