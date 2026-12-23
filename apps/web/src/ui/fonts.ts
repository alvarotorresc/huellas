// The typefaces are served by the application itself: no request to a font
// service, and the packaged app has them offline.
import localFont from 'next/font/local';

export const gabarito = localFont({
  src: '../../node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2',
  weight: '400 900',
  variable: '--font-gabarito',
  display: 'swap',
});

export const hanken = localFont({
  src: '../../node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-hanken',
  display: 'swap',
});
