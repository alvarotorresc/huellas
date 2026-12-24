import {
  applyFieldsSchema,
  matchDecisionResultSchema,
  matchDecisionSchema,
  ownerLostReportSchema,
  ownerMatchSchema,
  proposeMatchSchema,
  revealedContactSchema,
} from '@huellas/shared';
import type {
  MatchDecisionInput,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  RevealedContactDto,
} from '@huellas/shared';
import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { ApplyFieldsService } from './apply-fields.service.js';
import { DecisionsService } from './decisions.service.js';
import { OwnerMatches } from './owner-matches.service.js';
import { OwnerProposals } from './owner-proposals.service.js';

const id = new ZodPipe(z.uuid());

/** Matches, seen by the owner of the report. Nobody else gets more than a 404. */
@Controller('v1')
@SignedIn()
export class MatchesController {
  constructor(
    private readonly matches: OwnerMatches,
    private readonly decisions: DecisionsService,
    private readonly fields: ApplyFieldsService,
    private readonly proposals: OwnerProposals,
  ) {}

  @Get('lost-reports/:id/matches')
  @Header('Cache-Control', 'no-store')
  @Respond(z.array(ownerMatchSchema))
  ofReport(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
  ): Promise<OwnerMatch[]> {
    return this.matches.ofReport(user.userId, reportId);
  }

  @Post('lost-reports/:id/matches')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Respond(ownerMatchSchema)
  propose(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Body(new ZodPipe(proposeMatchSchema)) body: z.output<typeof proposeMatchSchema>,
  ): Promise<OwnerMatch> {
    return this.proposals.propose(user.userId, reportId, body);
  }

  @Get('matches/:id')
  @Header('Cache-Control', 'no-store')
  @Respond(ownerMatchSchema)
  get(@CurrentUser() user: SessionUser, @Param('id', id) matchId: string): Promise<OwnerMatch> {
    return this.matches.one(user.userId, matchId);
  }

  @Post('matches/:id/decision')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Respond(matchDecisionResultSchema)
  decide(
    @CurrentUser() user: SessionUser,
    @Param('id', id) matchId: string,
    @Body(new ZodPipe(matchDecisionSchema)) body: MatchDecisionInput,
  ): Promise<MatchDecisionResult> {
    return this.decisions.decide(user.userId, matchId, body.status);
  }

  @Get('matches/:id/contact')
  @Header('Cache-Control', 'no-store')
  @Respond(revealedContactSchema)
  contact(
    @CurrentUser() user: SessionUser,
    @Param('id', id) matchId: string,
  ): Promise<RevealedContactDto> {
    return this.decisions.contact(user.userId, matchId);
  }

  @Post('matches/:id/apply-fields')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Respond(ownerLostReportSchema)
  apply(
    @CurrentUser() user: SessionUser,
    @Param('id', id) matchId: string,
    @Body(new ZodPipe(applyFieldsSchema)) body: z.output<typeof applyFieldsSchema>,
  ): Promise<OwnerLostReport> {
    return this.fields.apply(user.userId, matchId, body.fields);
  }
}
