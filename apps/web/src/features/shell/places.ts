// The places of the web, as the header, the menu of a phone and the foot name them.
import type { routesFor } from './routes';

type Routes = ReturnType<typeof routesFor>;

/** Where a page says it is, to be marked in the navigation. */
export type Place =
  | 'home'
  | 'explore'
  | 'sighting'
  | 'mine'
  | 'animals'
  | 'zones'
  | 'saved'
  | 'account'
  | 'panel'
  | 'shelters'
  | 'howItWorks'
  | 'help'
  | 'transparency';

/** The foot of the page, where every place is written too. */
export const FOOT_ID = 'places';

/** What has happened, in the words of whoever arrives. The first is the urgent one. */
export const happenings = (routes: Routes) =>
  [
    { key: 'lost', href: routes.lost, tone: 'ruby' },
    { key: 'found', href: routes.found, tone: 'blue' },
    { key: 'seen', href: routes.seen, tone: 'amber' },
  ] as const;

/** What belongs to one person. Whoever runs a shelter goes to its panel every day. */
export const ownPlaces = (routes: Routes, runsShelter = false) =>
  [
    ...(runsShelter ? [{ key: 'panel', href: routes.panel } as const] : []),
    { key: 'mine', href: routes.mine },
    { key: 'animals', href: routes.animals },
    { key: 'zones', href: routes.zones },
    { key: 'saved', href: routes.saved },
    { key: 'account', href: routes.account },
  ] as const;

export const lookingPlaces = (routes: Routes) =>
  [
    { key: 'explore', href: routes.explore },
    { key: 'shelters', href: routes.shelters },
  ] as const;

export const learningPlaces = (routes: Routes) =>
  [
    { key: 'howItWorks', href: routes.howItWorks },
    { key: 'help', href: routes.help },
    { key: 'transparency', href: routes.transparency },
  ] as const;

/** The guides that the menu of the header offers; the rest are one step away. */
export const helpMenu = (routes: Routes) =>
  [
    { key: 'firstHour', href: routes.guide('first-hour') },
    { key: 'found', href: routes.guide('found') },
    { key: 'scams', href: routes.guide('scams') },
    { key: 'all', href: routes.help },
  ] as const;
