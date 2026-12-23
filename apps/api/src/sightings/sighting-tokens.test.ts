import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SIGHTING_SESSION_SECONDS, SightingTokens } from './sighting-tokens.js';

const tokens = new SightingTokens();

/** The same token with its last character changed. */
const tampered = (token: string) => `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;

describe('the token of a magic link', () => {
  it('should give back the link it was made for', () => {
    const linkId = randomUUID();

    expect(tokens.readLink(tokens.link(linkId))).toBe(linkId);
  });

  it('should refuse anything that was not signed here', () => {
    const [linkId, other] = [randomUUID(), randomUUID()];
    const token = tokens.link(linkId);

    expect(tokens.readLink(tampered(token))).toBeNull();
    expect(tokens.readLink(token.replace(linkId, other))).toBeNull();
    expect(tokens.readLink(`${token}.extra`)).toBeNull();
    expect(tokens.readLink(`x${token.slice(1)}`)).toBeNull();
    expect(tokens.readLink(tokens.session(linkId))).toBeNull();
    expect(tokens.readLink('')).toBeNull();
  });
});

describe('the session of somebody without an account', () => {
  it('should carry its sighting, its link and an end one hour later', () => {
    const [sightingId, linkId] = [randomUUID(), randomUUID()];
    const now = Date.parse('2026-12-23T10:00:00Z');

    expect(tokens.readSession(tokens.session(sightingId, linkId, now))).toEqual({
      sightingId,
      linkId,
      expiresAt: now + SIGHTING_SESSION_SECONDS * 1000,
    });
    expect(tokens.readSession(tokens.session(sightingId))?.linkId).toBeNull();
  });

  it('should not be moved to another sighting or made to last longer', () => {
    const [sightingId, other] = [randomUUID(), randomUUID()];
    const token = tokens.session(sightingId);
    const [, linkId, expires, mac] = token.split('.');

    expect(tokens.readSession([other, linkId, expires, mac].join('.'))).toBeNull();
    expect(
      tokens.readSession([sightingId, linkId, Number(expires) + 60, mac].join('.')),
    ).toBeNull();
    expect(tokens.readSession(tampered(token))).toBeNull();
    expect(tokens.readSession(tokens.link(sightingId))).toBeNull();
  });
});
