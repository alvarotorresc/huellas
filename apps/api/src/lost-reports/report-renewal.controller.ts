// Renewing and bringing back, from the account or from the link of an email.
import {
  animalSchema,
  ownerLostReportSchema,
  reportLinkSchema,
  reportLinkViewSchema,
} from '@huellas/shared';
import type { AnimalDto, OwnerLostReport, ReportLink, ReportLinkView } from '@huellas/shared';
import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { ReportLinksService } from './report-links.service.js';
import { ReportRenewalService } from './report-renewal.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1')
@SignedIn()
export class ReportRenewalController {
  constructor(private readonly renewal: ReportRenewalService) {}

  @Post('lost-reports/:id/renew')
  @HttpCode(200)
  @Respond(ownerLostReportSchema)
  renew(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
  ): Promise<OwnerLostReport> {
    return this.renewal.renew(user.userId, reportId);
  }

  @Post('lost-reports/:id/reopen')
  @HttpCode(200)
  @Respond(ownerLostReportSchema)
  reopen(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
  ): Promise<OwnerLostReport> {
    return this.renewal.reopen(user.userId, reportId);
  }

  @Post('animals/:id/came-back')
  @HttpCode(200)
  @Respond(animalSchema)
  cameBack(
    @CurrentUser() user: SessionUser,
    @Param('id', id) animalId: string,
  ): Promise<AnimalDto> {
    return this.renewal.cameBack(user.userId, animalId);
  }
}

/**
 * No account is needed, only the token of an email. It travels in the body, so that
 * no address or access log keeps it.
 */
@Controller('v1/report-links')
@NoStore()
export class ReportLinksController {
  constructor(private readonly links: ReportLinksService) {}

  @Post('view')
  @HttpCode(200)
  @Respond(reportLinkViewSchema)
  view(@Body(new ZodPipe(reportLinkSchema)) { token }: ReportLink): Promise<ReportLinkView> {
    return this.links.view(token);
  }

  @Post('keep')
  @HttpCode(200)
  @Respond(reportLinkViewSchema)
  keep(@Body(new ZodPipe(reportLinkSchema)) { token }: ReportLink): Promise<ReportLinkView> {
    return this.links.keep(token);
  }
}
