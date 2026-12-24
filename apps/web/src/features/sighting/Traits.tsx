'use client';

// What helps to recognise it. All of it can be skipped.
import { CaretDown, CaretUp } from '@phosphor-icons/react/dist/ssr';
import {
  CATALOG_TEXTS,
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  SEXES,
  SIZES,
} from '@levy/shared';
import type {
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  Locale,
  Mark,
  Sex,
  Size,
} from '@levy/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChipGroup } from '../../ui/ChipGroup';
import { ColorPicker } from '../../ui/ColorPicker';
import { MarksPicker } from '../../ui/MarksPicker';
import styles from './Sighting.module.css';

export interface TraitValues {
  colors: Color[];
  size?: Size;
  sex?: Sex;
  coatLength?: CoatLength;
  collar?: CollarStatus;
  collarColor?: CollarColor;
  marks: Mark[];
  noMarksSeen: boolean;
}

interface Props {
  value: TraitValues;
  onChange: (changes: Partial<TraitValues>) => void;
  /** Colours and size are asked in sight, for whoever needs both to publish. */
  essentials?: boolean;
  /** Nothing is marked until it is answered. */
  plain?: boolean;
  /** An animal of one's own: it is `plain`, and nobody says that they did not notice. */
  own?: boolean;
  moreLabel?: string;
  /** Further questions, folded away with the rest. */
  children?: ReactNode;
}

/**
 * A question with its answers and the one for "I do not know". When it is `plain`, that
 * one waits until there is an answer to take back; without words for it, there is none.
 */
export function Choice<Key extends string>({
  label,
  values,
  texts,
  absent,
  value,
  onChange,
  plain = false,
}: {
  label: string;
  values: readonly Key[];
  texts: Record<Key, string>;
  absent?: string;
  plain?: boolean;
  value: Key | undefined;
  onChange: (value: Key | undefined) => void;
}) {
  return (
    <ChipGroup
      label={label}
      showLabel
      value={value ?? (plain ? undefined : '')}
      onChange={(next) => onChange(next === '' ? undefined : next)}
      options={[
        ...values.map((key) => ({ value: key, label: texts[key] })),
        ...(absent && (value || !plain) ? [{ value: '' as const, label: absent }] : []),
      ]}
    />
  );
}

export function Traits(props: Props) {
  const { value, onChange, essentials = false, own = false, moreLabel, children } = props;
  const plain = own || props.plain;
  const t = useTranslations('sighting');
  const choice = useTranslations('choice');
  const texts = CATALOG_TEXTS[useLocale() as Locale];
  const [open, setOpen] = useState(false);
  const unsure = (absent: string) => (own ? choice('unknown') : absent);
  const Caret = open ? CaretUp : CaretDown;

  const basics = (
    <>
      <ColorPicker plain={plain} value={value.colors} onChange={(colors) => onChange({ colors })} />
      <Choice
        plain={plain}
        label={t('size')}
        values={SIZES}
        texts={texts.sizes.values}
        absent={unsure(texts.sizes.absent)}
        value={value.size}
        onChange={(size) => onChange({ size })}
      />
    </>
  );

  return (
    <div className={styles.traits}>
      {essentials && <div className={styles.essentials}>{basics}</div>}
      <button
        type="button"
        className={styles.more}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {moreLabel ?? t('more')}
        <Caret weight="bold" aria-hidden="true" />
      </button>
      {open && (
        <div className={styles.traitList}>
          {!essentials && basics}
          <Choice
            plain={plain}
            label={t('coat')}
            values={COAT_LENGTHS}
            texts={texts.coatLengths.values}
            absent={unsure(texts.coatLengths.absent)}
            value={value.coatLength}
            onChange={(coatLength) => onChange({ coatLength })}
          />
          <Choice
            plain={plain}
            label={t('sex')}
            values={SEXES}
            texts={texts.sexes.values}
            absent={unsure(texts.sexes.absent)}
            value={value.sex}
            onChange={(sex) => onChange({ sex })}
          />
          <Choice
            plain={plain}
            label={t('collar')}
            values={COLLAR_STATUSES}
            texts={texts.collar.values}
            absent={unsure(texts.collar.absent)}
            value={value.collar}
            onChange={(collar) => onChange({ collar, collarColor: undefined })}
          />
          {value.collar === 'YES' && (
            <Choice
              plain={plain}
              label={t('collarColor')}
              values={COLLAR_COLORS}
              texts={texts.collarColors.values}
              absent={unsure(texts.collarColors.absent)}
              value={value.collarColor}
              onChange={(collarColor) => onChange({ collarColor })}
            />
          )}
          <MarksPicker
            own={own}
            value={{ marks: value.marks, noMarksSeen: value.noMarksSeen }}
            onChange={onChange}
          />
          {children}
        </div>
      )}
    </div>
  );
}
