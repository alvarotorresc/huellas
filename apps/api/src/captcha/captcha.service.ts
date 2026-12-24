import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { createChallenge, verifySolution } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey } from '../rate-limit/index.js';

export const CAPTCHA_CONFIG = Symbol('CaptchaConfig');

export interface CaptchaConfig {
  /** The solver tries counters until it finds one in this range. */
  minCounter: number;
  maxCounter: number;
  ttlSeconds: number;
}

export const CAPTCHA_DEFAULTS: CaptchaConfig = {
  minCounter: 10_000,
  maxCounter: 50_000,
  ttlSeconds: 20 * 60,
};

/** What the widget sends back: the challenge it was given and its solution. */
const payload = z.object({
  challenge: z.object({
    parameters: z.looseObject({
      algorithm: z.literal('SHA-256'),
      nonce: z.string().regex(/^[0-9a-f]{32}$/),
      salt: z.string().regex(/^[0-9a-f]{32}$/),
      cost: z.number().int().min(1).max(1),
      keyLength: z.number().int().min(32).max(32),
      keyPrefix: z.string().regex(/^[0-9a-f]{2,64}$/),
      expiresAt: z.number().int(),
    }),
    signature: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  solution: z.object({
    counter: z.number().int().min(0).max(0xffff_ffff),
    derivedKey: z.string().regex(/^[0-9a-f]{64}$/),
  }),
});

/** Proof of work for whoever writes without an account. Each solution works once. */
@Injectable()
export class CaptchaService {
  private readonly secret = appKey('captcha').toString('hex');

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(CAPTCHA_CONFIG) private readonly config: CaptchaConfig,
  ) {}

  challenge(): Promise<Challenge> {
    return createChallenge({
      algorithm: 'SHA-256',
      cost: 1,
      counter: randomInt(this.config.minCounter, this.config.maxCounter + 1),
      deriveKey,
      expiresAt: new Date(Date.now() + this.config.ttlSeconds * 1000),
      hmacSignatureSecret: this.secret,
    });
  }

  /** Throws unless `solution` answers a challenge of ours that nobody has used. */
  async assert(solution: unknown): Promise<void> {
    if (solution === undefined || solution === null || solution === '') {
      throw new AppError('CAPTCHA_REQUIRED', 400);
    }
    const answer = await this.verify(solution);
    if (!answer) {
      this.logger.warn('Captcha rejected');
      throw new AppError('CAPTCHA_INVALID', 400);
    }
    const { count } = await this.prisma.idempotencyKey.createMany({
      data: [
        {
          scope: 'captcha',
          key: answer.signature,
          requestHash: '',
          expiresAt: new Date(answer.expiresAt * 1000),
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) throw new AppError('CAPTCHA_INVALID', 400);
  }

  private async verify(
    solution: unknown,
  ): Promise<{ signature: string; expiresAt: number } | null> {
    if (typeof solution !== 'string' || solution.length > 4096) return null;
    let decoded: unknown;
    try {
      decoded = JSON.parse(Buffer.from(solution, 'base64').toString('utf8'));
    } catch {
      return null;
    }
    const parsed = payload.safeParse(decoded);
    if (!parsed.success) return null;

    const { challenge, solution: found } = parsed.data;
    // The signature covers the prefix, so an easier one would not verify.
    if (!found.derivedKey.startsWith(challenge.parameters.keyPrefix)) return null;
    const { verified } = await verifySolution({
      challenge,
      solution: found,
      deriveKey,
      hmacSignatureSecret: this.secret,
    });
    return verified
      ? { signature: challenge.signature, expiresAt: challenge.parameters.expiresAt }
      : null;
  }
}
