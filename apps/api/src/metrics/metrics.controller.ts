import { metricsQuerySchema, metricsSchema } from '@huellas/shared';
import type { Metrics, MetricsQuery } from '@huellas/shared';
import { Controller, Get, Query } from '@nestjs/common';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { MetricsService } from './metrics.service.js';

/** Behind the administrator guard: the path holds `admin`. */
@Controller('v1/admin/metrics')
@SignedIn()
@NoStore()
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  @Respond(metricsSchema)
  read(
    @CurrentUser() admin: SessionUser,
    @Query(new ZodPipe(metricsQuerySchema)) query: MetricsQuery,
  ): Promise<Metrics> {
    return this.metrics.read(admin.userId, query);
  }
}
