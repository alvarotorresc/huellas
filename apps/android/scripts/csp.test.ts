import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { allowOnlyItsScripts } from './csp.ts';

const policy =
  '<meta http-equiv="Content-Security-Policy" content="default-src &#x27;self&#x27;; script-src &#x27;self&#x27; &#x27;unsafe-inline&#x27;; style-src &#x27;self&#x27; &#x27;unsafe-inline&#x27;"/>';
const hash = (script: string) =>
  `&#x27;sha256-${createHash('sha256').update(script).digest('base64')}&#x27;`;

describe('the policy of a packaged page', () => {
  it('should allow each script written in it by its hash, and no other', () => {
    const page = `<head>${policy}</head><script>a()</script><script id="x">b()</script><script>a()</script><script src="/app.js"></script>`;

    const hardened = allowOnlyItsScripts(page);

    expect(hardened).toContain(
      `script-src &#x27;self&#x27; ${hash('a()')} ${hash('b()')}; style-src &#x27;self&#x27; &#x27;unsafe-inline&#x27;`,
    );
    expect(hardened).toContain('<script>a()</script><script id="x">b()</script>');
  });

  it('should stop a page without a policy from being packaged', () => {
    expect(() => allowOnlyItsScripts('<script>a()</script>')).toThrow();
  });
});
