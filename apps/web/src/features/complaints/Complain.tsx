'use client';

// The way to report a report, a sighting, a shelter or an adoption: quiet until it
// is asked for, a reason and, if wanted, a few words.
import { COMPLAINT_DETAILS_MAX, FINDER_COMPLAINT_REASONS, CATALOG_TEXTS } from '@huellas/shared';
import type { ComplaintInput } from '@huellas/shared';
import { Flag } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { fileComplaint } from '../../api/complaints';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { TextField } from '../../ui/TextField';
import { useSession } from '../account/useSession';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import styles from './Complain.module.css';

export type ComplaintTarget = Pick<
  ComplaintInput,
  'reportCode' | 'sightingId' | 'shelterId' | 'adoptionCode'
>;

type Kind = 'report' | 'sighting' | 'shelter' | 'listing';
const kindOf = (target: ComplaintTarget): Kind =>
  target.reportCode
    ? 'report'
    : target.sightingId
      ? 'sighting'
      : target.shelterId
        ? 'shelter'
        : 'listing';

export function Complain({ target }: { target: ComplaintTarget }) {
  const t = useTranslations('complain');
  const ready = useHydrated();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);

  // Without scripts there is nothing it could do.
  if (!ready) return null;
  if (sent) {
    return (
      <p role="status" className={styles.sent}>
        {t('sent')}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" className={styles.open} onClick={() => setOpen(true)}>
        <Flag weight="bold" aria-hidden="true" />
        {t(`open.${kindOf(target)}`)}
      </button>
    );
  }
  return <Form target={target} onSent={() => setSent(true)} onCancel={() => setOpen(false)} />;
}

function Form({
  target,
  onSent,
  onCancel,
}: {
  target: ComplaintTarget;
  onSent: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('complain');
  const locale = useLocale();
  const session = useSession();
  const errorText = useErrorText();
  const [reason, setReason] = useState<(typeof FINDER_COMPLAINT_REASONS)[number]>();
  const [details, setDetails] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => titleRef.current?.focus(), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      const words = details.trim();
      await fileComplaint(
        { ...target, reason, ...(words && { details: words }) },
        key,
        Boolean(session),
      );
      onSent();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  // What changes is another report, which the server must not take for the first.
  const changed = () => {
    setKey(crypto.randomUUID());
    setProblem(undefined);
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <h2 ref={titleRef} tabIndex={-1}>
        {t(`title.${kindOf(target)}`)}
      </h2>
      <p>{t('lead')}</p>
      <ChipGroup
        label={t('reason')}
        showLabel
        value={reason}
        onChange={(value) => {
          setReason(value);
          setMissing(false);
          changed();
        }}
        options={FINDER_COMPLAINT_REASONS.map((value) => ({
          value,
          label: CATALOG_TEXTS[locale].complaintReasons[value],
        }))}
      />
      <p role="alert" className={styles.problem}>
        {missing ? t('reasonMissing') : ''}
      </p>
      <TextField
        multiline
        label={t('details')}
        value={details}
        maxLength={COMPLAINT_DETAILS_MAX}
        onChange={(event) => {
          setDetails(event.target.value);
          changed();
        }}
      />
      <p role="alert" className={styles.problem}>
        {problem}
      </p>
      <Button type="submit" loading={busy} loadingLabel={t('sending')}>
        {t('send')}
      </Button>
      <Button variant="text" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </form>
  );
}
