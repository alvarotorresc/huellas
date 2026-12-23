'use client';

import { useTranslations } from 'next-intl';
import { Block, Question, TopBar } from '../../ui/Block';
import { Spinner } from '../../ui/Spinner';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import styles from './Lost.module.css';
import type { Sending } from './useLossSend';

interface Props {
  /** "Publish" has been pressed: the next thing is publishing. */
  wanted: boolean;
  sending: Sending | null;
  onBack: () => void;
}

export function StepAccount({ wanted, sending, onBack }: Props) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const session = useSession();

  return (
    <>
      <Block>
        <TopBar onBack={onBack} />
        <Question title={t(wanted ? 'accountTitle' : 'signInTitle')}>
          {wanted ? t('accountLead') : undefined}
        </Question>
      </Block>
      <div className={styles.body}>
        {session ? (
          <p className={styles.progress} role="status">
            <Spinner />
            {t(`sending.${sending ?? 'draft'}`)}
          </p>
        ) : (
          <SignIn returnTo={routes.lost} />
        )}
      </div>
    </>
  );
}
