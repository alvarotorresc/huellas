// The two credentials of somebody without an account. Neither is stored: both are
// signed with a server key, and both die with the magic link they come from.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { appKey } from '../rate-limit/index.js';

export const SIGHTING_SESSION_SECONDS = 60 * 60;

/** Tells a sighting link apart from a sign-in link, which share the same address. */
const LINK_PREFIX = 's';

export interface SightingSession {
  sightingId: string;
  /** The magic link it was exchanged for. None for the one given when publishing. */
  linkId: string | null;
  expiresAt: number;
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const linkToken = (key: Buffer, linkId: string) => `${LINK_PREFIX}.${linkId}.${sign(key, linkId)}`;

/** The same token, for the messages that carry the live link of a sighting again. */
export const sightingLinkToken = (linkId: string): string =>
  linkToken(appKey('sighting-link'), linkId);

@Injectable()
export class SightingTokens {
  private readonly linkKey = appKey('sighting-link');
  private readonly sessionKey = appKey('sighting-session');

  /** What the email carries. It opens one sighting for as long as the link lives. */
  link(linkId: string): string {
    return linkToken(this.linkKey, linkId);
  }

  /** The identifier of the link, if the token is one of ours. */
  readLink(token: string): string | null {
    const [prefix, linkId = '', mac = '', ...rest] = token.split('.');
    if (prefix !== LINK_PREFIX || rest.length > 0 || !UUID.test(linkId)) return null;
    return same(mac, sign(this.linkKey, linkId)) ? linkId : null;
  }

  session(sightingId: string, linkId: string | null = null, now = Date.now()): string {
    const expires = Math.floor(now / 1000) + SIGHTING_SESSION_SECONDS;
    const payload = [sightingId, linkId ?? '', expires].join('.');
    return `${payload}.${sign(this.sessionKey, payload)}`;
  }

  /** Who the session is for, expired or not, or `null` when the token is not ours. */
  readSession(token: string): SightingSession | null {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [sightingId, linkId, expires, mac] = parts as [string, string, string, string];
    if (!same(mac, sign(this.sessionKey, `${sightingId}.${linkId}.${expires}`))) return null;
    return { sightingId, linkId: linkId || null, expiresAt: Number(expires) * 1000 };
  }
}

function sign(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url');
}

function same(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
