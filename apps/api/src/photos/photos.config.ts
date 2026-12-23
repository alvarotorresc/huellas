import { randomBytes } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@huellas/shared';
import { z } from 'zod';

export interface PhotosConfig {
  directory: string;
  urlSecret: string;
}

/** `PHOTO_DIR` and `MEDIA_URL_SECRET`, both mandatory in production. */
export function parsePhotosConfig(
  source: Record<string, string | undefined>,
  nodeEnv: 'development' | 'test' | 'production',
): PhotosConfig {
  const directory = z.string().min(1);
  const secret = z.string().min(32);
  if (nodeEnv === 'production') {
    const result = z.object({ PHOTO_DIR: directory, MEDIA_URL_SECRET: secret }).safeParse(source);
    if (!result.success) {
      throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
    }
    return { directory: result.data.PHOTO_DIR, urlSecret: result.data.MEDIA_URL_SECRET };
  }

  const local =
    nodeEnv === 'test'
      ? join(tmpdir(), `${appConfig.applicationId}-test-photos`)
      : join(homedir(), '.local', 'share', appConfig.applicationId, 'photos');
  return {
    directory: directory.default(local).parse(source.PHOTO_DIR || undefined),
    // Signed addresses last an hour, so a secret of this process is enough here.
    urlSecret: secret
      .default(() => randomBytes(32).toString('base64url'))
      .parse(source.MEDIA_URL_SECRET || undefined),
  };
}
