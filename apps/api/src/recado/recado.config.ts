// recado-server delivers push and email for several applications: it chooses the
// devices, retries and falls back to email. Optional: without it this application
// sends everything by itself.
import { RecadoClient } from 'recado-client';
import { z } from 'zod';

/** The client of the service, or `undefined` without one. */
export const RECADO = Symbol('Recado');

const settings = z.object({
  RECADO_URL: z.url({ protocol: /^https?$/ }),
  RECADO_API_KEY: z.string().min(1),
});

/** Long enough for a busy service, short enough for whoever waits for a code. */
const TIMEOUT_MS = 5000;

export function parseRecado(source: Record<string, string | undefined>): RecadoClient | undefined {
  // A key on its own is what is left behind when the service is turned off.
  if (!source.RECADO_URL) return undefined;
  const result = settings.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  const { RECADO_URL, RECADO_API_KEY } = result.data;
  return new RecadoClient({ url: RECADO_URL, apiKey: RECADO_API_KEY, timeoutMs: TIMEOUT_MS });
}
