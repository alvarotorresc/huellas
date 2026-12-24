'use client';

// Whether the animal is with whoever tells it. It is asked on its own only when they
// did not come from "I have found" or "I have seen", which already answer it.
import { Eye, HandHeart } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { OptionCard } from '../../ui/OptionCard';
import { useRoutes } from '../shell/routes';
import styles from './Kind.module.css';

interface Props {
  notice: ReactNode;
  onChoose: (inCustody: boolean) => void;
}

export function Kind({ notice, onChoose }: Props) {
  const t = useTranslations('sighting');
  const routes = useRoutes();

  return (
    <div className={styles.kind}>
      {notice}
      <div className={styles.head}>
        <h1>{t('kind')}</h1>
        <p>{t('kindLead')}</p>
      </div>
      <div className={styles.options}>
        <OptionCard
          icon={HandHeart}
          title={t('yesTitle')}
          detail={t('yesDetail')}
          onClick={() => onChoose(true)}
        />
        <OptionCard
          icon={Eye}
          title={t('noTitle')}
          detail={t('noDetail')}
          onClick={() => onChoose(false)}
        />
      </div>
      <p>
        {t('own')} <Link href={routes.lost}>{t('ownLink')}</Link>
      </p>
    </div>
  );
}

/** The other answer, for whoever came in by the wrong door. */
export function KindSwitch({
  inCustody,
  onChange,
}: {
  inCustody: boolean;
  onChange: (inCustody: boolean) => void;
}) {
  const t = useTranslations('sighting');
  const kind = inCustody ? 'found' : 'seen';

  return (
    <p className={styles.switch}>
      {t(`switch.${kind}.question`)}{' '}
      <button type="button" onClick={() => onChange(!inCustody)}>
        {t(`switch.${kind}.answer`)}
      </button>
    </p>
  );
}
