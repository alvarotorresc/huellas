'use client';

// A sensitive change asks for the email once more.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { requestReauthCode, verifyReauth } from '../../api/account';
import { Button } from '../../ui/Button';
import { useErrorText } from '../shell/useErrorText';
import { CodeField } from './CodeField';
import styles from './Account.module.css';

export function Reauth({ onDone }: { onDone: () => void }) {
  const t = useTranslations('account');
  const errorText = useErrorText();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const run = async (step: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await step();
      after();
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const send = () => void run(requestReauthCode, () => setSent(true));

  return (
    <div className={styles.form}>
      <p>{t('reauth')}</p>
      {sent ? (
        <>
          <CodeField
            busy={busy}
            error={problem}
            onCode={(code) => void run(() => verifyReauth(code), onDone)}
          />
          <Button variant="text" onClick={send}>
            {t('again')}
          </Button>
        </>
      ) : (
        <>
          <Button loading={busy} onClick={send}>
            {t('reauthSend')}
          </Button>
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        </>
      )}
    </div>
  );
}
