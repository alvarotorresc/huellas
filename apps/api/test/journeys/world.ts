// The whole application, with nothing replaced: a database of its own, email
// written to a folder, photos on disk and the real captcha. People act only
// through the routes, and read their email from the folder.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { solveChallenge } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import sharp from 'sharp';
import request from 'supertest';
import { vi } from 'vitest';
import { ClockScheduler } from '../../src/clocks/clock-scheduler.js';
import { createIsolatedDatabase } from '../../src/crypto/testing/isolated-database.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { NotificationKey } from '../../src/generated/prisma/client.js';
import { NotificationDispatcher } from '../../src/notifications/dispatcher.js';
import { createTestApp } from '../app.js';
import type { TestApp } from '../app.js';

export const HOUR_MS = 60 * 60 * 1000;
export const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS).toISOString();
export const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

export const dataOf = <T>(response: { body: unknown }) => (response.body as { data: T }).data;
export const errorOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string; details?: unknown } }).error;

/** A real image, as a phone would send it. */
export function picture(width = 900): Promise<Buffer> {
  const background = { r: randomInt(256), g: randomInt(256), b: randomInt(256) };
  return sharp({ create: { width, height: 600, channels: 3, background } })
    .jpeg()
    .toBuffer();
}

export interface Mail {
  key: NotificationKey;
  /** The name of whoever it reached. */
  to: string;
  subject: string;
  text: string;
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** Somebody with an address of their own, so that limits do not mix. */
export class Person {
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  private token: string | undefined;

  constructor(
    private readonly world: World,
    readonly name: string,
    readonly email: string,
  ) {}

