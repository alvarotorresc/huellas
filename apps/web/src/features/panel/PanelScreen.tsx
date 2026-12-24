'use client';

// The panel of a shelter. Somebody without one is told what to do: join the one
// that invited them, or ask for the verification.
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { invitations, memberships } from '../../api/panel';
import { Block, Question } from '../../ui/Block';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Panel.module.css';
import { ShelterPanel } from './ShelterPanel';
import { Verification } from './Verification';

export function PanelScreen() {
  const t = useTranslations('panel');
  const routes = useRoutes();
  const session = useSession();
  const errorText = useErrorText();
  const router = useRouter();
  const chosen = useSearchParams().get('shelter');
  const load = useCallback(async (signal: AbortSignal) => {
    const [shelters, invited] = await Promise.all([memberships(signal), invitations(signal)]);
    return { shelters, invited };
  }, []);
  const { data, error, reload } = useLoad(session ? load : null);

  const joined = (shelterId: string) => {
    reload();
    router.replace(`${routes.panel}?shelter=${shelterId}`);
  };

  const shelter = data?.shelters.find((each) => each.id === chosen) ?? data?.shelters[0];
  if (session && shelter) {
    return (
      <ShelterPanel
        key={shelter.id}
        shelterId={shelter.id}
        shelters={data!.shelters}
        invited={data!.invited}
        onJoined={joined}
      />
    );
  }

  let body;
  if (session === null) {
    body = <SignIn returnTo={routes.panel} />;
  } else if (error !== undefined && !data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(error)}
        retryLabel={t('retry')}
        onRetry={reload}
      />
    );
  } else if (!data) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else {
    body = <Verification invited={data.invited} onJoined={joined} />;
  }

  return (
    <Shell onBlock>
      <Block className={styles.introHeader}>
        <Question title={t('introTitle')}>{t('introLead')}</Question>
      </Block>
      <div className={styles.intro}>{body}</div>
    </Shell>
  );
}
