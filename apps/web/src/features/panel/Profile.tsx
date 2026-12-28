'use client';

// The public profile of the shelter. All of it is public on purpose, unlike
// anything about a family: it is the seat of an organisation.
import type { Shelter, UpdateShelter } from '@levy/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { updateShelter, withdrawShelterChange } from '../../api/panel';
import { emailOf, phoneOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { NeedsEditor, needRow, needsOf } from './NeedsEditor';
import { ProfilePreview } from './ProfilePreview';
import type { ProfileDraft } from './ProfilePreview';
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
  const waiting = shelter.pendingChange;
  // What was asked for, so that what waits is what gets edited.
  const [values, setValues] = useState({
    name: waiting?.name ?? shelter.name,
    address: shelter.address,
    openingHours: shelter.openingHours ?? '',
    publicPhone: (waiting ? waiting.publicPhone : shelter.publicPhone) ?? '',
    publicEmail: waiting?.publicEmail ?? shelter.publicEmail,
    description: shelter.description ?? '',
    interestEmails: shelter.interestEmails.join(', '),
  });
  const [matchEmails, setMatchEmails] = useState(shelter.matchEmailsEnabled);
  const [needs, setNeeds] = useState(() => shelter.needs.map((need) => needRow(need)));
  /**
   * The form as it was last read or saved. Only what differs from it is sent:
   * anything else may be what a colleague asked for, and is not ours to ask.
   */
  const [untouched, setUntouched] = useState({ ...values, matchEmails, needs: shelter.needs });
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string>();
  /** The API takes only addresses of members, or the public one. */
  const [strangers, setStrangers] = useState(false);

  const field = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => {
      setSaved(false);
      if (key === 'interestEmails') setStrangers(false);
      setValues((old) => ({ ...old, [key]: event.target.value }));
    },
  });

  const phone = values.publicPhone.trim() ? phoneOf(values.publicPhone) : null;
  const recipients = emailList(values.interestEmails);
  const wanted = needsOf(needs);

  // What cannot be published yet is left as it was, rather than shown half written.
  const draft: ProfileDraft = {
    name: values.name.trim() || shelter.name,
    kind: waiting?.kind ?? shelter.kind,
    address: values.address.trim() || shelter.address,
    openingHours: values.openingHours.trim() || null,
    publicPhone: phone === undefined ? shelter.publicPhone : phone,
    publicEmail: emailOf(values.publicEmail) ?? shelter.publicEmail,
    description: values.description.trim() || null,
    needs: needs.filter(({ title, detail }) => title.trim() || detail.trim()),
  };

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
      !recipients ||
      !wanted
    ) {
      return;
    }
    setBusy(true);
    const changes: UpdateShelter = {};
    const touched = (key: keyof typeof values) => values[key] !== untouched[key];
    if (touched('name')) changes.name = values.name;
    if (touched('address')) changes.address = values.address;
    if (touched('openingHours')) changes.openingHours = values.openingHours.trim() || null;
    if (touched('publicPhone')) changes.publicPhone = phone;
    if (touched('publicEmail')) changes.publicEmail = publicEmail;
    if (touched('description')) changes.description = values.description.trim() || null;
    if (touched('interestEmails')) changes.interestEmails = recipients;
    if (matchEmails !== untouched.matchEmails) changes.matchEmailsEnabled = matchEmails;
    if (JSON.stringify(wanted) !== JSON.stringify(untouched.needs)) changes.needs = wanted;
    try {
      onSaved(await updateShelter(shelter.id, changes));
      setUntouched({ ...values, matchEmails, needs: wanted });
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.details.some((each) => each.code === 'not_a_member')) {
        setStrangers(true);
      }
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setProblem(undefined);
    try {
      const next = await withdrawShelterChange(shelter.id);
      const published = {
        name: next.name,
        publicPhone: next.publicPhone ?? '',
        publicEmail: next.publicEmail,
      };
      setValues((old) => ({ ...old, ...published }));
      setUntouched((old) => ({ ...old, ...published }));
      setSaved(false);
      onSaved(next);
    } catch (error) {
      setProblem(errorText(error));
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
      {waiting && (
        <section className={styles.pending} aria-labelledby="pending-title">
          <h2 id="pending-title">{t('pendingTitle')}</h2>
          <p>{t('pendingLead')}</p>
          <dl>
            {(
              [
                ['shelterName', shelter.name, waiting.name],
                ['publicEmail', shelter.publicEmail, waiting.publicEmail],
                ['publicPhone', shelter.publicPhone, waiting.publicPhone],
              ] as const
            )
              .filter(([, now, asked]) => now !== asked)
              .map(([label, now, next]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>
                    {t('pendingValue', {
                      next: next ?? t('pendingNone'),
                      now: now ?? t('pendingNone'),
                    })}
                  </dd>
                </div>
              ))}
            {waiting.kind !== shelter.kind && (
              <div>
                <dt>{t('pendingKind')}</dt>
                <dd>
                  {t('pendingValue', {
                    next: t(`kind.${waiting.kind}`),
                    now: t(`kind.${shelter.kind}`),
                  })}
                </dd>
              </div>
            )}
          </dl>
          <Button variant="secondary" onClick={() => void withdraw()}>
            {t('pendingWithdraw')}
          </Button>
        </section>
      )}
      <p className={styles.muted}>{t('reviewed')}</p>
      <div className={styles.profile}>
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
          <TextField
            multiline
            label={t('description')}
            maxLength={1000}
            {...field('description')}
          />
          <NeedsEditor
            needs={needs}
            asked={asked}
            onChange={(next) => {
              setSaved(false);
              setNeeds(next);
            }}
          />
          <TextField
            label={t('interestEmails')}
            hint={t('interestEmailsHint')}
            error={
              strangers
                ? t('emailsNotMembers')
                : asked && !recipients
                  ? t('emailsInvalid')
                  : undefined
            }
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
            {saved ? t(shelter.pendingChange ? 'savedPending' : 'saved') : ''}
          </p>
        </form>
        <ProfilePreview shelterId={shelter.id} draft={draft} />
      </div>
    </div>
  );
}
