import { latLng, publicText } from '@huellas/shared';
import { Body, Controller, Get, Post } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { CurrentUser, SignedIn } from './session.js';
import type { SessionUser } from './ports/session.port.js';
import { fakeSessions, TEST_USER_HEADER } from './testing/fake-sessions.js';
import { Page } from './page.js';
import { Respond, RespondPage, ZodPipe } from './validation.js';

const note = z.strictObject({ text: publicText(50), at: latLng.optional() });

@Controller('notes')
class NotesController {
  @Post()
  @Respond(note)
  create(@Body(new ZodPipe(note)) body: z.output<typeof note>): z.output<typeof note> {
    return body;
  }

  @Get('leak')
  @Respond(note)
  leak(): unknown {
    return { text: 'fine', ownerPhone: '612345678' };
  }

  @Get('pages')
  @RespondPage(note)
  pages(): Page<unknown> {
    return new Page([{ text: 'one' }], 'next');
  }

  @Get('leaky-page')
  @RespondPage(note)
  leakyPage(): Page<unknown> {
    return new Page([{ text: 'fine', ownerPhone: '612345678' }], null);
  }

  @Get('mine')
  @SignedIn()
  mine(@CurrentUser() user: SessionUser): { userId: string } {
    return { userId: user.userId };
  }
}

describe('shared schemas and sessions', () => {
  let test: TestApp;
  let signedIn: TestApp;
  const server = (app: TestApp = test) => request(app.app.getHttpServer());

  beforeAll(async () => {
    test = await createTestApp({ controllers: [NotesController] });
    signedIn = await createTestApp({ ...fakeSessions, controllers: [NotesController] });
  });
  afterAll(async () => {
    await test.app.close();
    await signedIn.app.close();
  });

  describe('inputs', () => {
    it('should pass the value as the schema reads it', async () => {
      const response = await server()
        .post('/api/notes')
        .send({ text: '  Collar rojo ' })
        .expect(201);

      expect(response.body).toEqual({ data: { text: 'Collar rojo' } });
    });

    it('should name each wrong or unknown field', async () => {
      const response = await server()
        .post('/api/notes')
        .send({ text: 3, at: { lat: 100, lng: 0 }, extra: true })
        .expect(400);

      expect(response.body).toMatchObject({
        error: {
          code: 'VALIDATION_ERROR',
          details: [
            { field: 'text', code: 'invalid_type' },
            { field: 'at.lat', code: 'too_big' },
            { field: 'extra', code: 'unrecognized_keys' },
          ],
        },
      });
    });

    it('should answer with the precise code that a rule asks for', async () => {
      const response = await server()
        .post('/api/notes')
        .send({ text: 'Llama al 612 345 678' })
        .expect(400);

      expect(response.body).toEqual({
        error: {
          code: 'CONTACT_IN_TEXT',
          message: expect.stringContaining('Pon el contacto en su campo') as string,
          details: [{ field: 'text', code: 'CONTACT_IN_TEXT' }],
        },
      });
    });
  });

  describe('outputs', () => {
    it('should fail instead of sending a field the schema does not have', async () => {
      const response = await server().get('/api/notes/leak').expect(500);

      expect(response.text).not.toContain('612345678');
    });
  });

  describe('pages', () => {
    it('should answer the items as data and the cursor as meta', async () => {
      const response = await server().get('/api/notes/pages').expect(200);

      expect(response.body).toEqual({
        data: [{ text: 'one' }],
        meta: { nextCursor: 'next', hasMore: true },
      });
    });

    it('should fail instead of sending a field the schema does not have', async () => {
      const response = await server().get('/api/notes/leaky-page').expect(500);

      expect(JSON.stringify(response.body)).not.toContain('612345678');
    });
  });

  describe('sessions', () => {
    it('should not take the word of a request for who it is', async () => {
      await server().get('/api/notes/mine').set(TEST_USER_HEADER, 'ana').expect(401);
    });

    it('should refuse a request without a session', async () => {
      const response = await server(signedIn).get('/api/notes/mine').expect(401);

      expect(response.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    });

    it('should hand the route the signed-in user', async () => {
      const response = await server(signedIn)
        .get('/api/notes/mine')
        .set(TEST_USER_HEADER, 'ana')
        .expect(200);

      expect(response.body).toEqual({ data: { userId: 'ana' } });
    });
  });
});
