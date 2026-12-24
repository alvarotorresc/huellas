'use client';

// The link a shelter hands to whoever adopts: with an account, the profile of the
// animal becomes theirs. It works once, so nothing happens without the tap, and
// the shelter, which gets the link too, is told not to use it.
import type { AnimalDto } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { acceptAnimalLink } from '../../api/transfers';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button } from '../../ui/Button';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { releaseFragment } from '../manage/held-link';
import styles from '../manage/Manage.module.css';
import { FlowFrame } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';

export function AdoptionLinkScreen({ token }: { token: string }) {
  const t = useTranslations('adoptionLink');
  const shell = useTranslations('shell');
  const routes = useRoutes();
  const session = useSession();
  const errorText = useErrorText();
  const { vibrate } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [animal, setAnimal] = useState<AnimalDto>();
  const [problem, setProblem] = useState<string>();
  const [spent, setSpent] = useState(false);

  const accept = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const mine = await acceptAnimalLink(token);
      vibrate('success');
      releaseFragment();
      setAnimal(mine);
    } catch (error) {
      setProblem(errorText(error));
      if (error instanceof ApiError && error.code === 'TRANSFER_CODE_INVALID') {
        releaseFragment();
        setSpent(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const title = animal
    ? t('doneTitle', { name: animal.name ?? '', named: animal.name ? 'yes' : 'no' })
    : t(spent ? 'spentTitle' : 'title');

  return (
    <FlowFrame>
      <div className={styles.head} data-surface="block">
        <h1>{title}</h1>
      </div>
      <div className={styles.body}>
        {animal ? (
          <>
            <p role="status">{t('doneBody')}</p>
            <Link href={`${routes.animals}?id=${animal.id}`} className={styles.main}>
              {t('seeAnimal')}
            </Link>
          </>
        ) : spent ? (
          <>
            <p role="alert">{problem}</p>
            <p>{t('spentBody')}</p>
            <Link href={routes.animals} className={styles.link}>
              {t('myAnimals')}
            </Link>
          </>
        ) : (
          <>
            <p>{t('lead')}</p>
            <p className={styles.notice}>{t('shelterNote')}</p>
            {session === null && (
              <>
                <p>{t('needsAccount')}</p>
                {/* The link of the email opens another tab: this one carries on. */}
                <SignIn returnTo={routes.animals} />
              </>
            )}
            {session && (
              <>
                <p>{t('into', { email: session.email ?? '' })}</p>
                <Button loading={busy} loadingLabel={t('adding')} onClick={() => void accept()}>
                  {t('add')}
                </Button>
                <p role="alert" className={styles.problem}>
                  {problem}
                </p>
              </>
            )}
          </>
        )}
      </div>
      <Link href={routes.home} className={styles.home}>
        {shell('home')}
      </Link>
    </FlowFrame>
  );
}
