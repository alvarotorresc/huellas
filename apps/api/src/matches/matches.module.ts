import { Global, Module } from '@nestjs/common';
import { MATCH_PORT } from '../common/ports/match.port.js';
import { REVEAL_PORT } from '../common/ports/reveal.port.js';
import { ApplyFieldsService } from './apply-fields.service.js';
import { ContactLinks } from './contact-links.js';
import { ContactPermissions } from './contact-permissions.js';
import { FinderContactController } from './finder-contact.controller.js';
import { FinderContactService } from './finder-contact.service.js';
import { RevealRetentionClock } from './reveal-retention.clock.js';
import { DecisionsService } from './decisions.service.js';
import { MatchRecords } from './match-records.service.js';
import { MatchesErasureStep } from './matches-erasure.step.js';
import { MatchesController } from './matches.controller.js';
import { OwnerMatches } from './owner-matches.service.js';
import { OwnerProposals } from './owner-proposals.service.js';
import { RevealService } from './reveal.service.js';
import { ShelterClaims } from './shelter-claims.js';

// Global: whoever needs MatchPort and RevealPort injects the port without importing this module.
@Global()
@Module({
  controllers: [MatchesController, FinderContactController],
  providers: [
    MatchRecords,
    { provide: MATCH_PORT, useExisting: MatchRecords },
    RevealService,
    { provide: REVEAL_PORT, useExisting: RevealService },
    OwnerMatches,
    OwnerProposals,
    DecisionsService,
    ShelterClaims,
    ApplyFieldsService,
    ContactLinks,
    ContactPermissions,
    FinderContactService,
    MatchesErasureStep,
    RevealRetentionClock,
  ],
  exports: [MATCH_PORT, REVEAL_PORT],
})
export class MatchesModule {}