  send(method: Method, path: string) {
    const test = request(this.world.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('X-Forwarded-For', this.ip);
    return this.token ? test.auth(this.token, { type: 'bearer' }) : test;
  }

  get = (path: string) => this.send('get', path);
  post = (path: string) => this.send('post', path);
  patch = (path: string) => this.send('patch', path);
  put = (path: string) => this.send('put', path);
  delete = (path: string) => this.send('delete', path);

  /** Creates the account: asks for a code, reads it in the email and types it. */
  async signUp(): Promise<this> {
    const asked = await this.post('/auth/code').send({ email: this.email }).expect(202);
    const { requestId } = dataOf<{ requestId?: string }>(asked);
    const verified = await this.post('/auth/code/verify')
      .send({
        email: this.email,
        code: codeIn(await this.world.deliver()),
        requestId,
        platform: 'ANDROID',
        timeZone: 'Europe/Madrid',
      })
      .expect(200);
    this.token = dataOf<{ token: string }>(verified).token;
    return this;
  }

  async solvedCaptcha(): Promise<string> {
    const challenge = dataOf<Challenge>(await this.get('/captcha/challenge').expect(200));
    const solution = await solveChallenge({ challenge, deriveKey });
    return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
  }

  /** `POST /sightings` as a browser sends it, with a captcha unless signed in. */
  async report(data: object, photo?: Buffer) {
    const captcha = this.token ? undefined : await this.solvedCaptcha();
    const test = this.post('/sightings')
      .set('Idempotency-Key', randomUUID())
      .field('data', JSON.stringify({ captcha, ...data }));
    return photo ? test.attach('photo', photo, 'photo.jpg') : test;
  }
}

export function codeIn(mails: Mail[]): string {
  const code = mails.map((mail) => /\b\d{6}\b/.exec(mail.text)?.[0]).find(Boolean);
  if (!code) throw new Error('No email with a code');
  return code;
}

/** Who got what, to compare a step with everything it sent. */
export const summary = (mails: Mail[]) => mails.map(({ key, to }) => `${key} → ${to}`).sort();

export interface World extends TestApp {
  prisma: PrismaService;
  photoFolder: string;
  person(name: string): Person;
  /** Sends what is due at `at`, and returns the email that had not been read. */
  deliver(at?: Date): Promise<Mail[]>;
  /**
   * Email that did not go through the outbox and has been seen by `deliver`, such
   * as what the clocks tell the administrator.
   */
  directMails: Omit<Mail, 'key'>[];
  /** Messages still waiting to be sent. */
  waiting(): Promise<string[]>;
  /** One round of the clocks, as if it were `at`. */
  runClocks(at: Date): Promise<void>;
  close(): Promise<void>;
}

export async function createWorld(
  name: string,
  /** What stands in for something outside the application, such as the size of a disk. */
  overrides: [symbol, unknown][] = [],
): Promise<World> {
  const database = await createIsolatedDatabase(`journey_${name}`);
  const folder = await mkdtemp(join(tmpdir(), 'journey-'));
  const mailFolder = join(folder, 'mail');
  const photoFolder = join(folder, 'photos');

  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  vi.stubEnv('PHOTO_DIR', photoFolder);
  vi.stubEnv('MEDIA_URL_SECRET', randomBytes(32).toString('base64url'));
  vi.stubEnv('MAIL_TRANSPORT', 'sink');
  vi.stubEnv('MAIL_SINK_DIR', mailFolder);
  // Keys of this run only, whatever the machine has configured.
  vi.stubEnv('CONTACT_KEYS_FILE', '');
  const test = await createTestApp({ env: { DATABASE_URL: database.url }, overrides });
  await test.app.listen(0);
  vi.unstubAllEnvs();

  const prisma = test.app.get(PrismaService);
  const names = new Map<string, string>();
  const read = new Set<string>();
  const directMails: Omit<Mail, 'key'>[] = [];

  const world: World = {
    ...test,
    prisma,
    photoFolder,
    directMails,

    person(who) {
      const email = `${who}.${randomUUID()}@example.test`;
      names.set(email, who);
      return new Person(world, who, email);
    },

    async deliver(at = new Date()) {
      await test.app.get(NotificationDispatcher).dispatchDue(at);
      const files = (await readdir(mailFolder).catch(() => [])).filter((file) => !read.has(file));
      const mails: Mail[] = [];
      for (const file of files.sort()) {
        read.add(file);
        const { to, subject, text } = parseMail(await readFile(join(mailFolder, file), 'utf8'));
        const id = file.slice(file.indexOf('-') + 1, -'.eml'.length);
        const mail = { to: names.get(to) ?? to, subject, text };
        const row = await prisma.notification.findUnique({ where: { id } });
        if (row) mails.push({ key: row.key, ...mail });
        else directMails.push(mail);
      }
      return mails;
    },

    async waiting() {
      const rows = await prisma.notification.findMany({ where: { status: 'PENDING' } });
      return rows.map((row) => row.key).sort();
    },

    async runClocks(at) {
      const rounds = await test.app.get(ClockScheduler).runAll(at);
      const failed = rounds.filter(({ outcome }) => outcome !== 'ran');
      if (failed.length > 0) throw new Error(`Clocks did not run: ${JSON.stringify(failed)}`);
    },

    async close() {
      await test.app.close();
      await database.drop();
      await rm(folder, { recursive: true, force: true });
    },
  };
  return world;
}

function decode(body: string, encoding: string): string {
  if (encoding === 'base64') return Buffer.from(body, 'base64').toString('utf8');
  if (encoding !== 'quoted-printable') return body;
  const bytes = body
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, 'latin1').toString('utf8');
}

/** Just enough of an `.eml` file: the address, the subject and the plain text. */
export function parseMail(raw: string) {
  const header = (from: string, name: string) =>
    new RegExp(`^${name}: (.*(?:\\r?\\n[ \\t].*)*)`, 'im').exec(from)?.[1] ?? '';
  const subject = header(raw, 'Subject')
    .replace(/\?=\r?\n[ \t]+=\?/g, '?==?')
    .replace(/=\?UTF-8\?([BQ])\?(.*?)\?=/gi, (_, kind: string, text: string) =>
      kind.toUpperCase() === 'B'
        ? decode(text, 'base64')
        : decode(text.replaceAll('_', ' '), 'quoted-printable'),
    );
  // A line cut by the encoding ends in `=`: what follows is no boundary, even if a
  // token happens to go on with two dashes.
  const part =
    raw.split(/(?<!=\r?)\r?\n--/).find((piece) => /Content-Type: text\/plain/i.test(piece)) ?? raw;
  const body = part.slice(part.search(/\r?\n\r?\n/)).trim();
  return {
    to: header(raw, 'To').trim(),
    subject,
    text: decode(body, header(part, 'Content-Transfer-Encoding').trim().toLowerCase()),
  };
}
