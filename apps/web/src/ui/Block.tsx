// The design is a conversation: a salmon block asks in large type, what you
// already answered sits on it, and you reply below.
import { ArrowLeft, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import styles from './Block.module.css';
import { IconButton } from './Button';

export function Block({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={[styles.block, className].filter(Boolean).join(' ')} data-surface="block">
      {children}
    </div>
  );
}

interface TopBarProps {
  onBack?: () => void;
  onClose?: () => void;
  step?: { step: number; total: number };
}

export function TopBar({ onBack, onClose, step }: TopBarProps) {
  const t = useTranslations('common');

  return (
    <div className={styles.bar}>
      {onBack && (
        <IconButton label={t('back')} onClick={onBack} data-back>
          <ArrowLeft weight="bold" aria-hidden="true" />
        </IconButton>
      )}
      {step && <p className={styles.step}>{t('step', step)}</p>}
      {onClose && (
        <IconButton label={t('close')} className={styles.close} onClick={onClose}>
          <X weight="bold" aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

interface AnswerProps {
  /** A small photo or an icon. */
  media: ReactNode;
  label: string;
  onClick: () => void;
}

/** Something you already answered. Pressing it goes back to change it. */
export function AnswerChip({ media, label, onClick }: AnswerProps) {
  const t = useTranslations('common');

  return (
    <button
      type="button"
      className={styles.answer}
      aria-label={t('changeAnswer', { answer: label })}
      onClick={onClick}
    >
      <span className={styles.media} aria-hidden="true">
        {media}
      </span>
      {label}
    </button>
  );
}

export function Question({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.question}>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}
