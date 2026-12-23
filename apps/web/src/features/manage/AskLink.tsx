'use client';

// A new link, sent only to the address that was left, and saying nothing about
// whether it has any sighting.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { captchaSource } from '../../api/captcha';
import { requestSightingLink } from '../../api/sightings';
import { emailOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import styles from './Manage.module.css';

export function AskLink() {
  const t = useTranslations('manage');
  const sighting = useTranslations('sighting');
  const errorText = useErrorText();
  const [captcha] = useState(() => captchaSource());
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [problem, setProblem] = useState<string>();

  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const address = emailOf(email);
    if (!address) {
      setProblem(sighting('emailInvalid'));
      return;
    }
    setState('sending');
    setProblem(undefined);
    try {
      await requestSightingLink(address, await captcha.take());
      setState('sent');
    } catch (error) {
      setProblem(errorText(error));
      setState('idle');
    }
  };

  if (state === 'sent') {
    return <p role="status">{t('asked')}</p>;
  }

  return (
    <form className={styles.ask} onSubmit={(event) => void ask(event)} noValidate>
      <h2>{t('askTitle')}</h2>
      <TextField
        type="email"
        label={t('askEmail')}
        value={email}
        autoComplete="email"
        autoCapitalize="none"
        error={problem}
        onFocus={captcha.prepare}
        onChange={(event) => {
          setEmail(event.target.value);
          setProblem(undefined);
        }}
      />
      <Button type="submit" loading={state === 'sending'} loadingLabel={t('asking')}>
        {t('ask')}
      </Button>
    </form>
  );
}
