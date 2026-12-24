'use client';

// One step of a form: the question, what is asked and the way back beside the way on.
// When something is missing, the reader is taken to the first thing to put right.
import { ArrowLeft } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { StepHead } from '../shell/FlowFrame';
import styles from './StepForm.module.css';

interface Props {
  title: string;
  lead?: string;
  onBack?: () => void;
  /** Goes on, or shows what is missing next to its question. */
  onNext: () => void;
  /** The button that submits. */
  action: ReactNode;
  children: ReactNode;
}

/** What has to be put right first, whether a field or a question with several answers. */
function firstProblem(form: HTMLFormElement): HTMLElement | null {
  const mark = form.querySelector<HTMLElement>('[aria-invalid="true"], [data-problem]');
  if (!mark?.hasAttribute('data-problem')) return mark;
  const field = mark.closest('[data-field]');
  return (
    field?.querySelector<HTMLElement>('input:checked') ??
    field?.querySelector<HTMLElement>('input, textarea, button') ??
    null
  );
}

export function StepForm({ title, lead, onBack, onNext, action, children }: Props) {
  const t = useTranslations('flow');
  const formRef = useRef<HTMLFormElement>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const field = tries > 0 && formRef.current && firstProblem(formRef.current);
    if (!field) return;
    // In the middle, clear of the header and of the buttons at the foot of a phone.
    field.scrollIntoView?.({ block: 'center' });
    field.focus({ preventScroll: true });
  }, [tries]);

  return (
    <form
      ref={formRef}
      className={styles.step}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTries((before) => before + 1);
        onNext();
      }}
    >
      <StepHead title={title}>{lead}</StepHead>
      {children}
      <div className={styles.actions}>
        {onBack && (
          <Button
            variant="secondary"
            inline
            icon={<ArrowLeft weight="bold" aria-hidden="true" />}
            onClick={onBack}
            data-back
          >
            {t('back')}
          </Button>
        )}
        {action}
      </div>
    </form>
  );
}
