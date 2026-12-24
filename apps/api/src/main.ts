import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { parseEnv } from './config/env.js';
import { assertProductionValues } from './config/production.js';
import { configureApp } from './create-app.js';

assertProductionValues(process.env);
const env = parseEnv(process.env);
const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
  bufferLogs: true,
});

configureApp(app, env);
await app.listen(env.API_PORT);
