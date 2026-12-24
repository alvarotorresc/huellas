'use client';

// Keep a report at hand. Without a session it leads to where one is made and the
// report saved.
import { BookmarkSimple } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { savedReports, saveReport, unsaveReport } from '../../api/saved';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button, ButtonLink } from '../../ui/Button';
import { useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import { useLoad } from '../shell/useLoad';
import styles from './Saved.module.css';

export function SaveButton({ code, small }: { code: string; small?: boolean }) {
  const t = useTranslations('saved');
  const routes = useRoutes();
  const session = useSession();
  const ready = useHydrated();
  const errorText = useErrorText();
  const { vibrate } = useFeedback();
  const list = useLoad(session ? savedReports : null);
  const [chosen, setChosen] = useState<boolean>();
  const [problem, setProblem] = useState<string>();

  // A link that would do nothing is not drawn until it can work.
  if (!ready) return null;
  if (!session) {
    return (
      <ButtonLink
        inline={small}
        small={small}
        variant="secondary"
        icon={<BookmarkSimple weight="bold" aria-hidden="true" />}
        href={`${routes.saved}?add=${code}`}
      >
        {t('save')}
      </ButtonLink>
    );
  }

  const saved = chosen ?? list.data?.some((each) => each.report.code === code) ?? false;

  // It shows at once, and goes back if the API says no.
  const toggle = async () => {
    setChosen(!saved);
    setProblem(undefined);
    vibrate('tap');
    try {
      await (saved ? unsaveReport(code) : saveReport(code));
    } catch (error) {
      setChosen(saved);
      setProblem(errorText(error));
    }
  };

  return (
    <div>
      <Button
        inline={small}
        small={small}
        variant="secondary"
        aria-pressed={saved}
        icon={<BookmarkSimple weight={saved ? 'fill' : 'bold'} aria-hidden="true" />}
        onClick={() => void toggle()}
      >
        {t(saved ? 'saved' : 'save')}
      </Button>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </div>
  );
}
