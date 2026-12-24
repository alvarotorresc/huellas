import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENV } from '../config/env.js';
import { BrevoMailer } from './brevo.mailer.js';
import { MailModule } from './mail.module.js';
import { MAILER } from './mailer.js';
import type { Mailer } from './mailer.js';
import { SinkMailer } from './sink.mailer.js';

const directory = mkdtempSync(join(tmpdir(), 'mail-module-'));
afterEach(() => vi.unstubAllEnvs());

async function load(nodeEnv: string) {
  @Global()
  @Module({ providers: [{ provide: ENV, useValue: { NODE_ENV: nodeEnv } }], exports: [ENV] })
  class Environment {}
  const module = await Test.createTestingModule({ imports: [Environment, MailModule] }).compile();
  return module.get<Mailer>(MAILER, { strict: false });
}

describe('MailModule', () => {
  it('should write files on a development machine', async () => {
    vi.stubEnv('MAIL_SINK_DIR', directory);

    const mailer = await load('development');
    await mailer.send({ id: '1', to: ['a@example.test'], subject: 's', text: 't', html: 'h' });

    expect(mailer).toBeInstanceOf(SinkMailer);
    expect(readdirSync(directory)).toHaveLength(1);
    rmSync(directory, { recursive: true, force: true });
  });

  it('should use Brevo in production when it is chosen', async () => {
    vi.stubEnv('MAIL_TRANSPORT', 'brevo');
    vi.stubEnv('BREVO_API_KEY', 'test-key');
    vi.stubEnv('MAIL_FROM', 'hola@example.org');

    expect(await load('production')).toBeInstanceOf(BrevoMailer);
  });
});
