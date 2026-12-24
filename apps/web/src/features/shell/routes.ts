// Where everything lives. The served application renders a report at its own
// address; the static export of the Android app cannot make a page per code, so
// there the code travels in the query.
import { useLocale } from 'next-intl';
import { WEB_URL } from '../../api/config';

/** The guides of the help, by the word of their address. */
export const GUIDES = ['first-hour', 'found', 'scams', 'posters', 'shelters'] as const;
export type Guide = (typeof GUIDES)[number];

/** The parts of the transparency page that other pages point at. */
export const TRANSPARENCY_PARTS = [
  'who',
  'cost',
  'money',
  'data',
  'usage',
  'code',
  'taking-part',
] as const;
export type TransparencyPart = (typeof TRANSPARENCY_PARTS)[number];

export function routesFor(locale: string, target = process.env.BUILD_TARGET) {
  const base = `/${locale}`;
  const packaged = target === 'static';

  return {
    home: base,
    explore: `${base}/explore`,
    sighting: `${base}/sighting`,
    /** The same form with the first answer given: it can be changed there. */
    found: `${base}/sighting?kind=found`,
    seen: `${base}/sighting?kind=seen`,
    lost: `${base}/lost`,
    account: `${base}/account`,
    animals: `${base}/animals`,
    mine: `${base}/mine`,
    zones: `${base}/zones`,
    saved: `${base}/saved`,
    shelters: `${base}/shelters`,
    panel: `${base}/panel`,
    admin: `${base}/admin`,
    about: `${base}/about`,
    privacy: `${base}/privacy`,
    terms: `${base}/terms`,
    credits: `${base}/credits`,
    howItWorks: `${base}/how-it-works`,
    help: `${base}/help`,
    guide: (guide: Guide) => `${base}/help/${guide}`,
    transparency: `${base}/transparency`,
    /** A part of that page, which carries the same word as its `id`. */
    transparencyPart: (part: TransparencyPart) => `${base}/transparency#${part}`,
    /** Server rendered on the web, by query in the packaged app, like a report. */
    shelter: (id: string) => (packaged ? `${base}/shelters?id=${id}` : `${base}/shelters/${id}`),
    adoption: (code: string) => `${base}/shelters?animal=${code}`,
    /** The same in every language: it is where the links of the emails point. */
    manage: '/e',
    report: (code: string) => (packaged ? `${base}/report?code=${code}` : `${base}/${code}`),
    poster: (code: string) =>
      packaged ? `${base}/report/poster?code=${code}` : `${base}/${code}/poster`,
    seenReport: (code: string) => `${base}/sighting?report=${code}`,
    foundReport: (code: string) => `${base}/sighting?report=${code}&kind=found`,
    exploreSighting: (id: string) => `${base}/explore?sighting=${id}`,
  };
}

export const useRoutes = () => routesFor(useLocale());

/** The short address of a report, the one on its poster. */
export const publicUrl = (code: string): string => `${WEB_URL}/${code}`;

export const sightingUrl = (locale: string, id: string): string =>
  `${WEB_URL}${routesFor(locale, 'server').exploreSighting(id)}`;
