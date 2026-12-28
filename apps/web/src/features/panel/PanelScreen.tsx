'use client';

// The panel of a shelter. Somebody without one is told what to do: join the one
// that invited them, or ask for the verification.
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { invitations, memberships } from '../../api/panel';
import { Card } from '../../ui/Card';
import { NumberedSteps } from '../../ui/NumberedSteps';
import { PageHead } from '../../ui/PageHead';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { checkSession, useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Panel.module.css';
import { ShelterPanel } from './ShelterPanel';
import { Verification } from './Verification';

export function PanelScreen() {
  const t = useTranslations('panel');
  const steps = useTranslations('shelters.ownSteps');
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

  // Joined or verified since the last visit: the menu has to offer the way back here.
  const count = data?.shelters.length;
  const known = session?.shelters?.length ?? 0;
  useEffect(() => {
    if (count !== undefined && count !== known) void checkSession();
  }, [count, known]);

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
    body = (
      <Card className={styles.start}>
        <NumberedSteps
          steps={[{ title: steps('enter') }, { title: steps('fill') }, { title: steps('review') }]}
        />
        <SignIn returnTo={routes.panel} />
      </Card>
    );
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
    <Shell>
      <PageHead title={t('introTitle')}>{t('introLead')}</PageHead>
      <div className={styles.intro}>{body}</div>
    </Shell>
  );
}
