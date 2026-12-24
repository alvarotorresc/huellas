'use client';

// Asked where it makes sense, never on arriving: after publishing a loss, or with
// a zone to hear about. A refusal and an iPhone get told what to do instead.
import { appConfig } from '@huellas/shared';
import { BellRinging, Export, PlusSquare } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Button } from '../../ui/Button';
import { useDeviceNotifications } from '../../platform/NotificationsContext';
import { useSession } from '../account/useSession';
import styles from './Notifications.module.css';
import { useNotifications } from './useNotifications';

/** What they are for, here. `account` also offers to turn them off. */
export type PushReason = 'report' | 'zones' | 'account';

export function PushPrompt({ reason }: { reason: PushReason }) {
  const t = useTranslations('push');
  const session = useSession();
  const { state, busy, failed, enable, disable } = useNotifications();
  const { explain, settings } = useDeviceNotifications();
  const brand = appConfig.displayName;

  if (!session || state === undefined) return null;
  // Where nothing can be done, only the zones need to say so.
  if (state === 'unsupported' && reason === 'report') return null;
  if (state === 'on' && reason !== 'account') return null;

  return (
    <section className={styles.prompt} aria-labelledby={`push-${reason}`}>
      <h2 id={`push-${reason}`}>
        <BellRinging weight="bold" aria-hidden="true" />
        {t(state === 'on' ? 'onTitle' : state === 'ask' ? 'title' : 'offTitle')}
      </h2>
      {state === 'ask' && (
        <>
          <p>{t(`why.${reason}`)}</p>
          <Button loading={busy} loadingLabel={t('asking')} onClick={() => void enable()}>
            {t('enable')}
          </Button>
        </>
      )}
      {state === 'on' && (
        <>
          <p>{t('on')}</p>
          <Button variant="secondary" loading={busy} onClick={() => void disable()}>
            {t('disable')}
          </Button>
        </>
      )}
      {state === 'denied' && (
        <>
          <p>{explain?.denied ?? t('denied')}</p>
          <p>{t(`fallback.${reason}`)}</p>
          {settings && (
            <Button variant="secondary" onClick={settings.open}>
              {settings.label}
            </Button>
          )}
        </>
      )}
      {state === 'unsupported' && (
        <>
          <p>{explain?.unsupported ?? t('unsupported')}</p>
          <p>{t(`fallback.${reason}`)}</p>
        </>
      )}
      {state === 'install' && (
        <>
          <p>{t('install', { brand })}</p>
          <ol className={styles.steps}>
            <li>
              <Export weight="bold" aria-hidden="true" />
              {t('installShare')}
            </li>
            <li>
              <PlusSquare weight="bold" aria-hidden="true" />
              {t('installAdd')}
            </li>
            <li>
              <BellRinging weight="bold" aria-hidden="true" />
              {t('installOpen', { brand })}
            </li>
          </ol>
          <p>{t(`fallback.${reason}`)}</p>
        </>
      )}
      <p role="alert" className={styles.error}>
        {failed && t('failed')}
      </p>
    </section>
  );
}
