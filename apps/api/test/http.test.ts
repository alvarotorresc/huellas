import { ConflictException, Controller, Get, HttpException, Post } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../src/common/app-error.js';
import { createTestApp } from './app.js';
import type { TestApp } from './app.js';

@Controller('samples')
class SampleController {
  constructor(private readonly logger: PinoLogger) {}

  @Get()
  list(): string[] {
    this.logger.info(
      { user: { email: 'ana@example.org', phone: '612345678' }, lat: 40.4167 },
      'Listing for ana@example.org',
    );
    return ['one'];
  }

  @Post()
  create(): void {}

  @Get('empty')
  empty(): void {}

  @Get('invalid')
  invalid(): never {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'name' }]);
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictException('internal wording');
  }

  @Get('teapot')
  teapot(): never {
    throw new HttpException('internal wording', 418);
  }

  @Get('gateway')
  gateway(): never {
    throw new HttpException('internal wording', 502);
  }

  @Get('upstream')
  upstream(): never {
    throw Object.assign(new Error('internal wording'), { status: 302 });
  }

  @Get('broken')
  broken(): never {
    throw Object.assign(new Error('Duplicate key ana@example.org'), {
      detail: 'Key (phone)=(612345678) already exists',
    });
  }
}

describe('HTTP contract', () => {
  let test: TestApp;
  const server = () => request(test.app.getHttpServer());

  beforeAll(async () => {
    test = await createTestApp({ controllers: [SampleController] });
  });
  afterAll(async () => {
    await test.app.close();
  });
  beforeEach(() => {
    test.logs.length = 0;
  });

  describe('responses', () => {
    it('should wrap the payload in data and serve routes under /api', async () => {
      const response = await server().get('/api/samples').expect(200);

      expect(response.body).toEqual({ data: ['one'] });
    });

    it('should answer with null data when there is no payload', async () => {
      const response = await server().get('/api/samples/empty').expect(200);

      expect(response.body).toEqual({ data: null });
    });
  });

  describe('errors', () => {
    it('should report an application error with its code and details', async () => {
      const response = await server().get('/api/samples/invalid').expect(400);

      expect(response.body).toEqual({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Algunos datos no son válidos.',
          details: [{ field: 'name' }],
        },
      });
    });

    it.each([
      ['/api/samples/conflict', 409, 'CONFLICT'],
      ['/api/samples/teapot', 418, 'BAD_REQUEST'],
      ['/api/nothing-here', 404, 'NOT_FOUND'],
    ])('should translate %s into %i %s', async (path, status, code) => {
      const response = await server().get(path).expect(status);

      expect(response.body).toMatchObject({ error: { code } });
      expect(response.text).not.toContain('internal wording');
    });

    it.each([
      ['/api/samples/gateway', 502],
      ['/api/samples/upstream', 500],
    ])('should log %s and answer %i without its cause', async (path, status) => {
      const response = await server().get(path).expect(status);

      expect(response.body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
      expect(response.text).not.toContain('internal wording');
      expect(test.logs.join()).toContain('Unhandled error');
    });

    it('should reject a malformed body', async () => {
      const response = await server()
        .post('/api/samples')
        .set('Content-Type', 'application/json')
        .send('{"name":')
        .expect(400);

      expect(response.body).toMatchObject({ error: { code: 'BAD_REQUEST' } });
    });

    it('should reject a body that is too large', async () => {
      const response = await server()
        .post('/api/samples')
        .send({ name: 'a'.repeat(200_000) })
        .expect(413);

      expect(response.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
    });

    it('should hide the cause of an unexpected error', async () => {
      const response = await server().get('/api/samples/broken').expect(500);

      expect(response.body).toEqual({
        error: { code: 'INTERNAL_ERROR', message: 'Algo ha fallado. Inténtalo de nuevo.' },
      });
    });
  });

  describe('security headers', () => {
    it('should forbid framing, sniffing and loading content', async () => {
      const response = await server().get('/api/samples');

      expect(response.headers['content-security-policy']).toBe(
        "default-src 'none';frame-ancestors 'none'",
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers['strict-transport-security']).toContain('max-age=');
      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('should allow only the configured origins', async () => {
      const allowed = await server().get('/api/samples').set('Origin', 'http://localhost:3100');
      const other = await server().get('/api/samples').set('Origin', 'https://evil.example');

      expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3100');
      expect(other.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('logs', () => {
    it('should record each request as JSON without headers or query string', async () => {
      await server()
        .get('/api/samples?email=query@example.org')
        .set('Authorization', 'Bearer secret-value')
        .set('Cookie', 'session=secret-value');

      const entries = test.logs.map((line) => JSON.parse(line) as Record<string, unknown>);
      const completed = entries.find((entry) => entry.msg === 'request completed');

      expect(completed?.req).toEqual({
        id: expect.any(String) as string,
        method: 'GET',
        path: '/api/samples',
      });
      expect(completed?.res).toEqual({ statusCode: 200 });
      expect(test.logs.join()).not.toMatch(/secret-value|query@example\.org|127\.0\.0\.1/);
    });

    it('should redact personal data passed to the logger', async () => {
      await server().get('/api/samples');

      const output = test.logs.join();
      expect(output).toContain('[redacted]');
      expect(output).toContain('Listing for [email]');
      expect(output).not.toMatch(/ana@example\.org|612345678|40\.4167/);
    });

    it('should log an unexpected error without the data it carries', async () => {
      await server().get('/api/samples/broken');

      const output = test.logs.join();
      expect(output).toContain('Unhandled error');
      expect(output).toContain('Duplicate key [email]');
      expect(output).not.toMatch(/ana@example\.org|612345678/);
    });
  });

  describe('shutdown', () => {
    it('should listen for termination signals', () => {
      expect(process.listenerCount('SIGTERM')).toBeGreaterThan(0);
    });
  });
});
