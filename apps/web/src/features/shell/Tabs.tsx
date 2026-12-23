'use client';

// The places of the bar at the bottom. Whoever has an animal missing gets a tab
// with its name.
import { Bell, Dog, Cat, Eye, House, MapTrifold } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { NavBar } from '../../ui/NavBar';
import { useMyReport } from '../mine/useMyReport';
import { useRoutes } from './routes';

export type Place = 'home' | 'explore' | 'mine' | 'zones';

export function Tabs({ current }: { current?: Place }) {
  const t = useTranslations('shell');
  const routes = useRoutes();
  const report = useMyReport(current !== 'mine');
  const items = [
    { key: 'home', label: t('home'), href: routes.home, icon: House },
    { key: 'explore', label: t('map'), href: routes.explore, icon: MapTrifold },
    ...(report
      ? [
          {
            key: 'mine',
            label: report.name ?? t('mine'),
            href: routes.mine,
            icon: report.species === 'CAT' ? Cat : Dog,
            badge: report.pending > 0,
          },
        ]
      : []),
    { key: 'sighting', label: t('report'), href: routes.sighting, icon: Eye },
    { key: 'zones', label: t('zones'), href: routes.zones, icon: Bell },
  ].map((item) => ({ ...item, current: item.key === current }));

  return <NavBar items={items} />;
}
