'use client';

// The public profile of the shelter. All of it is public on purpose, unlike
// anything about a family: it is the seat of an organisation.
import type { Shelter } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { updateShelter } from '../../api/panel';
import { emailOf, phoneOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import styles from './Panel.module.css';

export const emailList = (text: string): string[] | null => {
  const items = text
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length <= 5 && items.every((item) => emailOf(item)) ? items : null;
};

export function Profile({ shelter, onSaved }: { shelter: Shelter; onSaved: (s: Shelter) => void }) {
  const t = useTranslations('panel');
  const routes = useRoutes();
  const errorText = useErrorText();
  const [values, setValues] = useState({
    name: shelter.name,
    address: shelter.address,
    openingHours: shelter.openingHours ?? '',
    publicPhone: shelter.publicPhone ?? '',
    publicEmail: shelter.publicEmail,
    description: shelter.description ?? '',
    interestEmails: shelter.interestEmails.join(', '),
  });
  const [matchEmails, setMatchEmails] = useState(shelter.matchEmailsEnabled);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string>();

  const field = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => {
      setSaved(false);
      setValues((old) => ({ ...old, [key]: event.target.value }));
    },
  });

  const phone = values.publicPhone.trim() ? phoneOf(values.publicPhone) : null;
  const recipients = emailList(values.interestEmails);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    const publicEmail = emailOf(values.publicEmail);
    if (
      values.name.trim().length < 2 ||
      values.address.trim().length < 5 ||
      !publicEmail ||
      phone === undefined ||
      !recipients
    ) {
      return;
    }
    setBusy(true);
    try {
      onSaved(
        await updateShelter(shelter.id, {
          name: values.name,
          address: values.address,
          openingHours: values.openingHours.trim() || null,
          publicPhone: phone,
          publicEmail,
          description: values.description.trim() || null,
          interestEmails: recipients,
          matchEmailsEnabled: matchEmails,
        }),
      );
      setSaved(true);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.profile')}</h1>
        <Link href={routes.shelter(shelter.id)} className={styles.link}>
          {t('publicPage')}
        </Link>
      </header>
      <p>{t('profileLead')}</p>
      <form className={styles.form} onSubmit={(event) => void save(event)} noValidate>
        <TextField
          label={t('shelterName')}
          maxLength={100}
          error={asked && values.name.trim().length < 2 ? t('required') : undefined}
          {...field('name')}
        />
        <TextField
          label={t('address')}
          maxLength={200}
          error={asked && values.address.trim().length < 5 ? t('required') : undefined}
          {...field('address')}
        />
        <TextField label={t('openingHours')} maxLength={200} {...field('openingHours')} />
        <TextField
          type="tel"
          label={t('publicPhone')}
          error={asked && phone === undefined ? t('phoneInvalid') : undefined}
          {...field('publicPhone')}
        />
        <TextField
          type="email"
          label={t('publicEmail')}
          error={asked && !emailOf(values.publicEmail) ? t('emailInvalid') : undefined}
          {...field('publicEmail')}
        />
        <TextField multiline label={t('description')} maxLength={1000} {...field('description')} />
        <TextField
          label={t('interestEmails')}
          hint={t('interestEmailsHint')}
          error={asked && !recipients ? t('emailsInvalid') : undefined}
          {...field('interestEmails')}
        />
        <Switch
          label={t('matchEmails')}
          detail={t('matchEmailsDetail')}
          checked={matchEmails}
          onChange={(checked) => {
            setSaved(false);
            setMatchEmails(checked);
          }}
        />
        <p role="alert" className={styles.error}>
          {problem}
        </p>
        <Button type="submit" loading={busy}>
          {t('saveChanges')}
        </Button>
        <p role="status" className={saved ? styles.success : undefined}>
          {saved ? t('saved') : ''}
        </p>
      </form>
    </div>
  );
}
