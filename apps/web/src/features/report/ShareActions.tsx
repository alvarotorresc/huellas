'use client';

import { ShareNetwork, WhatsappLogo } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Button, ButtonLink } from '../../ui/Button';
import { useHydrated } from '../shell/useHydrated';
import { useShare } from '../shell/useShare';
import styles from './Report.module.css';
import { whatsappUrl } from './share';

interface Props {
  title: string;
  text: string;
  url: string;
  small?: boolean;
}

/** A plain link, so that it works before and without any script. */
export function WhatsappLink({ small, ...shared }: Props) {
  const t = useTranslations('report');

  return (
    <ButtonLink
      inline
      small={small}
      variant="secondary"
      icon={<WhatsappLogo weight="fill" aria-hidden="true" />}
      href={whatsappUrl(shared)}
      target="_blank"
      rel="noreferrer noopener"
    >
      {t('whatsapp')}
    </ButtonLink>
  );
}

/** The sheet of the phone, or the link copied. */
export function ShareButton({ small, ...shared }: Props) {
  const t = useTranslations('report');
  const { share, message } = useShare();
  const ready = useHydrated();

  if (!ready) return null;
  return (
    <div className={styles.share}>
      <Button
        inline={small}
        small={small}
        variant="secondary"
        icon={<ShareNetwork weight="bold" aria-hidden="true" />}
        onClick={() => void share(shared)}
      >
        {t('share')}
      </Button>
      <p role="status">{message}</p>
    </div>
  );
}
