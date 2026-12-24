import type { Viewport } from 'next';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Painted edge to edge; content keeps clear of the notch with `env()`.
  viewportFit: 'cover',
  // The keyboard shrinks the page, so what is pinned to the bottom stays in sight.
  interactiveWidget: 'resizes-content',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fff6f3' },
    { media: '(prefers-color-scheme: dark)', color: '#22050f' },
  ],
};
