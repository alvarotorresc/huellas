import { Inject, Injectable } from '@nestjs/common';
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
   * For a device nobody knows. Past what an address gets in an hour or a day, one
   * of each kind an hour still leaves: a flood cannot silence an inbox for long,
   * nor use up the ration of everybody else.
   */
  async toStranger(kind: 'code' | 'link', email: string, known: boolean): Promise<boolean> {
    const room =
      (await this.take(
        { rule: LIMITS.codePerInbox, subject: email },
        { rule: LIMITS.codePerInboxDay, subject: email },
      )) || (await this.take({ rule: LIMITS.codeTrickle, subject: `${kind} ${email}` }));
    return room && this.withinDay(known);
  }

  async toNewAddress(email: string, known: boolean): Promise<boolean> {
    const room = await this.take({ rule: LIMITS.codePerNewEmail, subject: email });
    return room && this.withinDay(known);
  }

  /** The ration of all the emails of a day, part of it kept for known addresses. */
  async withinDay(known: boolean): Promise<boolean> {
    const { dailyEmails, reservedEmails } = this.config;
    const limit = Math.max(0, dailyEmails - (known ? 0 : reservedEmails));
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
