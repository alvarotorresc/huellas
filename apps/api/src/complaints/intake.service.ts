// Reporting something. Anybody may, without an account. A report only adds a case
// to the queue: nothing is ever hidden or changed because of how many there are.
import {
  appConfig,
  isReportPublic,
  isShelterPublic,
  isSightingPublic,
  parseCode,
} from '@huellas/shared';
import type { ComplaintInput } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { CaptchaService } from '../captcha/index.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { shelterInput } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import type { Check } from '../rate-limit/index.js';
import { targetOf, WAITING } from './targets.js';
import type { ContentKind } from './targets.js';

const DAY_SECONDS = 24 * 60 * 60;
/** An account has a ration of its own, so that a shared network cannot use it up. */
const PER_ACCOUNT = { bucket: 'complaint-account', limit: 10, windowSeconds: DAY_SECONDS };
/** The same person saying the same thing again adds nothing to the queue. */
const PER_TARGET = { bucket: 'complaint-target', limit: 1, windowSeconds: 30 * DAY_SECONDS };
/** Answered for a report that was already made, which is not told apart. */
const NOTHING_NEW = '00000000-0000-0000-0000-000000000000';

const SHELTER = { include: { verification: { select: { status: true } } } } as const;

interface Target {
  kind: ContentKind;
  id: string;
}

export interface Filing {
  userId: string | null;
  request: Request;
  idempotencyKey: string;
  input: ComplaintInput;
}

const notAvailable = () => new AppError('NOT_AVAILABLE', 404);

@Injectable()
export class ComplaintIntakeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly captcha: CaptchaService,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
  ) {}

  async file({ userId, request, idempotencyKey: key, input }: Filing): Promise<void> {
    const scope = `POST /complaints:${userId ?? 'anonymous'}`;
    const body = { ...input, captcha: undefined };
    const done = await this.prisma.idempotencyKey.count({
      where: { scope, key, resourceId: { not: null }, expiresAt: { gt: new Date() } },
    });
    if (!done && !userId) await this.captcha.assert(input.captcha);

    const target = done ? undefined : await this.visible(input);
    const spent = target ? await this.spend(request, userId, target) : [];
    try {
      await this.idempotency.once({ scope, key, body }, async (tx) => {
        // Only a repetition arrives without a target, and it never gets this far.
        if (!target) throw new AppError('IDEMPOTENCY_KEY_REUSED', 409);
        if (!spent) return NOTHING_NEW;
        if (userId) {
          await holdActiveAccount(tx, userId);
          const already = await tx.complaint.count({
            where: {
              ...targetOf(target.kind, target.id),
              reporterUserId: userId,
              status: { in: [...WAITING] },
            },
          });
          if (already > 0) return NOTHING_NEW;
        }
        const { id } = await tx.complaint.create({
          data: {
            ...targetOf(target.kind, target.id),
            reporterUserId: userId,
            reason: input.reason,
            details: input.details || null,
          },
          select: { id: true },
        });
        return id;
      });
    } catch (error) {
      if (spent) await this.limits.forget({ ids: spent });
      throw error;
    }
  }

  /**
   * Spends the allowance of whoever reports, never one of what is reported: nobody
   * can use up the chance of others to report it. `null` when this same person
   * had already reported it.
   */
  private async spend(
    request: Request,
    userId: string | null,
    { id }: Target,
  ): Promise<bigint[] | null> {
    const again: Check[] = userId
      ? [{ rule: PER_TARGET, subject: `account:${userId}:${id}` }]
      : this.limits
          .forOrigin(request, PER_TARGET)
          .map((check) => ({ ...check, subject: `${check.subject}:${id}` }));
    if (await this.limits.isExhausted(again)) return null;

    const allowance: Check[] = userId
      ? [{ rule: PER_ACCOUNT, subject: userId }]
      : this.limits.forOrigin(request, LIMITS.complaintPerOrigin);
    const outcome = await this.limits.consume([...allowance, ...again]);
    if (outcome.ok) return outcome.ids;
    if (outcome.bucket === PER_TARGET.bucket) return null;

    this.logger.warn({ bucket: outcome.bucket }, 'Rate limit reached');
    request.res?.setHeader('Retry-After', outcome.retryAfterSeconds);
    throw new AppError('TOO_MANY_REQUESTS', 429);
  }

  /** What the person can see. Anything else answers as if it did not exist. */
  private async visible(input: ComplaintInput): Promise<Target> {
    if (input.reportCode) {
      const report = await this.prisma.lostReport.findFirst({
        where: { shortCode: { code: codeOf(input.reportCode) } },
      });
      if (!report || !isReportPublic(report, new Date())) throw notAvailable();
      return { kind: 'REPORT', id: report.id };
    }
    if (input.sightingId) {
      const sighting = await this.prisma.sighting.findUnique({
        where: { id: input.sightingId },
        include: { shelter: SHELTER },
      });
      const holder = sighting?.shelter ? shelterInput(sighting.shelter) : undefined;
      if (!sighting || !isSightingPublic(sighting, holder)) throw notAvailable();
      return { kind: 'SIGHTING', id: sighting.id };
    }
    if (input.shelterId) {
      const shelter = await this.prisma.shelter.findUnique({
        where: { id: input.shelterId },
        ...SHELTER,
      });
      if (!shelter || !isShelterPublic(shelterInput(shelter))) throw notAvailable();
      return { kind: 'SHELTER', id: shelter.id };
    }
    const animal = await this.prisma.animal.findFirst({
      where: {
        shortCode: { code: codeOf(input.adoptionCode!) },
        status: { in: ['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'] },
        anonymizedAt: null,
      },
      include: { shelter: SHELTER },
    });
    if (!animal?.shelter || !isShelterPublic(shelterInput(animal.shelter))) throw notAvailable();
    return { kind: 'LISTING', id: animal.id };
  }
}

function codeOf(input: string): string {
  const code = parseCode(input, appConfig.codePrefix);
  if (!code) throw notAvailable();
  return code;
}
