// The packaged pages have no server to hand out a nonce, but what is inside them
// is known: each script written in a page is allowed by its hash, and no other.
import { createHash } from 'node:crypto';

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;
const SCRIPT_SRC =
  /(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src &#x27;self&#x27;) &#x27;unsafe-inline&#x27;/;

export function allowOnlyItsScripts(html: string): string {
  if (!SCRIPT_SRC.test(html)) throw new Error('The page has no policy for its scripts');
  const hashes = new Set(
    Array.from(
      html.matchAll(INLINE_SCRIPT),
      ([, script]) => `&#x27;sha256-${createHash('sha256').update(script!).digest('base64')}&#x27;`,
    ),
  );
  return html.replace(SCRIPT_SRC, (_, before: string) => [before, ...hashes].join(' '));
}
