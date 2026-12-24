// The system bars show the colour of the edge of the page that touches them, so
// that a salmon block or a dark photo reaches the top of the phone.

/** `#rrggbb` of a computed colour, or `null` for one that lets through what is under it. */
export function toHex(color: string): string | null {
  const [, space = '', values = ''] = /^(rgba?|color)\((.+)\)$/.exec(color.trim()) ?? [];
  const parts = values
    .replace(/^srgb\s+/, '')
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN) || (parts[3] ?? 1) < 0.9) return null;
  const scale = space === 'color' ? 255 : 1;
  const channel = (value: number) =>
    Math.round(Math.min(255, Math.max(0, value * scale)))
      .toString(16)
      .padStart(2, '0');
  return `#${parts.slice(0, 3).map(channel).join('')}`;
}

/** The colour seen at a point of the window. */
export function colorAt(x: number, y: number): string | null {
  let element: Element | null = document.elementFromPoint(x, y) ?? document.body;
  while (element) {
    const found = toHex(getComputedStyle(element).backgroundColor);
    if (found) return found;
    element = element.parentElement;
  }
  return toHex(getComputedStyle(document.body).backgroundColor);
}

export interface Edges {
  top: string;
  bottom: string;
}

/** Calls `paint` now and every time the colours at the edges change. */
export function watchEdges(paint: (edges: Edges) => void): () => void {
  let last = '';
  let frame = 0;
  const look = () => {
    frame = 0;
    const middle = window.innerWidth / 2;
    const top = colorAt(middle, 1);
    const bottom = colorAt(middle, window.innerHeight - 2);
    if (!top || !bottom || `${top} ${bottom}` === last) return;
    last = `${top} ${bottom}`;
    paint({ top, bottom });
  };
  const soon = () => {
    frame ||= window.requestAnimationFrame(look);
  };

  const changes = new MutationObserver(soon);
  changes.observe(document.body, { childList: true, subtree: true, attributes: true });
  const theme = window.matchMedia('(prefers-color-scheme: dark)');
  theme.addEventListener('change', soon);
  window.addEventListener('resize', soon);
  window.addEventListener('scroll', soon, { passive: true, capture: true });
  soon();

  return () => {
    changes.disconnect();
    theme.removeEventListener('change', soon);
    window.removeEventListener('resize', soon);
    window.removeEventListener('scroll', soon, { capture: true });
    window.cancelAnimationFrame(frame);
  };
}
