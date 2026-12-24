'use client';

// "I am interested", sent to the shelter by email. There is no chat, and no account
// is needed.
import { PaperPlaneTilt } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { captchaSource } from '../../api/captcha';
import { sendInterest } from '../../api/directory';
import { emailOf, phoneOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import styles from './Shelters.module.css';

interface Props {
  code: string;
  /** The animal, as the page names it. */
  name: string;
  reserved: boolean;
}

export function InterestButton(props: Props) {
  const t = useTranslations('adoption');
  const ready = useHydrated();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);

  if (!ready) return null;
  if (sent) {
    return (
      <p role="status" className={styles.sent}>
        {t('sent', { name: props.name })}
      </p>
    );
  }
  return open ? (
    <InterestForm {...props} onSent={() => setSent(true)} onCancel={() => setOpen(false)} />
  ) : (
    <Button inline onClick={() => setOpen(true)}>
      {props.reserved ? t('waitingList') : t('interested', { name: props.name })}
    </Button>
  );
}

function InterestForm({
  code,
  name,
  reserved,
  onSent,
  onCancel,
}: Props & { onSent: () => void; onCancel: () => void }) {
  const t = useTranslations('adoption');
  const errorText = useErrorText();
  const [captcha] = useState(() => {
    const source = captchaSource();
    // Worked out while the form is filled, so that sending does not wait.
    source.prepare();
    return source;
  });
  const [key] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState({ name: '', email: '', phone: '', message: '' });
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const set = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((old) => ({ ...old, [field]: event.target.value }));

  const missingName = asked && !values.name.trim();
  const badEmail = asked && !emailOf(values.email);
  const badPhone = asked && values.phone.trim() !== '' && !phoneOf(values.phone);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    const email = emailOf(values.email);
    const phone = phoneOf(values.phone);
    if (!values.name.trim() || !email || (values.phone.trim() && !phone)) return;
    setBusy(true);
    try {
      await sendInterest(
        code,
        {
          name: values.name.trim(),
          email,
          ...(phone && { phone }),
          ...(values.message.trim() && { message: values.message.trim() }),
          captcha: await captcha.take(),
        },
        key,
      );
      onSent();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      {reserved && <p>{t('reservedNote')}</p>}
      <TextField
        label={t('yourName')}
        value={values.name}
        autoComplete="name"
        maxLength={100}
        error={missingName ? t('nameMissing') : undefined}
        onChange={set('name')}
      />
      <TextField
        type="email"
        label={t('email')}
        value={values.email}
        autoComplete="email"
        error={badEmail ? t('emailInvalid') : undefined}
        onChange={set('email')}
      />
      <TextField
        type="tel"
        label={t('phone')}
        value={values.phone}
        autoComplete="tel"
        error={badPhone ? t('phoneInvalid') : undefined}
        onChange={set('phone')}
      />
      <TextField
        multiline
        label={t('message')}
        placeholder={t('messagePlaceholder', { name })}
        value={values.message}
        maxLength={1000}
        onChange={set('message')}
      />
      <p className={styles.hint}>{t('privacy')}</p>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button
        type="submit"
        loading={busy}
        loadingLabel={t('sending')}
        icon={<PaperPlaneTilt weight="bold" aria-hidden="true" />}
      >
        {t('send')}
      </Button>
      <Button variant="text" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </form>
  );
}
