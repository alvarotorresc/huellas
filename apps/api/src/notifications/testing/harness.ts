// The real outbox, composer and dispatcher on a database, with a mail and a push
// sender that only remember what they were given.
import type { PinoLogger } from 'nestjs-pino';
import { AesContactCrypto } from '../../crypto/aes-contact-crypto.js';
import { generateContactKeys } from '../../crypto/contact-keys.js';
import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Email, Mailer } from '../../mail/mailer.js';
import { Composer } from '../composer.js';
import { NotificationDispatcher } from '../dispatcher.js';
import { NotificationOutbox } from '../outbox.js';
import type { PushMessage, PushSender } from '../../common/ports/push-sender.port.js';
import { Recipients } from '../recipients.js';
import { NotificationTracking } from '../tracking.js';

export const WEB = 'https://web.example';

export class FakeMailer implements Mailer {
  readonly sent: Email[] = [];
  /** Runs before a message is taken; whatever it throws, the message is refused. */
  before: ((email: Email) => unknown) | undefined;

  async send(email: Email): Promise<void> {
    await this.before?.(email);
    this.sent.push(email);
  }
}

export class FakePush implements PushSender {
  readonly sent: (PushMessage & { userId: string })[] = [];
  before: (() => unknown) | undefined;
  delivers = true;

  async send(userId: string, message: PushMessage): Promise<boolean> {
    await this.before?.();
    if (this.delivers) this.sent.push({ userId, ...message });
    return this.delivers;
  }
}

export const crypto = new AesContactCrypto(generateContactKeys());

export function createNotifications(
  client: PrismaClient,
  { push, replyTo }: { push?: FakePush; replyTo?: string } = {},
) {
  const prisma = client as PrismaService;
  const logs: string[] = [];
  const write = (...entry: unknown[]) => logs.push(JSON.stringify(entry, errorText));
  const logger = { info: write, warn: write, error: write } as unknown as PinoLogger;
  const mailer = new FakeMailer();
  const recipients = new Recipients(crypto, push);
  const outbox = new NotificationOutbox(recipients, crypto);
  const challenges: ConstructorParameters<typeof Composer>[2] = {
    secretFor: ({ id, kind }) => (kind === 'LOGIN_LINK' ? `${id}.signature` : '123456'),
  };
  const composer = new Composer(WEB, 'http://localhost:3101', challenges, replyTo);
  const dispatcherFor = (env: Env['NODE_ENV']) =>
    new NotificationDispatcher(
      prisma,
      composer,
      recipients,
      logger,
      mailer,
      crypto,
      { NODE_ENV: env } as Env,
      push,
    );

  return {
    prisma: client,
    logs,
    mailer,
    outbox,
    composer,
    recipients,
    dispatcher: dispatcherFor('test'),
    dispatcherFor,
    tracking: new NotificationTracking(prisma),
  };
}

function errorText(_key: string, value: unknown): unknown {
  return value instanceof Error ? `${value.message} ${value.stack}` : value;
}
