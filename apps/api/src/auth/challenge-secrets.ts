import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { appKey } from '../rate-limit/index.js';
import type { AuthChallengeKind } from '../generated/prisma/client.js';

export const CHALLENGE_SECRETS = Symbol('ChallengeSecrets');

/** What a secret is computed from. */
export interface Seed {
  id: string;
  kind: AuthChallengeKind;
  /** Challenges that share it share their code. */
  codeSeed?: string | null;
}

/**
 * The code or link token of a challenge. It is computed from identifiers and a
 * server key, so it is never stored: whoever writes the email asks for it when
 * sending, and the database only keeps its hash.
 */
export interface ChallengeSecrets {
  secretFor(challenge: Seed): string;
}

@Injectable()
export class DerivedSecrets implements ChallengeSecrets {
  private readonly codeKey = appKey('sign-in-code');
  private readonly linkKey = appKey('sign-in-link');
  private readonly hashKey = appKey('sign-in-hash');

  secretFor({ id, kind, codeSeed }: Seed): string {
    if (kind === 'LOGIN_LINK') {
      return `${id}.${createHmac('sha256', this.linkKey).update(id).digest('base64url')}`;
    }
    // 48 bits over a million codes: the bias is negligible.
    const number = createHmac('sha256', this.codeKey)
      .update(codeSeed ?? id)
      .digest()
      .readUIntBE(0, 6);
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
