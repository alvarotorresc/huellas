import { useTranslations } from 'next-intl';

export function NotFoundView() {
  const t = useTranslations('notFound');

  return (
    <main>
      <h1>{t('title')}</h1>
    </main>
  );
}
