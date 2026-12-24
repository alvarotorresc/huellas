'use client';

// The number of an owner is not in the page: it is asked for when somebody wants it.
import type { LostReportPhone } from '@huellas/shared';
import { Phone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { ownerPhone } from '../../api/public';
import { Button, ButtonLink } from '../../ui/Button';
import { MoneyNotice } from '../../ui/Notice';
import { spokenPhone } from '../../ui/phone';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import styles from './Report.module.css';

export function PhoneReveal({ code }: { code: string }) {
  const t = useTranslations('report');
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
          <MoneyNotice />
          <ButtonLink icon={<Phone weight="fill" aria-hidden="true" />} href={`tel:${phone.phone}`}>
            {t('call', { phone: spokenPhone(phone.phone) })}
          </ButtonLink>
        </>
      ) : (
        <Button
          inline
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
