import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey } from '../rate-limit/index.js';

const TTL_MS = 24 * 60 * 60 * 1000;

/** The `Idempotency-Key` header of a request that must not happen twice. */
export function idempotencyKey(request: Request): string {
  const key = z.uuid().safeParse(request.headers['idempotency-key']);
  if (!key.success) throw new AppError('IDEMPOTENCY_KEY_REQUIRED', 400);
  return key.data.toLowerCase();
}

/** The same body gives the same text, whatever the order of its keys. */
function canonical(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
}

export interface Attempt {
  /** Route and actor, so that nobody can replay somebody else's key. */
  scope: string;
  key: string;
  body: unknown;
}

/** Creates a resource once per key. Only its identifier is remembered, for 24 hours. */
@Injectable()
export class IdempotencyService {
  /** Bodies hold contact details: without a key they could be guessed from the hash. */
  private readonly fingerprintKey = appKey('idempotency');

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs `create` in a transaction, or returns what the same request created
   * before. The caller reads the resource again to answer.
   */
  once(
    { scope, key, body }: Attempt,
    create: (tx: Tx) => Promise<string>,
  ): Promise<{ resourceId: string; replayed: boolean }> {
    const requestHash = createHmac('sha256', this.fingerprintKey)
      .update(canonical(body))
      .digest('base64url');

    return this.prisma.$transaction(
      async (tx) => {
        const [lock] = await tx.$queryRaw<{ free: boolean }[]>`
          SELECT pg_try_advisory_xact_lock(hashtextextended(${`idem:${scope}:${key}`}, 0)) AS free`;
        if (!lock?.free) throw new AppError('REQUEST_IN_PROGRESS', 409);

        const where = { scope_key: { scope, key } };
        const previous = await tx.idempotencyKey.findUnique({ where });
        if (previous && previous.expiresAt > new Date() && previous.resourceId) {
          if (previous.requestHash !== requestHash) {
            throw new AppError('IDEMPOTENCY_KEY_REUSED', 409);
          }
          return { resourceId: previous.resourceId, replayed: true };
        }

        const resourceId = await create(tx);
        const record = { requestHash, resourceId, expiresAt: new Date(Date.now() + TTL_MS) };
        await tx.idempotencyKey.upsert({
          where,
          create: { scope, key, ...record },
          update: record,
        });
        return { resourceId, replayed: false };
      },
      { timeout: 20_000 },
    );
  }
}
