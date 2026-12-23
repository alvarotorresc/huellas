import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BrevoMailer } from './brevo.mailer.js';
import { MailError } from './mailer.js';
import type { Email } from './mailer.js';

interface Received {
  method?: string;
  path?: string;
  headers: IncomingHttpHeaders;
  body: unknown;
}

let server: Server;
let baseUrl: string;
let received: Received[] = [];
let answer: (response: ServerResponse) => void;

const reply =
  (status: number, body: unknown = {}) =>
  (response: ServerResponse) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(typeof body === 'string' ? body : JSON.stringify(body));
  };

beforeAll(async () => {
  server = createServer((request, response) => {
    void text(request).then((body) => {
      const { method, url: path, headers } = request;
      received.push({ method, path, headers, body: JSON.parse(body || 'null') as unknown });
      answer(response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  received = [];
  answer = reply(201, { messageId: '<1@relay>' });
});

const email: Email = {
  id: '0192f3a1-7b1c-7abc-8def-123456789012',
  to: ['ana@example.test', 'bea@example.test'],
  subject: 'Asunto',
  text: 'Texto',
  html: '<p>Texto</p>',
};
const options = { apiKey: 'test-key', sender: { email: 'no-reply@example.org', name: 'Marca' } };
const mailer = () => new BrevoMailer({ ...options, baseUrl });

const failure = async (send: Promise<void>) => {
  const error = await send.then(
    () => undefined,
    (thrown: unknown) => thrown as MailError,
  );
  expect(error).toBeInstanceOf(MailError);
  expect(error!.message).not.toContain('@');
  expect(error!.message).not.toContain('test-key');
  return error!;
};

describe('BrevoMailer', () => {
  it('should post the message with its key and identifier', async () => {
    await mailer().send({ ...email, replyTo: 'carlos@example.test' });

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      method: 'POST',
      path: '/v3/smtp/email',
      headers: { 'api-key': 'test-key', 'content-type': 'application/json' },
    });
    expect(received[0]!.body).toEqual({
      sender: options.sender,
      to: [{ email: 'ana@example.test' }, { email: 'bea@example.test' }],
      replyTo: { email: 'carlos@example.test' },
      subject: 'Asunto',
      textContent: 'Texto',
      htmlContent: '<p>Texto</p>',
      headers: { idempotencyKey: email.id },
    });
  });

  it.each(['duplicate_parameter', 'duplicate_request'])(
    'should count %s as sent by an earlier attempt',
    async (code) => {
      answer = reply(400, { code, message: 'already processed' });

      await expect(mailer().send(email)).resolves.toBeUndefined();
    },
  );

  it.each([
    [400, 'invalid_parameter', false],
    [404, 'document_not_found', false],
    [401, 'unauthorized', true],
    [402, 'not_enough_credits', true],
    [403, 'permission_denied', true],
    [429, 'too_many_requests', true],
    [500, 'internal', true],
    [503, 'unavailable', true],
  ])('should report %i %s, retryable: %s', async (status, code, retryable) => {
    answer = reply(status, { code, message: 'ana@example.test is wrong' });

    const error = await failure(mailer().send(email));

    expect(error.retryable).toBe(retryable);
    expect(error.message).toBe(`The mail provider answered ${status} ${code}`);
  });

  it.each(['not json', { code: 'ana@example.test' }, { code: 7 }])(
    'should not repeat whatever else the provider says: %j',
    async (body) => {
      answer = reply(500, body);

      const error = await failure(mailer().send(email));

      expect(error.message).toBe('The mail provider answered 500 unknown');
    },
  );

  it('should not follow a redirect with the key', async () => {
    answer = (response) => {
      response.writeHead(307, { location: `${baseUrl}/elsewhere` });
      response.end();
    };

    const error = await failure(mailer().send(email));

    expect(error.retryable).toBe(true);
    expect(received).toHaveLength(1);
  });

  it('should give up waiting for a silent provider', async () => {
    answer = () => {};
    const impatient = new BrevoMailer({ ...options, baseUrl, timeoutMs: 100 });

    expect((await failure(impatient.send(email))).retryable).toBe(true);
  });

  it('should be retryable when nothing listens', async () => {
    const nowhere = new BrevoMailer({ ...options, baseUrl: 'http://127.0.0.1:1' });

    expect((await failure(nowhere.send(email))).retryable).toBe(true);
  });
});
