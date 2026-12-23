'use client';

import { ShareNetwork, WhatsappLogo } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Button } from '../../ui/Button';
import { useHydrated } from '../shell/useHydrated';
import { useShare } from '../shell/useShare';
import styles from './Report.module.css';
import { whatsappUrl } from './share';

interface Props {
  title: string;
  text: string;
  url: string;
}

/** WhatsApp is a plain link, so that it works before and without any script. */
export function ShareActions(shared: Props) {
  const t = useTranslations('report');
  const { share, message } = useShare();
  const ready = useHydrated();

  return (
    <div className={styles.share}>
      <a
        className={styles.whatsapp}
        href={whatsappUrl(shared)}
        target="_blank"
        rel="noreferrer noopener"
      >
        <WhatsappLogo weight="fill" aria-hidden="true" />
        {t('whatsapp')}
      </a>
      {ready && (
        <Button
          variant="secondary"
          icon={<ShareNetwork weight="bold" aria-hidden="true" />}
          onClick={() => void share(shared)}
        >
          {t('share')}
        </Button>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
