import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@huellas/shared';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { parseMailConfig } from './mail.config.js';
import { SinkMailer } from './sink.mailer.js';
import { escapeHtml, renderEmail } from './template.js';

const directory = mkdtempSync(join(tmpdir(), 'mail-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const sender = { email: 'no-reply@example.org', name: appConfig.displayName };
const email = {
  id: 'message-1',
  to: ['ana@example.test'],
  subject: 'Han visto a Toby',
  text: 'Míralo.',
  html: '<p>Míralo.</p>',
};

describe('SinkMailer', () => {
  it('should write a message file that only its owner reads', async () => {
    const onWrite = vi.fn();
    const folder = join(directory, 'out');

    await new SinkMailer({ sender, directory: folder, onWrite }).send(email);

    const [name] = readdirSync(folder);
    const path = join(folder, name!);
    expect(name).toMatch(/message-1\.eml$/);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, 'utf8')).toContain('To: ana@example.test');
    expect(onWrite).toHaveBeenCalledExactlyOnceWith(path);
  });

  it('should keep messages in memory when there is no folder', async () => {
    const mailer = new SinkMailer({ sender });

    await mailer.send(email);

    expect(mailer.sent).toEqual([email]);
  });
});

describe('parseMailConfig', () => {
  const brevo = {
    MAIL_TRANSPORT: 'brevo',
    BREVO_API_KEY: 'test-key',
    MAIL_FROM: 'hola@example.org',
  };

  it('should send with Brevo only when production asks for it', () => {
    expect(parseMailConfig(brevo, 'production')).toEqual({
      transport: 'brevo',
      apiKey: 'test-key',
      sender: { email: 'hola@example.org', name: appConfig.displayName },
    });
    for (const nodeEnv of ['development', 'test'] as const) {
      expect(() => parseMailConfig(brevo, nodeEnv)).toThrow('Only production');
    }
  });

  it.each([
    ['no transport', {}, 'MAIL_TRANSPORT'],
    ['no key', { ...brevo, BREVO_API_KEY: '' }, 'BREVO_API_KEY'],
    ['no sender', { ...brevo, MAIL_FROM: undefined }, 'MAIL_FROM'],
    ['an unknown transport', { MAIL_TRANSPORT: 'pigeon' }, 'MAIL_TRANSPORT'],
    ['a sender that is no address', { ...brevo, MAIL_FROM: 'us' }, 'MAIL_FROM'],
  ])('should not start in production with %s', (_case, source, message) => {
    expect(() => parseMailConfig(source, 'production')).toThrow(message);
  });

  it('should keep development and test messages on the machine', () => {
    expect(parseMailConfig({}, 'development')).toMatchObject({
      transport: 'sink',
      directory: expect.stringContaining('-mail') as string,
      sender: { email: `no-reply@${appConfig.domain}` },
    });
    expect(parseMailConfig({}, 'test')).toMatchObject({ directory: undefined });
    expect(parseMailConfig({ MAIL_SINK_DIR: '/x' }, 'test')).toMatchObject({ directory: '/x' });
    expect(() => parseMailConfig({ MAIL_TRANSPORT: 'sink' }, 'production')).toThrow(
      'MAIL_SINK_DIR is required',
    );
    const source = { MAIL_TRANSPORT: 'sink', MAIL_SINK_DIR: '/srv/mail' };
    expect(parseMailConfig(source, 'production')).toMatchObject({
      transport: 'sink',
    });
  });
});

describe('renderEmail', () => {
  const parts = {
    title: 'Aviso de {brand}',
    body: '{name} está en «{shelter}» & aquí.',
    footer: 'Te escribe {brand}.',
    values: { brand: 'Marca', name: 'toby', shelter: 'Refugio' },
  };

  it('should fill the texts and put the link after the body', () => {
    const content = renderEmail({
      ...parts,
      link: { url: 'https://example.org/n/1?a=1&b=2', label: 'Ábrelo' },
    });

    expect(content.subject).toBe('Aviso de Marca');
    expect(content.text).toBe(
      'Toby está en «Refugio» & aquí.\n\nÁbrelo: https://example.org/n/1?a=1&b=2\n\nTe escribe Marca.',
    );
    expect(content.html).toContain('<p>Toby está en «Refugio» &amp; aquí.</p>');
    expect(content.html).toContain('<a href="https://example.org/n/1?a=1&amp;b=2">Ábrelo</a>');
  });

  it('should put the link where the text asks for it', () => {
    const content = renderEmail({
      ...parts,
      body: 'Entra: {link}',
      link: { url: 'https://example.org/e#x', label: 'Ábrelo' },
    });

    expect(content.text).toContain('Entra: https://example.org/e#x');
    expect(content.text).not.toContain('Ábrelo');
    expect(content.html).toContain(
      '<p>Entra: <a href="https://example.org/e#x">https://example.org/e#x</a></p>',
    );
    expect(() => renderEmail({ ...parts, body: '{link}' })).toThrow('needs a link');
  });

  it('should escape whatever people typed', () => {
    const content = renderEmail({
      ...parts,
      title: '{name}',
      values: {
        ...parts.values,
        name: '<img src=x onerror="alert(1)">\r\nBcc: otro@example.test',
        shelter: '{brand} {link}',
      },
    });

    expect(content.html).not.toContain('<img');
    expect(content.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    // Not expanded a second time.
    expect(content.html).toContain('«{brand} {link}»');
    expect(content.subject).not.toMatch(/[\r\n]/);
    expect(content.text.split('\n\n')).toHaveLength(2);
  });

  it('should cut a value that is far too long', () => {
    const content = renderEmail({
      ...parts,
      values: { ...parts.values, name: 'a'.repeat(10_000) },
    });

    expect(content.text.length).toBeLessThan(700);
  });

  it('should escape every special character', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
