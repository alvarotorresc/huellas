'use client';

import { X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { enter } from './motion';
import styles from './Toast.module.css';

export interface ToastMessage {
  /** A new id is a new message. */
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface Props {
  toast: ToastMessage | null;
  onDismiss: () => void;
  /** News arriving while the app is open come from above. */
  placement?: 'top' | 'bottom';
  className?: string;
}

const DISMISS_PX = 70;

/**
 * A short notice with a way to undo. It does not expire: it leaves when used,
 * when swiped away or when the screen changes. The region stays mounted so that
 * a screen reader announces what appears in it.
 */
export function ToastRegion({ toast, onDismiss, placement = 'bottom', className }: Props) {
  return (
    <div
      role="status"
      className={[styles.region, styles[placement], className].filter(Boolean).join(' ')}
    >
      {toast && <Toast key={toast.id} toast={toast} onDismiss={onDismiss} placement={placement} />}
    </div>
  );
}

function Toast({
  toast,
  onDismiss,
  placement,
}: {
  toast: ToastMessage;
  onDismiss: () => void;
  placement: 'top' | 'bottom';
}) {
  const t = useTranslations('common');
  const ref = useRef<HTMLDivElement>(null);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    const from = placement === 'top' ? 'translateY(-24px)' : 'translateY(24px)';
    enter(ref.current, { transform: from, opacity: 0 }, { duration: 200 });
  }, [placement]);

  const offset = (event: PointerEvent) => event.clientX - (startRef.current ?? event.clientX);

  const down = (event: PointerEvent) => {
    if ((event.target as Element).closest('button')) return;
    startRef.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: PointerEvent) => {
    if (startRef.current === null || !ref.current) return;
    const dx = offset(event);
    ref.current.style.transition = 'none';
    ref.current.style.transform = `translateX(${dx}px)`;
    ref.current.style.opacity = String(1 - Math.min(0.8, Math.abs(dx) / 260));
  };

  const up = (event: PointerEvent) => {
    if (startRef.current === null || !ref.current) return;
    const dx = offset(event);
    startRef.current = null;
    if (Math.abs(dx) > DISMISS_PX) {
      onDismiss();
      return;
    }
    ref.current.removeAttribute('style');
  };

  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onDismiss();
  };

  return (
    <div
      ref={ref}
      className={styles.toast}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <span>{toast.message}</span>
      {toast.actionLabel ? (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            onDismiss();
            toast.onAction?.();
          }}
        >
          {toast.actionLabel}
        </button>
      ) : (
        <button type="button" className={styles.action} aria-label={t('close')} onClick={onDismiss}>
          <X weight="bold" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
