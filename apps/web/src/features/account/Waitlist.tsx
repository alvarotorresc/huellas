'use client';

// New accounts are stopped for now: what still works, and an address to be told
// once when they open again.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { joinWaitlist } from '../../api/signups';
import { emailOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import { useRoutes } from '../shell/routes';
import styles from './Account.module.css';

export function Waitlist({ email: known = '' }: { email?: string }) {
  const t = useTranslations('waitlist');
  const routes = useRoutes();
  const errorText = useErrorText();
  const [email, setEmail] = useState(known);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = emailOf(email);
    if (!address) {
      setProblem(t('invalid'));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await joinWaitlist(address);
      setSent(true);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.form} aria-labelledby="waitlist-title">
      <h2 id="waitlist-title">{t('title')}</h2>
      <p>{t('lead')}</p>
      {sent ? (
        <p role="status">{t('sent')}</p>
      ) : (
        <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
          <TextField
            type="email"
            label={t('email')}
            value={email}
            autoComplete="email"
            autoCapitalize="none"
            enterKeyHint="send"
            hint={t('hint')}
            error={problem}
            onChange={(event) => {
              setEmail(event.target.value);
              setProblem(undefined);
            }}
          />
          <Button type="submit" loading={busy} loadingLabel={t('sending')}>
            {t('send')}
          </Button>
        </form>
      )}
      <Link href={routes.sighting} className={styles.plain}>
        {t('sighting')}
      </Link>
    </section>
  );
}
