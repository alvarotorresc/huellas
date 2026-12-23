import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';

/** Placeholder page, without any design, that both builds render. */
export function HomeView() {
  const t = useTranslations('home');

  return (
    <main>
      <h1>{appConfig.displayName}</h1>
      <p>{t('status', { appName: appConfig.displayName })}</p>
      <p>{t('build', { target: process.env.BUILD_TARGET ?? 'server' })}</p>
    </main>
  );
}
