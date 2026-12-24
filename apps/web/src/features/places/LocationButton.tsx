'use client';

// The only place that asks the device where it is, and only when pressed.
import { Crosshair } from '@phosphor-icons/react/dist/ssr';
import type { LatLng } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { currentPosition, LocationError } from '../../geo/location';
import type { LocationProblem } from '../../geo/location';
import { Button } from '../../ui/Button';
import styles from './LocationButton.module.css';

interface Props {
  onLocated: (point: LatLng) => void;
  label?: string;
  variant?: 'primary' | 'secondary';
}

export function LocationButton({ onLocated, label, variant = 'primary' }: Props) {
  const t = useTranslations('place');
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<LocationProblem | null>(null);

  const locate = async () => {
    setLocating(true);
    setProblem(null);
    try {
      onLocated(await currentPosition());
    } catch (error) {
      setProblem(error instanceof LocationError ? error.problem : 'unavailable');
    } finally {
      setLocating(false);
    }
  };

  return (
    <div>
      <Button
        variant={variant}
        loading={locating}
        loadingLabel={t('locating')}
        icon={<Crosshair weight="bold" aria-hidden="true" />}
        onClick={() => void locate()}
      >
        {label ?? t('useLocation')}
      </Button>
      <p role="alert" className={styles.problem}>
        {problem && t(problem)}
      </p>
    </div>
  );
}
