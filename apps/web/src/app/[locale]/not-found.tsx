import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { NotFoundView } from '../../features/not-found/NotFoundView';

export default function PageNotFound() {
  const t = useTranslations('meta');

  return (
    <>
      <title>{t('notFoundTitle', { brand: appConfig.displayName })}</title>
      <NotFoundView />
    </>
  );
}
