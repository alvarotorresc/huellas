// What lets the web be added to the home screen, which is the only way an iPhone
// gets notifications from it.
import { appConfig, DEFAULT_LOCALE } from '@huellas/shared';
import type { MetadataRoute } from 'next';
import { THEME_COLORS } from '../ui/theme-colors';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: appConfig.displayName,
    short_name: appConfig.displayName,
    start_url: `/${DEFAULT_LOCALE}`,
    scope: '/',
    display: 'standalone',
    lang: DEFAULT_LOCALE,
    background_color: THEME_COLORS.light,
    theme_color: THEME_COLORS.light,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      // Phones cut this one to the shape they like: the cat keeps clear of the edge.
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
