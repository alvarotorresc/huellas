'use client';

import { CATALOG_TEXTS, MARKS } from '@huellas/shared';
import type { Locale, Mark } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import styles from './MarksPicker.module.css';
import { ToggleChip } from './ToggleChip';

export interface Marks {
  marks: Mark[];
  /** The person looked and saw none, which is not the same as not saying. */
  noMarksSeen: boolean;
}

interface Props {
  value: Marks;
  onChange: (value: Marks) => void;
}

export function MarksPicker({ value, onChange }: Props) {
  const t = useTranslations('choice');
  const texts = CATALOG_TEXTS[useLocale() as Locale].marks;

  return (
    <fieldset className={styles.picker}>
      <legend className={styles.legend}>{t('marks')}</legend>
      <div className={styles.list}>
        {MARKS.map((mark) => (
          <ToggleChip
            key={mark}
            pressed={value.marks.includes(mark)}
            onChange={(pressed) =>
              onChange({
                marks: pressed ? [...value.marks, mark] : value.marks.filter((m) => m !== mark),
                noMarksSeen: false,
              })
            }
          >
            {texts.values[mark]}
          </ToggleChip>
        ))}
        <ToggleChip
          pressed={value.noMarksSeen}
          onChange={(noMarksSeen) => onChange({ marks: [], noMarksSeen })}
        >
          {texts.none}
        </ToggleChip>
      </div>
    </fieldset>
  );
}
