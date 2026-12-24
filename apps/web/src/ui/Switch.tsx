'use client';

import styles from './Switch.module.css';

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Says what the current position means. */
  detail?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, detail, disabled }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={styles.row}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span>
        <span className={styles.label}>{label}</span>
        {detail && <span className={styles.detail}>{detail}</span>}
      </span>
      <span className={styles.track} aria-hidden="true" />
    </button>
  );
}
