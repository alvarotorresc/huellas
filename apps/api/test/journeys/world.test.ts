import { describe, expect, it } from 'vitest';
import { parseMail } from './world.js';

describe('parseMail', () => {
  it('should keep a token whole when its line is cut before two dashes', () => {
    const raw = [
      'To: ana@example.org',
      'Subject: Hello',
      'Content-Type: multipart/alternative; boundary="--_part"',
      '',
      '----_part',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Answer: https://example.org/e#c.first=',
      '--second',
      '----_part',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Hello</p>',
      '----_part--',
    ].join('\r\n');

    expect(parseMail(raw).text).toBe('Answer: https://example.org/e#c.first--second');
  });
});
