import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import type { Check } from '../rate-limit/index.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';

/**
 * Whether an email with a code or a link may leave. A refusal is never told to
 * whoever asked: the answer looks the same and nothing is sent.
 */
@Injectable()
export class SignInMail {
  constructor(
    private readonly limiter: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /**
   * For a device nobody knows. One network causes only so many a day. Past what an
   * address gets in an hour or a day, one of each kind an hour still leaves: a
   * flood cannot silence an inbox for long, nor use up the ration of everybody else.
   */
  async toStranger(request: Request, kind: 'code' | 'link', email: string): Promise<boolean> {
    const network = await this.take(...this.limiter.forOrigin(request, LIMITS.codePerOriginDay));
    if (!network) return false;
    const room =
      (await this.take(
        { rule: LIMITS.codePerInbox, subject: email },
        { rule: LIMITS.codePerInboxDay, subject: email },
      )) || (await this.take({ rule: LIMITS.codeTrickle, subject: `${kind} ${email}` }));
    return room && this.withinDay(false);
  }

  /**
   * For a device that has signed in to `email` before, which part of the day is
   * kept for. An address or a network that already took its share of that part
   * still gets what anybody would.
   */
  async toKnownDevice(request: Request, email: string): Promise<boolean> {
    const kept = await this.take(
      { rule: LIMITS.keptPerInbox, subject: email },
      ...this.limiter.forOrigin(request, LIMITS.keptPerOrigin),
    );
    return this.withinDay(kept);
  }

  /** To an address an account wants to move to. `from` is set on a known device. */
  async toNewAddress(request: Request, email: string, from: string | null): Promise<boolean> {
    if (!(await this.take({ rule: LIMITS.codePerNewEmail, subject: email }))) return false;
    return from ? this.toKnownDevice(request, from) : this.withinDay(false);
  }

  /** The ration of all the emails of a day, part of it kept for known devices. */
  async withinDay(kept: boolean): Promise<boolean> {
    const { dailyEmails, reservedEmails } = this.config;
    const limit = Math.max(0, dailyEmails - (kept ? 0 : reservedEmails));
    const outcome = await this.limiter.consume([
      { rule: { bucket: 'sign-in-mail', limit, windowSeconds: 24 * 60 * 60 }, subject: 'all' },
    ]);
    if (!outcome.ok) {
      this.logger.error('Daily sign-in email limit reached');
    } else if (limit - outcome.remaining === Math.ceil(dailyEmails * 0.8)) {
      this.logger.error('Daily sign-in email limit nearly reached');
    }
    return outcome.ok;
  }

  private async take(...checks: Check[]): Promise<boolean> {
    return (await this.limiter.consume(checks)).ok;
  }
}
