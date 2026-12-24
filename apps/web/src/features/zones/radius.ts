import { useTranslations } from 'next-intl';

/** `500 m`, `2 km`. */
export function useRadiusText() {
  const t = useTranslations('radius');
  return (meters: number): string =>
    meters < 1000 ? t('meters', { value: meters }) : t('kilometers', { value: meters / 1000 });
}
