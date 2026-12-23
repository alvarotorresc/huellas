import 'reflect-metadata';
import type { DynamicModule, Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { parseEnv } from '../src/config/env.js';
import { configureApp } from '../src/create-app.js';

export interface TestApp {
  app: NestExpressApplication;
  /** Log lines written so far. */
  logs: string[];
}

// nestjs-pino keeps the first logger it builds for the whole process, so every
// application of a test file writes to the same place.
const logs: string[] = [];
const sink = { write: (line: string) => logs.push(line) };

export async function createTestApp(
  options: { controllers?: Type[]; imports?: DynamicModule[]; env?: Record<string, string> } = {},
): Promise<TestApp> {
  const env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://huellas_app@localhost:5439/huellas',
    CORS_ORIGINS: 'http://localhost:3100',
    ...options.env,
  });
  logs.length = 0;

  const module = await Test.createTestingModule({
    imports: [AppModule.forRoot(env, sink), ...(options.imports ?? [])],
    controllers: options.controllers ?? [],
  }).compile();

  const app = module.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app, env);
  await app.init();

  return { app, logs };
}
