'use client';

// The number of an owner is not in the page: it is asked for when somebody wants it.
import { appConfig, formatText, WARNING_TEXTS } from '@huellas/shared';
import type { LostReportPhone } from '@huellas/shared';
import { HandPalm, Phone } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { ownerPhone } from '../../api/public';
import { Button } from '../../ui/Button';
import { spokenPhone } from '../../ui/phone';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import styles from './Report.module.css';

export function PhoneReveal({ code }: { code: string }) {
  const t = useTranslations('report');
  const locale = useLocale();
  const errorText = useErrorText();
  const [phone, setPhone] = useState<LostReportPhone>();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string>();
  // Without scripts a button would do nothing, so the page says it instead.
  const ready = useHydrated();

  if (!ready) {
    return (
      <noscript>
        <p className={styles.quiet}>{t('needsScript')}</p>
      </noscript>
    );
  }

  const ask = async () => {
    setAsking(true);
    setProblem(undefined);
    try {
      setPhone(await ownerPhone(code));
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.code === 'PHONE_NOT_AVAILABLE'
          ? t('phoneUnavailable')
          : errorText(error),
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className={styles.phone}>
      {phone ? (
        <>
          <p className={styles.scam}>
            <HandPalm weight="fill" aria-hidden="true" />
            {formatText(WARNING_TEXTS[locale][phone.scamWarningKey], {
              brand: appConfig.displayName,
            })}
          </p>
          <a className={styles.call} href={`tel:${phone.phone}`}>
            <Phone weight="fill" aria-hidden="true" />
            {t('call', { phone: spokenPhone(phone.phone) })}
          </a>
        </>
      ) : (
        <Button
          variant="secondary"
          loading={asking}
          loadingLabel={t('phoneLoading')}
          icon={<Phone weight="bold" aria-hidden="true" />}
          onClick={() => void ask()}
        >
          {t('showPhone')}
        </Button>
      )}
      <p role="alert">{problem}</p>
    </div>
  );
}
