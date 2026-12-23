import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@huellas/shared';
import { z } from 'zod';

const sender = { name: appConfig.displayName };

export type MailConfig =
  | { transport: 'brevo'; apiKey: string; sender: { email: string; name: string } }
  | { transport: 'sink'; directory?: string; sender: { email: string; name: string } };

const source = z.object({
  MAIL_TRANSPORT: z.enum(['sink', 'brevo']).optional(),
  MAIL_FROM: z.email().optional(),
  MAIL_SINK_DIR: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
});

/**
 * Only production reaches the internet, and there the provider has to be chosen on
 * purpose. Development writes files and tests keep the messages in memory.
 */
export function parseMailConfig(
  environment: Record<string, string | undefined>,
  nodeEnv: 'development' | 'test' | 'production',
): MailConfig {
  // An empty variable is an unset one.
  const set = Object.fromEntries(Object.entries(environment).filter(([, value]) => value));
  const result = source.safeParse(set);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  const { MAIL_TRANSPORT, MAIL_FROM, MAIL_SINK_DIR, BREVO_API_KEY } = result.data;
  const from = { ...sender, email: MAIL_FROM ?? `no-reply@${appConfig.domain}` };

  if (nodeEnv === 'production' && !MAIL_TRANSPORT) {
    throw new Error('MAIL_TRANSPORT is required in production');
  }
  if (MAIL_TRANSPORT === 'brevo') {
    if (nodeEnv !== 'production') throw new Error('Only production may send real email');
    if (!BREVO_API_KEY || !MAIL_FROM) {
      throw new Error('BREVO_API_KEY and MAIL_FROM are required to send with Brevo');
    }
    return { transport: 'brevo', apiKey: BREVO_API_KEY, sender: from };
  }
  if (nodeEnv === 'production' && !MAIL_SINK_DIR) {
    // The default is a predictable folder that any local user can read.
    throw new Error('MAIL_SINK_DIR is required to keep the emails on disk in production');
  }
  const directory =
    MAIL_SINK_DIR ??
    (nodeEnv === 'test' ? undefined : join(tmpdir(), `${appConfig.applicationId}-mail`));
  return { transport: 'sink', directory, sender: from };
}
