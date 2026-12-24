import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@huellas/shared';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { parseMailConfig } from './mail.config.js';
import { SinkMailer } from './sink.mailer.js';
import { escapeHtml, renderEmail } from './template.js';
import type { EmailParts } from './template.js';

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
  const site = 'https://web.example';
  const parts: EmailParts = {
    subject: 'Aviso de {brand}',
    preview: 'Mira a {name}.',
    heading: '{name} está en «{shelter}»',
    paragraphs: ['{name} está & aquí.', '**Mira {name}.**'],
    reason: 'Te llega porque buscas a {name}.',
    values: { name: 'toby', shelter: 'Refugio' },
  };
  const whole: EmailParts = {
    ...parts,
    tag: { tone: 'seen', label: 'Visto' },
    banner: 'thanks',
    code: '482913',
    photos: [{ url: 'https://api.example/photo', alt: 'Foto de {name}', width: 300 }],
    button: { label: 'Ver a {name}', url: 'https://web.example/n/1?a=1&b=2' },
    facts: [['Correo', '{email}']],
    warning: 'No pagues.',
    notes: ['Una nota.', { url: 'https://web.example/e#a.1' }],
    link: { label: 'Ver la ficha', url: 'https://web.example/n/2' },
    role: 'shelters',
    values: { ...parts.values, email: 'ana@example.test' },
  };

  it('should lay out every part, in the HTML and in the text', () => {
    const content = renderEmail(whole, site);

    expect(content.subject).toBe(`Aviso de ${appConfig.displayName}`);
    expect(content.text).toBe(
      [
        'Toby está en «Refugio»',
        'Toby está & aquí.',
        'Mira toby.',
        '482913',
        'Correo: ana@example.test',
        'No pagues.',
        'Ver a toby:\nhttps://web.example/n/1?a=1&b=2',
        'Una nota.',
        'https://web.example/e#a.1',
        'Ver la ficha:\nhttps://web.example/n/2',
        `--\nTe llega porque buscas a toby.\n${appConfig.displayName} ayuda a que los perros y gatos perdidos vuelvan a casa. Es gratis.\nAyuda: ${site}/es/help\n`,
      ].join('\n\n'),
    );
    for (const piece of [
      '>Visto</td>',
      `src="${site}/email/logo.png"`,
      `srcset="${site}/email/logo-dark.png"`,
      `alt="${appConfig.displayName}"`,
      `src="${site}/email/banner-thanks.png"`,
      '>482913</span>',
      'src="https://api.example/photo" width="300" alt="Foto de toby"',
      'href="https://web.example/n/1?a=1&amp;b=2"',
      '<strong>Mira toby.</strong>',
      'Toby está &amp; aquí.',
      '>ana@example.test</span>',
      '>No pagues.</p>',
      '>Protectoras</td>',
      `href="${site}/es/privacy"`,
      'Si el botón no funciona',
    ]) {
      expect(content.html).toContain(piece);
    }
    // Right under the photo, before anything else.
    expect(content.html.indexOf('Ver a toby')).toBeLessThan(content.html.indexOf('>Correo</span>'));
  });

  it('should carry nothing that was not asked for', () => {
    const content = renderEmail(parts, site);

    expect(content.html).not.toMatch(/banner-|class="boton"|Si el botón|class="ancha cajita/);
    expect(content.text.split('\n\n')).toHaveLength(4);
  });

  it('should show several photos two to a line, with the button after them', () => {
    const photos = [1, 2, 3].map((n) => ({ url: `https://api.example/${n}`, alt: `Foto ${n}` }));
    const content = renderEmail({ ...whole, photos }, site);

    expect(content.html.match(/width="261"/g)).toHaveLength(3);
    expect(content.html.indexOf('api.example/3')).toBeLessThan(
      content.html.indexOf('class="boton"'),
    );
  });

  it('should write to somebody without offering to copy their address', () => {
    const url = 'mailto:ana%2Bx@example.test?subject=Sobre%20Toby';
    const content = renderEmail({ ...parts, button: { label: 'Responder', url } }, site);

    expect(content.html).toContain(`href="${url}"`);
    expect(content.html).not.toContain('Si el botón');
    expect(content.text).toContain('Responder:\nana+x@example.test\n');
  });

  it('should escape whatever people typed, wherever it goes', () => {
    const typed = '<img src=x onerror="alert(1)">\r\nBcc: otro@example.test';
    const content = renderEmail(
      {
        ...whole,
        subject: '{name}',
        facts: [['Correo', '{email}']],
        values: { name: typed, shelter: '{brand} **no** {link}', email: typed },
      },
      site,
    );

    expect(content.html).not.toContain('<img src=x');
    expect(content.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(content.html).toContain('alt="Foto de &lt;img');
    // Not expanded a second time, and no emphasis of theirs.
    expect(content.html).toContain('«{brand} **no** {link}»');
    expect(content.subject).not.toMatch(/[\r\n]/);
    expect(content.text).not.toContain('\nBcc:');
  });

  it('should cut a value that is far too long', () => {
    const content = renderEmail(
      { ...parts, values: { name: 'a'.repeat(10_000), shelter: '' } },
      site,
    );

    expect(content.text.length).toBeLessThan(5000);
  });

  it('should not send a text whose data is missing', () => {
    expect(() => renderEmail({ ...parts, values: {} }, site)).toThrow('Missing value');
  });

  it('should escape every special character', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
