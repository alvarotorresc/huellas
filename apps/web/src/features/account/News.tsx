'use client';

// What of one's own report can be silenced. That somebody has seen the animal cannot.
import type { Me } from '@levy/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { savePreferences } from '../../api/account';
import { Switch } from '../../ui/Switch';
import { useErrorText } from '../shell/useErrorText';
import styles from './Account.module.css';

type Preferences = Me['preferences'];

const SWITCHES = ['reportReminders', 'reportUpdates'] as const;

export function News({ initial }: { initial: Preferences }) {
  const t = useTranslations('account.news');
  const errorText = useErrorText();
  const [preferences, setPreferences] = useState(initial);
  const [problem, setProblem] = useState<string>();

  // What was pressed shows at once; a refusal puts the old answer back.
  const change = async (which: (typeof SWITCHES)[number], on: boolean) => {
    setProblem(undefined);
    setPreferences((shown) => ({ ...shown, [which]: on }));
    try {
      await savePreferences({ [which]: on });
    } catch (error) {
      setPreferences((shown) => ({ ...shown, [which]: !on }));
      setProblem(errorText(error));
    }
  };

  return (
    <section className={styles.section}>
      <h2>{t('title')}</h2>
      {SWITCHES.map((which) => (
        <Switch
          key={which}
          label={t(`${which}.label`)}
          detail={t(`${which}.${preferences[which] ? 'on' : 'off'}`)}
          checked={preferences[which]}
          onChange={(on) => void change(which, on)}
        />
      ))}
      <p className={styles.hint}>{t('always')}</p>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </section>
  );
}
