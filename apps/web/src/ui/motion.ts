// One door for every scripted animation, so that reduced motion is always honoured.

export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const EASE_SHEET = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const EASE_SPRING = 'cubic-bezier(0.34, 1.42, 0.5, 1)';

/** How long the fade that replaces any movement lasts. */
export const FADE_MS = 150;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    document.documentElement.dataset.motion === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface EnterOptions {
  duration?: number;
  easing?: string;
  delay?: number;
}

/**
 * Animates an element from `from` into the place it already has. With reduced
 * motion it only fades in.
 */
export function enter(
  element: Element | null,
  from: Keyframe,
  { duration = 250, easing = EASE_OUT, delay = 0 }: EnterOptions = {},
): void {
  if (!element?.animate) return;
  if (prefersReducedMotion()) {
    element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS });
    return;
  }
  // An empty last keyframe ends on the element's own style, rotation included.
  element.animate([from, {}], { duration, easing, delay, fill: 'backwards' });
}
