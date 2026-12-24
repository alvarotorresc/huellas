import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ENV } from '../config/env.js';
import { defaultDevelopmentKeysFile } from './contact-keys.js';
import { CryptoModule } from './crypto.module.js';

const home = mkdtempSync(join(tmpdir(), 'home-'));
afterEach(() => vi.unstubAllEnvs());

async function load(nodeEnv: string) {
  @Global()
  @Module({ providers: [{ provide: ENV, useValue: { NODE_ENV: nodeEnv } }], exports: [ENV] })
  class Environment {}
  const module = await Test.createTestingModule({ imports: [Environment, CryptoModule] }).compile();
  return module.get<ContactCrypto>(CONTACT_CRYPTO);
}

describe('CryptoModule', () => {
  it('should create the keys of a development machine once', async () => {
    vi.stubEnv('HOME', home);
    vi.stubEnv('CONTACT_KEYS_FILE', '');

    const first = await load('development');
    const second = await load('development');

    const { data, keyVersion } = first.encrypt('612345678', 'table:row:column');
    expect(second.decrypt(data, keyVersion, 'table:row:column')).toBe('612345678');
    expect(statSync(defaultDevelopmentKeysFile()).mode & 0o777).toBe(0o400);
    rmSync(home, { recursive: true, force: true });
  });

  it('should not let the application start in production without keys', async () => {
    vi.stubEnv('CONTACT_KEYS_FILE', '');

    await expect(load('production')).rejects.toThrow('CONTACT_KEYS_FILE');
  });
});
