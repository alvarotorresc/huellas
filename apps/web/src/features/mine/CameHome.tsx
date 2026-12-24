'use client';

// The animal is home. The one moment of the product that sounds and celebrates.
import type { OwnerLostReport } from '@huellas/shared';
import { X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { mediaUrl } from '../../api/config';
import { Homecoming } from '../../ui/pack/Homecoming';
import { useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { publicUrl, useRoutes } from '../shell/routes';
import { useShare } from '../shell/useShare';
import styles from './Mine.module.css';

interface Props {
  report: OwnerLostReport;
  celebrate: boolean;
}

export function CameHome({ report, celebrate }: Props) {
  const t = useTranslations('mine');
  const routes = useRoutes();
  const when = useWhen();
  const { share, message } = useShare();
  const [saveProblem, setSaveProblem] = useState('');
  const name = report.name ?? t('yourAnimal');
  const [photo] = report.photos;
  const lost = report.lostAt ? when.full(report.lostAt, report.location) : undefined;
  const back = report.closedAt ? when.full(report.closedAt, report.location) : undefined;

  const save = async () => {
    setSaveProblem('');
    try {
      const response = await fetch(mediaUrl(photo!.urls.full), { credentials: 'include' });
      if (!response.ok) throw new Error(String(response.status));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = `${name}.jpg`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      setSaveProblem(t('saveFailed'));
    }
  };

  return (
    <div className={styles.home}>
      <Link href={routes.home} className={styles.closeHome} aria-label={t('toHome')}>
        <X weight="bold" aria-hidden="true" />
      </Link>
      <Homecoming
        name={name}
        photo={photo && photoSource(photo, 'full')}
        celebrate={celebrate}
        onShare={
          report.code
            ? () =>
                void share({
                  title: name,
                  text: t('homeShare', { name }),
                  url: publicUrl(report.code!),
                })
            : undefined
        }
        onSave={photo ? () => void save() : undefined}
      >
        {lost &&
          (report.areaLabel
            ? t('lostOn', { day: lost.day.split(',')[0]!, area: report.areaLabel })
            : t('lostOnNoArea', { day: lost.day.split(',')[0]! }))}{' '}
        {back && <strong>{t('backOn', { day: back.day.split(',')[0]! })}</strong>} {t('thanks')}
      </Homecoming>
      <p role="status" className={styles.homeStatus}>
        {message || saveProblem}
      </p>
    </div>
  );
}
