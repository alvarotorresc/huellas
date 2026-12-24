'use client';

import { LockSimple, WarningCircle } from '@phosphor-icons/react/dist/ssr';
import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { Spinner } from './Spinner';
import styles from './TextField.module.css';

interface Common {
  label: string;
  hint?: ReactNode;
  /** The hint says who will see what is typed. */
  privateHint?: boolean;
  error?: string;
  /** What is being checked, while it is being checked. */
  pending?: string;
}

type Props = Common &
  (
    | ({ multiline?: false; ref?: Ref<HTMLInputElement> } & InputHTMLAttributes<HTMLInputElement>)
    | ({
        multiline: true;
        ref?: Ref<HTMLTextAreaElement>;
      } & TextareaHTMLAttributes<HTMLTextAreaElement>)
  );

export function TextField(props: Props) {
  const { label, hint, privateHint, error, pending, multiline, className, ...rest } = props;
  const generatedId = useId();
  const id = rest.id ?? generatedId;
  const noteId = `${id}-note`;
  const note = error ?? pending ?? hint;
  const control = {
    ...rest,
    id,
    className: styles.control,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': note ? noteId : undefined,
    'aria-busy': pending ? true : undefined,
  };

  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.box}>
        {multiline ? (
          <textarea rows={3} {...(control as TextareaHTMLAttributes<HTMLTextAreaElement>)} />
        ) : (
          <input {...(control as InputHTMLAttributes<HTMLInputElement>)} />
        )}
        {pending && (
          <span className={styles.spinner}>
            <Spinner />
          </span>
        )}
      </div>
      {note && (
        <p
          id={noteId}
          className={error ? styles.error : styles.note}
          role={error ? 'alert' : undefined}
        >
          {error ? (
            <WarningCircle weight="bold" aria-hidden="true" />
          ) : (
            privateHint && !pending && <LockSimple weight="bold" aria-hidden="true" />
          )}
          <span>{note}</span>
        </p>
      )}
    </div>
  );
}
