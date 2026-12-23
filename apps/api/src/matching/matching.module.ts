import { Global, Module } from '@nestjs/common';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import { PendingMatchingClock } from './pending-matching.clock.js';
import { SuggestionsService } from './suggestions.service.js';

// Global: whoever needs MatchingPort injects the port without importing this module.
@Global()
@Module({
  providers: [
    SuggestionsService,
    { provide: MATCHING_PORT, useExisting: SuggestionsService },
    PendingMatchingClock,
  ],
  exports: [MATCHING_PORT],
})
export class MatchingModule {}
