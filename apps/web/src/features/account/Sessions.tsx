'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { closeOtherSessions, closeSession, sessions } from '../../api/account';
import type { AccountSession } from '@huellas/shared';
import { Button } from '../../ui/Button';
import { useWhen } from '../animal/describe';
import { useErrorText } from '../shell/useErrorText';
import styles from './Account.module.css';

export function Sessions() {
  const t = useTranslations('account');
  const when = useWhen();
  const errorText = useErrorText();
  const [list, setList] = useState<AccountSession[]>();
  const [problem, setProblem] = useState<string>();

  const load = useCallback(
    (signal?: AbortSignal) =>
      sessions(signal).then(setList, (error: unknown) => {
        if (!signal?.aborted) setProblem(errorText(error));
      }),
    [errorText],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const close = async (action: () => Promise<void>) => {
    setProblem(undefined);
    try {
      await action();
      await load();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <section className={styles.section} aria-labelledby="sessions-title">
      <h2 id="sessions-title">{t('sessions')}</h2>
      {!list && !problem && <p role="status">{t('loading')}</p>}
      <ul className={styles.sessions}>
        {list?.map((session) => (
          <li key={session.id}>
            <span>
              <span className={styles.value}>
                {session.originLabel ?? session.deviceLabel ?? t('unknownDevice')}
              </span>
              <span className={styles.hint}>
                {session.current
                  ? t('thisDevice')
                  : t('lastUsed', { when: when.inline(session.lastUsedAt) })}
              </span>
            </span>
            {!session.current && (
              <Button
                variant="text"
                inline
                onClick={() => void close(() => closeSession(session.id))}
              >
                {t('closeSession')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {list && list.length > 1 && (
        <Button variant="secondary" onClick={() => void close(closeOtherSessions)}>
          {t('closeOthers')}
        </Button>
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </section>
  );
}
