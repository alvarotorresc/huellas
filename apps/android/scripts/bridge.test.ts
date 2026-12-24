import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const capacitor = dirname(
  createRequire(import.meta.url).resolve('@capacitor/android/package.json'),
);

describe('the bridge of Capacitor', () => {
  // A call is answered from another thread, at times before the next line of this
  // one runs: on a new page, the answer went to the page that was gone.
  it('should note which page asked before handing the call over', () => {
    const source = readFileSync(
      join(capacitor, 'capacitor/src/main/java/com/getcapacitor/MessageHandler.java'),
      'utf8',
    );
    const noted = source.indexOf('javaScriptReplyProxy = replyProxy;');
    const handedOver = source.indexOf('postMessage(message.getData());');

    expect(noted).toBeGreaterThan(-1);
    expect(handedOver).toBeGreaterThan(noted);
  });
});
