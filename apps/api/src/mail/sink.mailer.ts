import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';
import type { Email, Mailer } from './mailer.js';

/**
 * Keeps every message on this machine instead of sending it: as `.eml` files in a
 * folder, which any mail client opens, or in memory when there is no folder.
 */
export class SinkMailer implements Mailer {
  readonly sent: Email[] = [];
  private readonly builder = createTransport({ streamTransport: true, buffer: true });

  constructor(
    private readonly options: {
      sender: { email: string; name: string };
      directory?: string;
      onWrite?: (path: string) => void;
    },
  ) {}

  async send(email: Email): Promise<void> {
    const { directory, sender, onWrite } = this.options;
    if (!directory) {
      this.sent.push(email);
      return;
    }
    const { message } = await this.builder.sendMail({
      from: { address: sender.email, name: sender.name },
      to: email.to,
      replyTo: email.replyTo,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const path = join(directory, `${Date.now()}-${email.id}.eml`);
    // The messages hold codes and addresses.
    await writeFile(path, message, { mode: 0o600 });
    onWrite?.(path);
  }
}
