'use client';

import type { CreatedSighting } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '../../ui/Button';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { useRoutes } from '../shell/routes';
import styles from './Sighting.module.css';

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });

interface Props {
  created: CreatedSighting;
  /** A family has been told, on the page or by picking a report. */
  linked: boolean;
  onAnother: () => void;
}

export function Thanks({ created, linked, onAnother }: Props) {
  const t = useTranslations('sighting');
  const routes = useRoutes();
  const { sighting } = created;
  const told = linked || created.bornLinked;

  return (
    <div className={styles.thanks} data-surface="block">
      <div className={styles.thanksText}>
        <h1>{t('thanks')}</h1>
        {created.notLinkedReason && created.candidates.length === 0 && (
          <p>{t(`notLinked.${created.notLinkedReason}`)}</p>
        )}
        {told && <p>{t('thanksLinked')}</p>}
        <p>{t('thanksBody')}</p>
        {sighting.expiresOn && !told && (
          <p>{t('expires', { date: DATE.format(new Date(sighting.expiresOn)) })}</p>
        )}
        {sighting.contact?.email && <p>{t('mail')}</p>}
        {sighting.inCustody && (
          <p>
            <Link href={routes.manage}>{t('takenLink')}</Link>
          </p>
        )}
        {sighting.inCustody && (
          <section className={styles.chipNote}>
            <h2>{t('chipTitle')}</h2>
            <p>{t('chipBody')}</p>
            <a href="https://www.reiac.es" rel="noreferrer">
              {t('chipLink')}
            </a>
          </section>
        )}
      </div>
      <div className={styles.friends} aria-hidden="true">
        <PackCharacter character="dachshund" mood="happy" peek />
        <PackCharacter character="mongrel" mood="happy" peek peekDelay={120} />
      </div>
      <div className={styles.thanksActions}>
        <Link href={routes.manage} className={styles.action}>
          {t('manage')}
        </Link>
        <Button variant="secondary" onClick={onAnother}>
          {t('another')}
        </Button>
        <Link href={routes.explore} className={styles.plain}>
          {t('seeMap')}
        </Link>
      </div>
    </div>
  );
}
