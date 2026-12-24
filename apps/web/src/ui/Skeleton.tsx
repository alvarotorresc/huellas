import styles from './Skeleton.module.css';

/** A still placeholder: nothing shimmers in a loop. */
export function Skeleton({
  width,
  height,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <span
      className={[styles.skeleton, className].filter(Boolean).join(' ')}
      style={{ width, height }}
    />
  );
}
