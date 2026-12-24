'use client';

// On a phone every filter lives behind one button, which says how many are on.
import { FunnelSimple, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, IconButton } from '../../ui/Button';
import { enter, EASE_SHEET } from '../../ui/motion';
import styles from './Explore.module.css';

interface Props {
  /** How many filters are narrowing the list. */
  active: number;
  /** What closing the sheet shows, in words: "12 animals in this zone". */
  result: string;
  onClear: () => void;
  children: ReactNode;
}

export function FiltersDialog({ active, result, onClear, children }: Props) {
  const t = useTranslations('explore');
  const common = useTranslations('common');
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const openedRef = useRef(false);

  // The sheet leaves the page when it closes, so the browser cannot give the
  // focus back to the button that opened it.
  useEffect(() => {
    if (open) openedRef.current = true;
    else if (openedRef.current) openerRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    enter(dialog, { transform: 'translateY(100%)' }, { duration: 300, easing: EASE_SHEET });
  }, [open]);

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className={styles.filtersButton}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FunnelSimple weight="bold" aria-hidden="true" />
        {active ? t('filtersOn', { count: active }) : t('filters')}
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-label={t('filters')}
          onClose={() => setOpen(false)}
          // A tap outside the sheet closes it, as it does on a phone.
          onClick={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <div className={styles.dialogBody}>
            <div className={styles.dialogHead}>
              <h2>{t('filters')}</h2>
              <IconButton label={common('close')} onClick={() => setOpen(false)}>
                <X weight="bold" aria-hidden="true" />
              </IconButton>
            </div>
            {children}
            <div className={styles.dialogFoot}>
              <Button onClick={() => setOpen(false)}>{t('show', { result })}</Button>
              {active > 0 && (
                <Button variant="text" onClick={onClear}>
                  {t('clear')}
                </Button>
              )}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
