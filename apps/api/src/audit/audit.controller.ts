import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { AuditService } from './audit.service.js';

const query = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Only administrators reach it: every `admin` route is guarded by its path. */
@Controller('v1/admin/audit-log')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  async list(@Query() input: unknown, @Res() response: Response): Promise<void> {
    const parsed = query.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', 400);

    const { cursor, limit } = parsed.data;
    const entries = await this.audit.list(cursor, limit);
    const items = entries.slice(0, limit);
    const hasMore = entries.length > limit;
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      data: items,
      meta: { nextCursor: hasMore ? items.at(-1)!.id : null, hasMore },
    });
  }
}
