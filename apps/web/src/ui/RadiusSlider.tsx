'use client';

import { limits } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useFeedback } from '../platform/FeedbackContext';
import styles from './RadiusSlider.module.css';

const { min, max } = limits.alertZoneRadiusMeters;

/** The steps an alert zone can have, in metres. */
export const RADIUS_STEPS = [min, 1000, 2000, 5000, max];

export function RadiusSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (meters: number) => void;
}) {
  const t = useTranslations('radius');
  const { vibrate } = useFeedback();
  const id = useId();
  const text = value < 1000 ? t('meters', { value }) : t('kilometers', { value: value / 1000 });

  return (
    <div>
      <div className={styles.head}>
        <label htmlFor={id}>{t('label')}</label>
        <output htmlFor={id}>{text}</output>
      </div>
      <input
        id={id}
        className={styles.range}
        type="range"
        min={0}
        max={RADIUS_STEPS.length - 1}
        step={1}
        value={Math.max(0, RADIUS_STEPS.indexOf(value))}
        aria-valuetext={text}
        onChange={(event) => {
          const next = RADIUS_STEPS[Number(event.target.value)];
          if (next === undefined || next === value) return;
          vibrate('tick');
          onChange(next);
        }}
      />
    </div>
  );
}
