'use client';

// Who else is missing, found or seen around: whoever reads one announcement may have
// seen another. Something extra, so when it cannot be read nothing is said.
import type { PublicZone } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback } from 'react';
import { explore } from '../../api/public';
import { cardKey, CardList } from '../animal/CardList';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import { useNear } from '../places/useNear';
import styles from './Report.module.css';

const AROUND_KM = 50;
const SHOWN = 4;

export function NearbyReports({ code, zone }: { code: string; zone: PublicZone }) {
  const t = useTranslations('report');
  const routes = useRoutes();
  const [watch, near] = useNear<HTMLDivElement>();
  const { lat, lng } = zone;
  const load = useCallback(
    (signal: AbortSignal) => explore({ lat, lng, radiusKm: AROUND_KM }, { signal }),
    [lat, lng],
  );
  const { data } = useLoad(near ? load : null);
  const cards = (data?.data ?? []).filter((card) => cardKey(card) !== code).slice(0, SHOWN);

  return (
    <div ref={watch}>
      {cards.length > 0 && (
        <section className={styles.nearby} aria-labelledby="nearby-title">
          <div className={styles.nearbyHead}>
            <h2 id="nearby-title">{t('nearby')}</h2>
            <Link href={routes.explore} className={styles.textLink}>
              {t('seeMap')}
            </Link>
          </div>
          <CardList cards={cards} grid distances={false} />
        </section>
      )}
    </div>
  );
}
