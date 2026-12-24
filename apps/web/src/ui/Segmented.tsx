'use client';

import { useId } from 'react';
import styles from './Segmented.module.css';

interface Props<Value extends string> {
  /** Names the group; it is read out but not drawn. */
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** One answer of a few, as native radios: the arrow keys work on their own. */
export function Segmented<Value extends string>({ label, options, value, onChange }: Props<Value>) {
  const groupId = useId();

  return (
    <fieldset className={styles.segmented}>
      <legend className="visually-hidden">{label}</legend>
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
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
