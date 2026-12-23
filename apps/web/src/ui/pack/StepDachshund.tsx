import { PackCharacter } from './PackCharacter';
import styles from './StepDachshund.module.css';

/** How much the back grows with each step of a form, in drawing units. */
const PER_STEP = 44;

/** Progress through a form, as a longer dog. The step is also written above. */
export function StepDachshund({ step, tall = false }: { step: number; tall?: boolean }) {
  return (
    <div className={tall ? styles.tall : styles.short} aria-hidden="true">
      <PackCharacter character="dachshund" stretch={(step - 1) * PER_STEP} look={[0.3, 0.9]} />
    </div>
  );
}
