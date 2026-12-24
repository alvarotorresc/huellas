// The sounds of the web, and the vibration patterns of the design on the motor of
// the phone, which follows its haptic settings.
import { HAPTIC_PATTERNS, webFeedback } from '../platform/feedback';
import type { Feedback, HapticName } from '../platform/feedback';
import type { ShellPlugin } from './plugins';

const NEWS: HapticName[] = ['sighting', 'held'];

export function nativeFeedback(shell: ShellPlugin): Feedback {
  return {
    ...webFeedback(),
    vibrate(name) {
      void shell
        .vibrate({ pattern: HAPTIC_PATTERNS[name], news: NEWS.includes(name) })
        .catch(() => undefined);
    },
  };
}
