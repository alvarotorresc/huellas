import { hkdfSync, randomBytes } from 'node:crypto';

const MIN_LENGTH = 32;
let generated: string | undefined;

/**
 * A key for one purpose, derived from `APP_SECRET`. Outside production a missing
 * secret is replaced by a random one, so codes and limits reset on restart.
 */
export function appKey(purpose: string, source: NodeJS.ProcessEnv = process.env): Buffer {
  let secret = source.APP_SECRET;
  if (!secret || secret.length < MIN_LENGTH) {
    if (source.NODE_ENV === 'production') {
      throw new Error(`APP_SECRET needs at least ${MIN_LENGTH} characters`);
    }
    secret = generated ??= randomBytes(MIN_LENGTH).toString('base64');
  }
  return Buffer.from(hkdfSync('sha256', secret, '', purpose, 32));
}
