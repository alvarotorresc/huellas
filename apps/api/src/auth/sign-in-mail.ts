import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import type { Check } from '../rate-limit/index.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';

/** What is being sent, each with its own trickle: nobody spends another's. */
type Kind = 'code' | 'link' | 'reauth' | 'warning';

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
  async toStranger(request: Request, kind: Kind, email: string): Promise<boolean> {
    if (!(await this.withinNetwork(request))) return false;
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
   * gets what anybody would, within the same limits.
   */
  async toKnownDevice(request: Request, kind: Kind, email: string): Promise<boolean> {
    return (await this.takeKept(request, email))
      ? this.withinDay(true)
      : this.toStranger(request, kind, email);
  }

  /** To an address an account wants to move to. `from` is set on a known device. */
  async toNewAddress(request: Request, email: string, from: string | null): Promise<boolean> {
    if (!(await this.take({ rule: LIMITS.codePerNewEmail, subject: email }))) return false;
    if (from && (await this.takeKept(request, from))) return this.withinDay(true);
    return (await this.withinNetwork(request)) && this.withinDay(false);
  }

  /**
   * The ration of all the emails of a day. Part of it is kept for known devices,
   * which use that part first: what they get takes nothing from anybody else.
   */
  async withinDay(kept: boolean): Promise<boolean> {
    const { dailyEmails, reservedEmails } = this.config;
    const reserved = { rule: { ...LIMITS.signInMailKept, limit: reservedEmails }, subject: 'all' };
    if (kept && reservedEmails > 0 && (await this.take(reserved))) return true;
    const limit = Math.max(0, dailyEmails - reservedEmails);
    const outcome = await this.limiter.consume([
      { rule: { ...LIMITS.signInMail, limit }, subject: 'all' },
    ]);
    if (!outcome.ok) {
      this.logger.error('Daily sign-in email limit reached');
    } else if (limit - outcome.remaining === Math.ceil(limit * 0.8)) {
      this.logger.error('Daily sign-in email limit nearly reached');
    }
    return outcome.ok;
  }

  /** A share of the part of the day that is kept for known devices. */
  private takeKept(request: Request, email: string): Promise<boolean> {
    return this.take(
      { rule: LIMITS.keptPerInbox, subject: email },
      ...this.limiter.forOrigin(request, LIMITS.keptPerOrigin),
    );
  }

  /** What one network may cause in a day out of what everybody shares. */
  private withinNetwork(request: Request): Promise<boolean> {
    return this.take(...this.limiter.forOrigin(request, LIMITS.codePerOriginDay));
  }

  private async take(...checks: Check[]): Promise<boolean> {
    return (await this.limiter.consume(checks)).ok;
  }
}
