import type { HealthStatus } from '@huellas/shared';
import { Controller, Get } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {}

  @Get()
  async check(): Promise<HealthStatus> {
    try {
      // Fails when the database is unreachable or PostGIS has not been enabled.
      await this.prisma.$queryRaw`SELECT PostGIS_Version()`;
    } catch (error) {
      this.logger.error({ err: error }, 'Database check failed');
      throw new AppError('SERVICE_UNAVAILABLE', 503, { database: 'down' });
    }
    return { status: 'ok', database: 'up' };
  }
}
