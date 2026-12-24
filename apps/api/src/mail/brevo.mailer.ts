import { MailError } from './mailer.js';
import type { Email, Mailer } from './mailer.js';

export interface BrevoOptions {
  apiKey: string;
  sender: { email: string; name: string };
  baseUrl?: string;
  timeoutMs?: number;
}

const BASE_URL = 'https://api.brevo.com';
const TIMEOUT_MS = 8000;

/** The provider already has this message: an earlier attempt got through. */
const ALREADY_SENT = new Set(['duplicate_parameter', 'duplicate_request']);
/** Statuses that mean this very message is refused, however often it is sent. */
const REFUSED = new Set([400, 404, 413, 422]);

/** Transactional email through the HTTP API of Brevo. */
export class BrevoMailer implements Mailer {
  constructor(private readonly options: BrevoOptions) {}

  async send({ id, to, subject, text, html, replyTo }: Email): Promise<void> {
    const { apiKey, sender, baseUrl = BASE_URL, timeoutMs = TIMEOUT_MS } = this.options;
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/v3/smtp/email`, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender,
          to: to.map((email) => ({ email })),
          replyTo: replyTo ? { email: replyTo } : undefined,
          subject,
          textContent: text,
          htmlContent: html,
          headers: { idempotencyKey: id },
        }),
        // The key must not travel to wherever a redirect points.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new MailError('The mail provider cannot be reached', true);
    }

    if (response.ok) {
      await response.body?.cancel();
      return;
    }
    const code = await errorCode(response);
    if (response.status === 400 && ALREADY_SENT.has(code)) return;
    throw new MailError(
      `The mail provider answered ${response.status} ${code}`,
      !REFUSED.has(response.status),
    );
  }
}

// Only the code: the description may quote the address.
async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
  return typeof body?.code === 'string' && /^[a-z_]{1,40}$/.test(body.code) ? body.code : 'unknown';
}
