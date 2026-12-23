import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp } from './app.js';

describe('GET /health', () => {
  it('should report the database as up when PostGIS answers', async () => {
    const { app } = await createTestApp();

    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.body).toEqual({ data: { status: 'ok', database: 'up' } });
    await app.close();
  });

  it('should answer 503 without leaking the connection when the database is down', async () => {
    const { app, logs } = await createTestApp({
      env: { DATABASE_URL: 'postgresql://huellas:pw@127.0.0.1:1/huellas' },
    });

    const response = await request(app.getHttpServer()).get('/health').expect(503);

    expect(response.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'El servicio no está disponible ahora mismo.',
        details: { database: 'down' },
      },
    });
    expect(logs.join()).toContain('Database check failed');
    expect(logs.join()).not.toContain('huellas:pw');
    await app.close();
  });

  it('should close the database connections on shutdown', async () => {
    const { app } = await createTestApp();
    const disconnect = vi.spyOn(app.get(PrismaService), '$disconnect');

    await app.close();

    expect(disconnect).toHaveBeenCalledOnce();
  });
});
