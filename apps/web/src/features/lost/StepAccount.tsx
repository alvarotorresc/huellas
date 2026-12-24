'use client';

import { ArrowLeft } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { signupsPaused } from '../../api/signups';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { Waitlist } from '../account/Waitlist';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import { StepHead } from '../shell/FlowFrame';
import styles from './Lost.module.css';
import type { Sending } from './useLossSend';

interface Props {
  /** "Publish" has been pressed: the next thing is publishing. */
  wanted: boolean;
  name: string;
  sending: Sending | null;
  onBack: () => void;
}

export function StepAccount({ wanted, name, sending, onBack }: Props) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const session = useSession();
  // Said before the email is asked for, not after the code.
  const paused = useLoad(session === null ? signupsPaused : null).data;

  return (
    <>
      <StepHead title={t(wanted ? 'accountTitle' : 'signInTitle')}>
        {wanted ? t('accountLead', { name }) : undefined}
      </StepHead>
      <div className={styles.body}>
        {session ? (
          <p className={styles.progress} role="status">
            <Spinner />
            {t(`sending.${sending ?? 'draft'}`)}
          </p>
        ) : (
          <>
            {paused && <Waitlist />}
            {paused && <p>{t('haveAccount')}</p>}
            <SignIn returnTo={routes.lost} />
            <Button
              variant="text"
              inline
              className={styles.back}
              icon={<ArrowLeft weight="bold" aria-hidden="true" />}
              onClick={onBack}
              data-back
            >
              {t(wanted ? 'backToData' : 'backToStart')}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
