// What a WebView lacks and a browser has: the share sheet and printing. The pages
// call the standard functions and need not know where they run.
import type { SharePlugin } from '@capacitor/share';
import { inTime, PERSON } from './answer';
import type { ShellPlugin } from './plugins';

export function installShare(plugin: Pick<SharePlugin, 'share'>): void {
  if (typeof navigator.share === 'function') return;
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    async value({ title, text, url }: ShareData) {
      try {
        await inTime(() => plugin.share({ title, text, url }), PERSON);
      } catch (error) {
        // Closing the sheet is told the way browsers tell it.
        if (error instanceof Error && /cancel/i.test(error.message)) {
          throw new DOMException(error.message, 'AbortError');
        }
        throw error;
      }
    },
  });
}

export function installPrint(shell: ShellPlugin): void {
  window.print = () => void shell.print().catch(() => undefined);
}
