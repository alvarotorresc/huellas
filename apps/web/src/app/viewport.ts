import type { Viewport } from 'next';
import { THEME_COLORS } from '../ui/theme-colors';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Painted edge to edge; content keeps clear of the notch with `env()`.
  viewportFit: 'cover',
  // The keyboard shrinks the page, so what is pinned to the bottom stays in sight.
  interactiveWidget: 'resizes-content',
  // Whoever chose dark gets its colour from the theme button, once the page runs.
  themeColor: THEME_COLORS.light,
};
