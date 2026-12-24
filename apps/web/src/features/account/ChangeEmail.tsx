'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { confirmEmailChange, requestEmailChange } from '../../api/account';
import { ApiError } from '../../api/client';
import { emailOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import { CodeField } from './CodeField';
import { Reauth } from './Reauth';
import { signedIn } from './useSession';
import styles from './Account.module.css';

type Step = 'idle' | 'reauth' | 'new' | 'confirm' | 'done';

export function ChangeEmail({ email }: { email: string | null }) {
  const t = useTranslations('account');
  const errorText = useErrorText();
  const [step, setStep] = useState<Step>('idle');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (error) {
      // The ten minutes of a confirmed identity can run out halfway.
      if (error instanceof ApiError && error.code === 'REAUTH_REQUIRED') setStep('reauth');
      else setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    const address = emailOf(next);
    if (!address) {
      setProblem(t('emailInvalid'));
      return;
    }
    void run(async () => {
      await requestEmailChange(address);
      setStep('confirm');
    });
  };

  return (
    <section className={styles.section} aria-labelledby="email-title">
      <h2 id="email-title">{t('email')}</h2>
      {email && <p className={styles.value}>{email}</p>}
      {step === 'idle' && (
        <Button variant="secondary" onClick={() => setStep('reauth')}>
          {t('changeEmail')}
        </Button>
      )}
      {step === 'reauth' && <Reauth onDone={() => setStep('new')} />}
      {step === 'new' && (
        <form className={styles.form} onSubmit={send} noValidate>
          <TextField
            type="email"
            label={t('newEmail')}
            value={next}
            autoComplete="email"
            autoCapitalize="none"
            autoFocus
            error={problem}
            onChange={(event) => setNext(event.target.value)}
          />
          <Button type="submit" loading={busy}>
            {t('sendCode')}
          </Button>
        </form>
      )}
      {step === 'confirm' && (
        <>
          <p role="status">{t('codeSent', { email: emailOf(next) ?? next })}</p>
          <CodeField
            busy={busy}
            error={problem}
            onCode={(code) =>
              void run(async () => {
                signedIn(await confirmEmailChange(code));
                setStep('done');
              })
            }
          />
        </>
      )}
      {step === 'done' && <p role="status">{t('emailChanged')}</p>}
    </section>
  );
}
