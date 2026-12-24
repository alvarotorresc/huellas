'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './ChipGroup.module.css';

interface Props<Value extends string> {
  label: string;
  /** Draws the label; otherwise it is only read out. */
  showLabel?: boolean;
  /** The icon goes before the words, which say the same. */
  options: readonly { value: Value; label: string; icon?: ReactNode }[];
  value: Value | undefined;
  onChange: (value: Value) => void;
  className?: string;
}

/** One answer of several whose words are long: native radios that look like chips. */
export function ChipGroup<Value extends string>({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  className,
}: Props<Value>) {
  const groupId = useId();

  return (
    <fieldset className={[styles.group, className].filter(Boolean).join(' ')}>
      <legend className={showLabel ? styles.legend : 'visually-hidden'}>{label}</legend>
      <div className={styles.list}>
        {options.map((option) => (
          <label key={option.value} className={styles.option}>
            <input
              type="radio"
              className="visually-hidden"
              name={groupId}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icon && <i aria-hidden="true">{option.icon}</i>}
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
