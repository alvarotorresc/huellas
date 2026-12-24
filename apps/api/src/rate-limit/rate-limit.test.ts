import { randomUUID } from 'node:crypto';
import { Controller, Get, Module, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness } from '../auth/testing/app.js';
import type { Harness } from '../auth/testing/app.js';
import { clientAddress, originSubjects } from './origin.js';
import { LIMITS, MEDIA_LIMIT } from './limits.js';
import type { Rule } from './limits.js';
import { parseTrustedHops } from './rate-limit.module.js';
import { RateLimitService } from './rate-limit.service.js';
import { appKey } from './secret.js';

@Controller('samples')
class SampleController {
  constructor(private readonly limiter: RateLimitService) {}

  @Get()
  read(): string {
    return 'ok';
  }

  @Post()
  async write(@Req() req: Request): Promise<string> {
    await this.limiter.enforce(req, this.limiter.forOrigin(req, LIMITS.interestPerOrigin));
    return 'ok';
  }
}

@Module({ controllers: [SampleController] })
class SampleModule {}

const rule = (over: Partial<Rule> = {}): Rule => ({
  bucket: `test-${randomUUID()}`,
  limit: 3,
  windowSeconds: 60,
  ...over,
});

describe('rate limits', { timeout: 30_000 }, () => {
  let harness: Harness;
  let extra: Harness;
  let limiter: RateLimitService;

  beforeAll(async () => {
    harness = await createHarness();
    extra = await createHarness({ modules: [SampleModule], trustedHops: 0 });
    limiter = harness.app.get(RateLimitService);
  });
  afterAll(async () => {
    await harness.close();
    await extra.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const hit = (rules: Rule, subject: string, objectId?: string) =>
    limiter.consume([{ rule: rules, subject, objectId }]);

  it('should allow up to the limit within a sliding window', async () => {
    const limit = rule();
    const subject = 'ip:1';
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });

    for (const remaining of [2, 1, 0]) {
      expect(await hit(limit, subject)).toMatchObject({ ok: true, remaining });
      vi.setSystemTime(Date.now() + 10_000);
    }
    expect(await hit(limit, subject)).toEqual({
      ok: false,
      bucket: limit.bucket,
      retryAfterSeconds: 30,
    });
    // The oldest leaves the window, and only that one.
    vi.setSystemTime(Date.now() + 30_001);
    expect(await hit(limit, subject)).toMatchObject({ ok: true });
    expect(await hit(limit, subject)).toMatchObject({ ok: false });
  });

  it('should not pass the limit however many arrive at once', async () => {
    const limit = rule({ limit: 5 });

    const outcomes = await Promise.all(Array.from({ length: 20 }, () => hit(limit, 'ip:2')));

    expect(outcomes.filter(({ ok }) => ok)).toHaveLength(5);
  });

  it('should record every check or none', async () => {
    const wide = rule({ limit: 10 });
    const narrow = rule({ limit: 1 });
    const both = () =>
      limiter.consume([
        { rule: wide, subject: 'a' },
        { rule: narrow, subject: 'a' },
      ]);

    await both();
    expect(await both()).toMatchObject({ ok: false, bucket: narrow.bucket });
    expect(await harness.prisma.rateLimitHit.count({ where: { bucket: wide.bucket } })).toBe(1);
  });

  it('should count different objects when the rule asks to', async () => {
    const limit = rule({ limit: 2, distinct: true });

    for (const object of ['a', 'b', 'a', 'b']) {
      expect(await hit(limit, 'ip:3', object)).toMatchObject({ ok: true });
    }
    expect(await hit(limit, 'ip:3', 'c')).toMatchObject({ ok: false });
  });

  it('should keep only a keyed hash of who asked', async () => {
    const limit = rule();

    await hit(limit, 'ana@example.test');

    const [row] = await harness.prisma.rateLimitHit.findMany({ where: { bucket: limit.bucket } });
    expect(row!.subjectHash).not.toContain('ana');
    expect(row!.subjectHash).toMatch(/^[\w-]{43}$/);
  });

  it('should answer 429 with the time to wait, per address and per device', async () => {
    const send = (address: string, device?: string) => {
      const call = request(extra.app.getHttpServer())
        .post('/api/samples')
        .set('X-Forwarded-For', address)
        .set('Origin', 'http://localhost:3100');
      return device ? call.set('X-Device-Id', device) : call;
    };
    // Without a trusted proxy the header is ignored: one address for everybody.
    const device = randomUUID();
    for (let i = 0; i < 3; i++) await send(`10.9.0.${i}`, device).expect(201);

    const response = await send('10.9.0.9', randomUUID()).expect(429);

    expect(response.body).toMatchObject({ error: { code: 'TOO_MANY_REQUESTS' } });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(80_000);
    await harness.prisma.rateLimitHit.deleteMany({
      where: { bucket: LIMITS.interestPerOrigin.bucket },
    });
  });

  it('should hold every route to 120 requests a minute per origin, except health', async () => {
    const client = harness.client();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    for (let i = 0; i < 120; i++) await client.get('/api/v1/me').expect(401);

    const response = await client.get('/api/v1/me').expect(429);

    expect(response.headers['retry-after']).toBe('60');
    await client.get('/health').expect(200);
    await harness.client().get('/api/v1/me').expect(401);
    vi.setSystemTime(Date.now() + 61_000);
    await client.get('/api/v1/me').expect(401);
  });

  it('should count thumbnails apart, with a much larger allowance', async () => {
    const client = harness.client();
    const photo = `/api/v1/media/${randomUUID()}/thumb`;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    for (let i = 0; i < 150; i++) await client.get(photo).expect(404);

    // Neither allowance eats into the other one.
    await client.get('/api/v1/me').expect(401);
    for (let i = 150; i < MEDIA_LIMIT.limit; i++) await client.get(photo).expect(404);
    await client.get(photo).expect(429);
    await client.get('/api/v1/me').expect(401);
  });

  describe('the origin of a request', () => {
    const from = (remoteAddress: string | undefined, headers: Record<string, string> = {}) =>
      ({ socket: { remoteAddress }, headers }) as unknown as Request;

    it('should be the socket address unless proxies are trusted', () => {
      const request = from('203.0.113.7', { 'x-forwarded-for': '198.51.100.1' });

      expect(clientAddress(request, 0)).toBe('203.0.113.7');
      expect(clientAddress(request, 1)).toBe('198.51.100.1');
    });

    it('should not believe what the client wrote before the proxy', () => {
      const request = from('10.0.0.1', { 'x-forwarded-for': '6.6.6.6, 198.51.100.1' });

      expect(clientAddress(request, 1)).toBe('198.51.100.1');
      // Fewer entries than proxies: the client wrote them all.
      expect(clientAddress(request, 5)).toBe('10.0.0.1');
    });

    it.each([
      ['::ffff:203.0.113.7', '203.0.113.7'],
      ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2'],
      ['2001:db8:1:2::9', '2001:db8:1:2'],
      ['2001:0db8::1', '2001:db8:0:0'],
      ['::1', '0:0:0:0'],
      ['fe80::1%eth0', 'fe80:0:0:0'],
      [undefined, 'unknown'],
    ])('should read %s as %s', (address, expected) => {
      expect(clientAddress(from(address), 0)).toBe(expected);
    });

    it('should take a device identifier only if it looks like one', () => {
      const subjects = (device: string) =>
        originSubjects(from('203.0.113.7', { 'x-device-id': device }), 0);

      expect(subjects('abcdef12-3456')).toEqual(['ip:203.0.113.7', 'device:abcdef12-3456']);
      expect(subjects('x y')).toEqual(['ip:203.0.113.7']);
      expect(subjects('a'.repeat(65))).toEqual(['ip:203.0.113.7']);
    });
  });

  describe('the number of proxies in front', () => {
    it('should have to be said in production', () => {
      for (const TRUSTED_PROXY_HOPS of [undefined, '']) {
        expect(() => parseTrustedHops({ NODE_ENV: 'production', TRUSTED_PROXY_HOPS })).toThrow(
          'TRUSTED_PROXY_HOPS',
        );
      }
      expect(parseTrustedHops({ NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '0' })).toBe(0);
      expect(parseTrustedHops({ NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '1' })).toBe(1);
      expect(parseTrustedHops({})).toBe(0);
    });
  });

  describe('the application secret', () => {
    it('should give a different key to each purpose', () => {
      const env = { APP_SECRET: 's'.repeat(32) };

      expect(appKey('a', env)).toEqual(appKey('a', env));
      expect(appKey('a', env)).not.toEqual(appKey('b', env));
    });

    it('should be required in production and replaced by a random one elsewhere', () => {
      for (const APP_SECRET of [undefined, 'short']) {
        expect(() => appKey('a', { NODE_ENV: 'production', APP_SECRET })).toThrow('APP_SECRET');
      }
      expect(appKey('a', {})).toHaveLength(32);
    });
  });
});
