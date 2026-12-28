// Apart from the places themselves: the header names them without drawing them, and
// each icon weighs on the first download of every page.
import {
  Bell,
  BookmarkSimple,
  Eye,
  HandHeart,
  HouseLine,
  IdentificationCard,
  MagnifyingGlass,
  MapTrifold,
  Megaphone,
  Path,
  PawPrint,
  Question,
  Receipt,
  UserCircle,
} from '@phosphor-icons/react/dist/ssr';

export const HAPPENING_ICONS = { lost: MagnifyingGlass, found: HandHeart, seen: Eye } as const;

export const PLACE_ICONS = {
  explore: MapTrifold,
  shelters: HouseLine,
  panel: IdentificationCard,
  mine: Megaphone,
  animals: PawPrint,
  zones: Bell,
  saved: BookmarkSimple,
  account: UserCircle,
  howItWorks: Path,
  help: Question,
  transparency: Receipt,
} as const;
