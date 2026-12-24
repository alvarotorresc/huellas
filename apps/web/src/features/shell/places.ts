// The places of the web, as the header, the menu of a phone and the foot name them.
import {
  Bell,
  BookmarkSimple,
  Eye,
  HandHeart,
  HouseLine,
  MagnifyingGlass,
  MapTrifold,
  Megaphone,
  Path,
  PawPrint,
  Question,
  Receipt,
  UserCircle,
} from '@phosphor-icons/react/dist/ssr';
import type { routesFor } from './routes';

type Routes = ReturnType<typeof routesFor>;

/** Where a page says it is, to be marked in the navigation. */
export type Place =
  | 'home'
  | 'explore'
  | 'mine'
  | 'animals'
  | 'zones'
  | 'saved'
  | 'account'
  | 'shelters'
  | 'howItWorks'
  | 'help'
  | 'transparency';

/** The foot of the page, where every place is written too. */
export const FOOT_ID = 'places';

/** What has happened, in the words of whoever arrives. The first is the urgent one. */
export const happenings = (routes: Routes) =>
  [
    { key: 'lost', href: routes.lost, icon: MagnifyingGlass, tone: 'ruby' },
    { key: 'found', href: routes.sighting, icon: HandHeart, tone: 'blue' },
    { key: 'seen', href: routes.sighting, icon: Eye, tone: 'amber' },
  ] as const;

/** What belongs to one person. */
export const ownPlaces = (routes: Routes) =>
  [
    { key: 'mine', href: routes.mine, icon: Megaphone },
    { key: 'animals', href: routes.animals, icon: PawPrint },
    { key: 'zones', href: routes.zones, icon: Bell },
    { key: 'saved', href: routes.saved, icon: BookmarkSimple },
    { key: 'account', href: routes.account, icon: UserCircle },
  ] as const;

export const lookingPlaces = (routes: Routes) =>
  [
    { key: 'explore', href: routes.explore, icon: MapTrifold },
    { key: 'shelters', href: routes.shelters, icon: HouseLine },
  ] as const;

export const learningPlaces = (routes: Routes) =>
  [
    { key: 'howItWorks', href: routes.howItWorks, icon: Path },
    { key: 'help', href: routes.help, icon: Question },
    { key: 'transparency', href: routes.transparency, icon: Receipt },
  ] as const;

/** The guides that the menu of the header offers; the rest are one step away. */
export const helpMenu = (routes: Routes) =>
  [
    { key: 'firstHour', href: routes.guide('first-hour') },
    { key: 'found', href: routes.guide('found') },
    { key: 'scams', href: routes.guide('scams') },
    { key: 'all', href: routes.help },
  ] as const;
