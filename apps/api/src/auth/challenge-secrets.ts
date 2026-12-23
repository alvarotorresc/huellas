import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { appKey } from '../rate-limit/index.js';
import type { AuthChallengeKind } from '../generated/prisma/client.js';

export const CHALLENGE_SECRETS = Symbol('ChallengeSecrets');

/**
 * The code or link token of a challenge. It is computed from the identifier and a
 * server key, so it is never stored: whoever writes the email asks for it when
 * sending, and the database only keeps its hash.
 */
export interface ChallengeSecrets {
  secretFor(challenge: { id: string; kind: AuthChallengeKind }): string;
}

@Injectable()
export class DerivedSecrets implements ChallengeSecrets {
  private readonly codeKey = appKey('sign-in-code');
  private readonly linkKey = appKey('sign-in-link');
  private readonly hashKey = appKey('sign-in-hash');

  secretFor({ id, kind }: { id: string; kind: AuthChallengeKind }): string {
    if (kind === 'LOGIN_LINK') {
      return `${id}.${createHmac('sha256', this.linkKey).update(id).digest('base64url')}`;
    }
    // 48 bits over a million codes: the bias is negligible.
    const number = createHmac('sha256', this.codeKey).update(id).digest().readUIntBE(0, 6);
    return String(number % 1_000_000).padStart(6, '0');
  }

  /**
   * What the database keeps. A code is only a million possibilities, so its hash
   * needs a key: a leaked database must not give the codes away.
   */
  hash(challengeId: string, secret: string): string {
    return createHmac('sha256', this.hashKey)
      .update(`${challengeId}:${secret}`)
      .digest('base64url');
  }

  matches(challengeId: string, secret: string, hash: string): boolean {
    const digest = (value: string) => createHash('sha256').update(value).digest();
    return timingSafeEqual(digest(this.hash(challengeId, secret)), digest(hash));
  }
}
