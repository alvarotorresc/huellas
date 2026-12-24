'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { casePhoto } from '../../api/admin';
import { Skeleton } from '../../ui/Skeleton';
import styles from './Admin.module.css';

/** A photo that only the administration may read. Opening it shows it whole. */
export function CasePhoto({ path, label }: { path: string; label: string }) {
  const t = useTranslations('admin');
  const [state, setState] = useState<{ url?: string; failed?: boolean }>({});

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    casePhoto(path, controller.signal).then(
      (blob) => {
        url = URL.createObjectURL(blob);
        setState({ url });
      },
      () => {
        if (!controller.signal.aborted) setState({ failed: true });
      },
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (state.failed) return <p className={styles.muted}>{t('case.photoFailed', { label })}</p>;
  if (!state.url) return <Skeleton className={styles.photo} />;
  return (
    <a href={state.url} target="_blank" rel="noreferrer" className={styles.photo}>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn from memory */}
      <img src={state.url} alt={label} />
    </a>
  );
}
