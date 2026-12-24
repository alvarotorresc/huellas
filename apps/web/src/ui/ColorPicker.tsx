'use client';

import { Check } from '@phosphor-icons/react/dist/ssr';
import { CATALOG_TEXTS, COLORS, catalog } from '@huellas/shared';
import type { Color, Locale } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import styles from './ColorPicker.module.css';
import { ToggleChip } from './ToggleChip';

interface Props {
  value: Color[];
  onChange: (value: Color[]) => void;
  /** Without the answer "I could not say", where it is not one or goes without saying. */
  plain?: boolean;
}

/** The colours of the shared catalogue, chosen by looking at them. */
export function ColorPicker({ value, onChange, plain = false }: Props) {
  const t = useTranslations('choice');
  const texts = CATALOG_TEXTS[useLocale() as Locale].colors;
  const noteId = useId();
  const max = catalog.colors.max;
  const full = value.length >= max;

  const toggle = (color: Color) =>
    onChange(value.includes(color) ? value.filter((c) => c !== color) : [...value, color]);

  return (
    <fieldset className={styles.picker} aria-describedby={noteId}>
      <legend className={styles.legend}>{t('colors')}</legend>
      <p id={noteId} className={styles.note}>
        {t('maxColors', { max })}
      </p>
      <div className={styles.grid}>
        {COLORS.map((color) => {
          const pressed = value.includes(color);
          return (
            <button
              key={color}
              type="button"
              className={styles.option}
              aria-pressed={pressed}
              disabled={!pressed && full}
              onClick={() => toggle(color)}
            >
              <span className={styles.swatch} data-color={color} aria-hidden="true">
                <Check weight="bold" />
              </span>
              {texts.values[color]}
            </button>
          );
        })}
        {!plain && (
          <ToggleChip pressed={value.length === 0} onChange={() => onChange([])}>
            {texts.absent}
          </ToggleChip>
        )}
      </div>
    </fieldset>
  );
}
