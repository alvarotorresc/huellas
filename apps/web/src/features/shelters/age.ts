import { useTranslations } from 'next-intl';

/** Months up to two years, years after. */
export function useAgeText() {
  const t = useTranslations('adoption');
  return (months: number): string =>
    months < 24 ? t('months', { count: months }) : t('years', { count: Math.floor(months / 12) });
}
