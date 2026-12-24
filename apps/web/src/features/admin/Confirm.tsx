'use client';

// The second step of every decision: what will happen, who is told and, when it is
// written down, why. Nothing happens with a single tap.
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import styles from './Admin.module.css';
import { needsSecondFactor } from './Failure';
import { SecondFactor } from './SecondFactor';

interface Props {
  title: string;
  /** What will happen and who will hear of it. */
  effects: string;
  confirmLabel: string;
  /** Asked for when the decision is recorded with a reason. */
  note?: { label: string; hint?: string };
  onConfirm: (note: string) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}

export function Confirm(props: Props) {
  const { title, effects, confirmLabel, note, onConfirm, onCancel, children } = props;
  const t = useTranslations('admin');
  const errorText = useErrorText();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>();
  const [missing, setMissing] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // What was pressed has gone: whoever reads with the ears is brought here.
  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (note && !text.trim()) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await onConfirm(text.trim());
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.confirm} onSubmit={(event) => void submit(event)} noValidate>
      <h3 ref={titleRef} tabIndex={-1}>
        {title}
      </h3>
      <p>{effects}</p>
      {children}
      {note && (
        <TextField
          multiline
          label={note.label}
          hint={note.hint}
          value={text}
          maxLength={500}
          error={missing ? t('noteMissing') : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setMissing(false);
          }}
        />
      )}
      {needsSecondFactor(problem) ? (
        <SecondFactor onDone={() => setProblem(undefined)} />
      ) : (
        <>
          <p role="alert" className={styles.problem}>
            {problem === undefined ? '' : errorText(problem)}
          </p>
          <Button type="submit" loading={busy}>
            {confirmLabel}
          </Button>
        </>
      )}
      <Button variant="secondary" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </form>
  );
}
