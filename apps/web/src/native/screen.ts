// The system bars show the colour of the edge of the page that touches them, so
// that the header, or a dark photo, reaches the top of the phone.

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
    // By the side: only what goes from edge to edge lends its colour to a bar, not
    // a card or a button that happens to be passing under it.
    const top = colorAt(1, 1);
    const bottom = colorAt(1, window.innerHeight - 2);
    if (!top || !bottom || `${top} ${bottom}` === last) return;
    last = `${top} ${bottom}`;
    paint({ top, bottom });
  };
  const soon = () => {
    frame ||= window.requestAnimationFrame(look);
  };

  const changes = new MutationObserver(soon);
  changes.observe(document.body, { childList: true, subtree: true, attributes: true });
  // The theme chosen by hand is written on the root.
  changes.observe(document.documentElement, { attributeFilter: ['data-theme'] });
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

/**
 * How many times the phone enlarges every font size, 2 with its text at 200 %.
 * The styles divide by it what is a drawing and must keep its proportions, or
 * make room by it for what is not text.
 */
export function textZoom(): number {
  const probe = document.createElement('span');
  probe.style.fontSize = '100px';
  document.body.append(probe);
  const zoom = Number.parseFloat(getComputedStyle(probe).fontSize) / 100;
  probe.remove();
  return zoom || 1;
}
