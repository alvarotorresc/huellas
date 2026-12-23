import { zoneAlertSchema, zoneDigestQuerySchema } from '@huellas/shared';
import type { ZoneAlert, ZoneDigestQuery } from '@huellas/shared';
import { Controller, Get, Query } from '@nestjs/common';
import type { Page } from '../common/page.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { RespondPage, ZodPipe } from '../common/validation.js';
import { DigestService } from './digest.service.js';

@Controller('v1/alerts')
@SignedIn()
export class DigestController {
  constructor(private readonly digest: DigestService) {}

  @Get('digest')
  @RespondPage(zoneAlertSchema)
  list(
    @CurrentUser() user: SessionUser,
    @Query(new ZodPipe(zoneDigestQuerySchema)) query: ZoneDigestQuery,
  ): Promise<Page<ZoneAlert>> {
    return this.digest.list(user.userId, query);
  }
}
