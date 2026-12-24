// A decision names what it was taken on. Whatever can be rewritten while somebody
// is reading it is answered with this, and refused if it no longer matches.
import { createHash } from 'node:crypto';

export const versionOf = (content: unknown): string =>
  createHash('sha256').update(JSON.stringify(content)).digest('base64url');
