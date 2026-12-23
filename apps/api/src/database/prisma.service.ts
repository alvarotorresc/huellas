import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

const TIMEOUT_MS = 3000;

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(@Inject(ENV) env: Env) {
    super({
      adapter: new PrismaPg({
        connectionString: env.DATABASE_URL,
        connectionTimeoutMillis: TIMEOUT_MS,
      }),
    });
  }

  // Runs after the server has stopped taking requests.
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
