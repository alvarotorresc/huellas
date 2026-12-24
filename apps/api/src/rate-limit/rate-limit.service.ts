import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import { SITE_SHARE } from './limits.js';
import type { Rule } from './limits.js';
import { originSubjects, siteSubject } from './origin.js';
import { appKey } from './secret.js';

export const TRUSTED_PROXY_HOPS = Symbol('TrustedProxyHops');

/** One rule applied to one subject: an address, an email, an account. */
export interface Check {
  rule: Rule;
  subject: string;
  /** What is being asked for, needed by rules that count different objects. */
  objectId?: string;
}

export type Outcome =
  | {
      ok: true;
      /** Hits left in the tightest rule. */
      remaining: number;
      /** Hits left in the rule of each check, in the same order. */
      left: number[];
      ids: bigint[];
    }
  | { ok: false; bucket: string; retryAfterSeconds: number };

@Injectable()
export class RateLimitService {
  private readonly key = appKey('rate-limit');

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(TRUSTED_PROXY_HOPS) private readonly trustedHops: number,
  ) {}

  /**
   * The same check for the address and, when the client sends one, the device. An
   * IPv6 address is also counted with the rest of its site, which gets more.
   */
  forOrigin(request: Request, rule: Rule, objectId?: string): Check[] {
    const checks = this.ownSubjects(request).map((subject) => ({ rule, subject, objectId }));
    const site = siteSubject(request, this.trustedHops);
    if (!site) return checks;
    const shared = { ...rule, limit: rule.limit * SITE_SHARE };
    return [...checks, { rule: shared, subject: site, objectId }];
  }

  /** The address and the device of a request, without the site around them. */
  ownSubjects(request: Request): string[] {
    return originSubjects(request, this.trustedHops);
  }

  /** The limit of a rule for the whole connection of a request. */
  widest(request: Request, rule: Rule): number {
    return siteSubject(request, this.trustedHops) ? rule.limit * SITE_SHARE : rule.limit;
  }

  /**
   * One name for the connection of a request, its site with IPv6 and its address
   * otherwise, that says nothing about the address itself.
   */
  connectionOf(request: Request): string {
    const [address] = this.ownSubjects(request);
    return this.hash(siteSubject(request, this.trustedHops) ?? address!);
  }

  /** Records one hit for every check, or none at all if any of them is exhausted. */
  consume(checks: Check[]): Promise<Outcome> {
    const now = new Date();
    const hashed = checks.map((check) => ({ ...check, hash: this.hash(check.subject) }));
    // Locked in one order, so that two requests never wait for each other.
    const locks = hashed.map(({ rule, hash }) => `rate:${rule.bucket}:${hash}`).sort();

    return this.prisma.$transaction(async (tx) => {
      for (const lock of locks) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
      }

      const left: number[] = [];
      for (const { rule, hash, objectId } of hashed) {
        const hits = await tx.rateLimitHit.findMany({
          where: {
            bucket: rule.bucket,
            subjectHash: hash,
            createdAt: { gt: new Date(now.getTime() - rule.windowSeconds * 1000) },
          },
          select: { createdAt: true, objectId: true },
          orderBy: { createdAt: 'asc' },
        });
        // A repeated object costs nothing in a rule that counts different ones.
        if (rule.distinct && hits.some((hit) => hit.objectId === objectId)) {
          left.push(rule.limit - new Set(hits.map((hit) => hit.objectId)).size);
          continue;
        }
        const used = rule.distinct ? new Set(hits.map((hit) => hit.objectId)).size : hits.length;

        if (used >= rule.limit) {
          const freedAt = hits[0]!.createdAt.getTime() + rule.windowSeconds * 1000;
          return {
            ok: false as const,
            bucket: rule.bucket,
            retryAfterSeconds: Math.max(1, Math.ceil((freedAt - now.getTime()) / 1000)),
          };
        }
        left.push(rule.limit - used - 1);
      }

      const created = await tx.rateLimitHit.createManyAndReturn({
        data: hashed.map(({ rule, hash, objectId }) => ({
          bucket: rule.bucket,
          subjectHash: hash,
          objectId,
          createdAt: now,
        })),
        select: { id: true },
      });
      const ids = created.map((hit) => hit.id);
      return { ok: true as const, remaining: Math.min(...left), left, ids };
    });
  }

  /** Like `consume`, answering 429 with `Retry-After` when a limit is reached. */
  async enforce(request: Request, checks: Check[]): Promise<void> {
    const outcome = await this.consume(checks);
    if (outcome.ok) return;

    this.logger.warn({ bucket: outcome.bucket }, 'Rate limit reached');
    request.res?.setHeader('Retry-After', outcome.retryAfterSeconds);
    throw new AppError('TOO_MANY_REQUESTS', 429);
  }

  /** Hits of the subject within the window of the rule. */
  used({ rule, subject }: Check): Promise<number> {
    return this.prisma.rateLimitHit.count({
      where: {
        bucket: rule.bucket,
        subjectHash: this.hash(subject),
        createdAt: { gt: new Date(Date.now() - rule.windowSeconds * 1000) },
      },
    });
  }

  /** Whether any of the checks has reached its limit, without recording anything. */
  async isExhausted(checks: Check[]): Promise<boolean> {
    for (const check of checks) {
      if ((await this.used(check)) >= check.rule.limit) return true;
    }
    return false;
  }

  /** Forgets every hit of a subject, or only the given ones. */
  async forget(target: { rule: Rule; subject: string } | { ids: bigint[] }): Promise<void> {
    await this.prisma.rateLimitHit.deleteMany({
      where:
        'ids' in target
          ? { id: { in: target.ids } }
          : { bucket: target.rule.bucket, subjectHash: this.hash(target.subject) },
    });
  }

  private hash(subject: string): string {
    return createHmac('sha256', this.key).update(subject).digest('base64url');
  }
}
