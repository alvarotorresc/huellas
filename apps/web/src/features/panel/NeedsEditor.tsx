'use client';

// What the shelter says it needs, one row each, in the order they are read.
import { SHELTER_NEED_LIMITS } from '@huellas/shared';
import type { ShelterNeed } from '@huellas/shared';
import { ArrowDown, ArrowUp, Plus, Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Button, IconButton } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import styles from './Panel.module.css';

/** A row of the form. `key` follows it while it is moved. */
export interface NeedRow extends ShelterNeed {
  key: number;
}

let rows = 0;
export const needRow = (need: ShelterNeed = { title: '', detail: '' }): NeedRow => ({
  ...need,
  key: (rows += 1),
});

/** What is sent: empty rows say nothing, and a half written one is `null`. */
export function needsOf(list: NeedRow[]): ShelterNeed[] | null {
  const written = list
    .map(({ title, detail }) => ({ title: title.trim(), detail: detail.trim() }))
    .filter(({ title, detail }) => title || detail);
  return written.every(({ title, detail }) => title && detail) ? written : null;
}

interface Props {
  needs: NeedRow[];
  onChange: (needs: NeedRow[]) => void;
  /** Once sending was tried, what is missing is said. */
  asked: boolean;
}

export function NeedsEditor({ needs, onChange, asked }: Props) {
  const t = useTranslations('panel');
  const listRef = useRef<HTMLOListElement>(null);
  /** Where the keyboard goes once the rows are drawn again. */
  const focusRef = useRef<string>(null);

  useEffect(() => {
    if (focusRef.current)
      listRef.current?.parentElement?.querySelector<HTMLElement>(focusRef.current)?.focus();
    focusRef.current = null;
  }, [needs]);

  const write = (key: number, changes: Partial<ShelterNeed>) =>
    onChange(needs.map((need) => (need.key === key ? { ...need, ...changes } : need)));

  const move = (index: number, by: -1 | 1) => {
    const moved = [...needs];
    const [need] = moved.splice(index, 1);
    moved.splice(index + by, 0, need!);
    const end = index + by === (by < 0 ? 0 : needs.length - 1);
    // At either end its button can do no more, so the other one takes its place.
    const way = by < 0 !== end ? 'up' : 'down';
    focusRef.current = `[data-row="${need!.key}"] [data-move="${way}"]`;
    onChange(moved);
  };

  const remove = (key: number) => {
    focusRef.current = '[data-add]';
    onChange(needs.filter((need) => need.key !== key));
  };

  const add = () => {
    const row = needRow();
    focusRef.current = `[data-row="${row.key}"] input`;
    onChange([...needs, row]);
  };

  return (
    <fieldset className={styles.needs}>
      <legend>{t('needsTitle')}</legend>
      <p className={styles.muted}>{t(needs.length > 0 ? 'needsHint' : 'needsNone')}</p>
      <ol ref={listRef}>
        {needs.map(({ key, title, detail }, index) => {
          const half = asked && Boolean(title.trim()) !== Boolean(detail.trim());
          const n = index + 1;
          return (
            <li key={key} data-row={key} aria-label={t('needRow', { n })}>
              <TextField
                label={t('needTitle')}
                maxLength={SHELTER_NEED_LIMITS.title}
                value={title}
                error={half && !title.trim() ? t('required') : undefined}
                onChange={(event) => write(key, { title: event.target.value })}
              />
              <TextField
                label={t('needDetail')}
                maxLength={SHELTER_NEED_LIMITS.detail}
                value={detail}
                error={half && !detail.trim() ? t('required') : undefined}
                onChange={(event) => write(key, { detail: event.target.value })}
              />
              <div className={styles.needActions}>
                <IconButton
                  label={t('needUp', { n })}
                  data-move="up"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp weight="bold" aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={t('needDown', { n })}
                  data-move="down"
                  disabled={index === needs.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown weight="bold" aria-hidden="true" />
                </IconButton>
                <IconButton label={t('needRemove', { n })} onClick={() => remove(key)}>
                  <Trash weight="bold" aria-hidden="true" />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ol>
      {needs.length < SHELTER_NEED_LIMITS.items && (
        <Button
          inline
          variant="secondary"
          data-add
          icon={<Plus weight="bold" aria-hidden="true" />}
          onClick={add}
        >
          {t('needAdd')}
        </Button>
      )}
    </fieldset>
  );
}
