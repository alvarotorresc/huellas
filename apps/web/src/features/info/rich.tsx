// The words that carry something in the texts of the pages to read: bold ones, and
// links by the name of what they lead to.
import { appConfig } from '@huellas/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useRoutes } from '../shell/routes';

const REGISTRY = 'https://www.reiac.es/';
const LAW = 'https://www.boe.es/buscar/act.php?id=BOE-A-2023-7936';
const PHOSPHOR = 'https://phosphoricons.com/';

/** What the texts may name, for `t.rich`. */
export function useRich() {
  const routes = useRoutes();
  const inside = (href: string) =>
    function Inside(words: ReactNode) {
      return <Link href={href}>{words}</Link>;
    };
  const outside = (href: string) =>
    function Outside(words: ReactNode) {
      return (
        <a href={href} target="_blank" rel="noreferrer noopener">
          {words}
        </a>
      );
    };

  return {
    brand: appConfig.displayName,
    b: (words: ReactNode) => <b>{words}</b>,
    shelters: inside(routes.shelters),
    posters: inside(routes.guide('posters')),
    scams: inside(routes.guide('scams')),
    shelterGuide: inside(routes.guide('shelters')),
    mine: inside(routes.mine),
    account: inside(routes.account),
    zones: inside(routes.zones),
    map: inside(routes.explore),
    privacy: inside(routes.privacy),
    source: outside(appConfig.sourceUrl),
    registry: outside(REGISTRY),
    law: outside(LAW),
    phosphor: outside(PHOSPHOR),
  };
}

type Name = Exclude<keyof ReturnType<typeof useRich>, 'brand'>;

const same = (words: string) => words;

/** The same words with nothing on them, for `t.markup`: a search, a search engine. */
export const PLAIN: { brand: string } & Record<Name, (words: string) => string> = {
  brand: appConfig.displayName,
  b: same,
  shelters: same,
  posters: same,
  scams: same,
  shelterGuide: same,
  mine: same,
  account: same,
  zones: same,
  map: same,
  privacy: same,
  source: same,
  registry: same,
  law: same,
  phosphor: same,
};
