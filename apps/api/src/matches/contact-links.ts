// The credential in the emails about one report and one sighting, with which whoever
// saw the animal answers without an account. Nothing is stored: it is signed with a
// server key.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { appKey } from '../rate-limit/index.js';

/** Tells it apart from the other links that share the same address. */
const PREFIX = 'c';
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

@Injectable()
export class ContactLinks {
  private readonly key = appKey('contact-link');

  token(matchId: string): string {
    return `${PREFIX}.${matchId}.${this.sign(matchId)}`;
  }

  /** The match of the link, or `null` when the token is not ours. */
  read(token: string): string | null {
    const [prefix, matchId = '', mac = '', ...rest] = token.split('.');
    if (prefix !== PREFIX || rest.length > 0 || !UUID.test(matchId)) return null;
    const expected = Buffer.from(this.sign(matchId));
    const given = Buffer.from(mac);
    const ours = given.length === expected.length && timingSafeEqual(given, expected);
    return ours ? matchId : null;
  }

  private sign(matchId: string): string {
    return createHmac('sha256', this.key).update(matchId).digest('base64url');
  }
}
