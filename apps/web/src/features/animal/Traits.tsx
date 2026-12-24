// A name and what it says, one under another: how to know an animal.
import styles from './Traits.module.css';

export function Traits({ rows }: { rows: readonly { label: string; value: string }[] }) {
  return (
    <dl className={styles.traits}>
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
