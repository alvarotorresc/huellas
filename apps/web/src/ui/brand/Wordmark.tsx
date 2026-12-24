// The only place that draws the brand. The name and the logo are not decided
// yet: today it is the configured name set in the display face.
import { appConfig } from '@huellas/shared';
import styles from './Wordmark.module.css';

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={[styles.wordmark, className].filter(Boolean).join(' ')}>
      {appConfig.displayName}
    </span>
  );
}
