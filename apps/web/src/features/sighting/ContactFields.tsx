'use client';

// A way to reach whoever saw it, and who will see what they leave.
import { Check, X } from '@phosphor-icons/react/dist/ssr';
import { CATALOG_TEXTS, CURRENT_LOCATIONS, WARNING_TEXTS } from '@huellas/shared';
import type { CurrentLocation, Locale } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { ContactProblem } from '../../drafts/payload';
import { ChipGroup } from '../../ui/ChipGroup';
import { TextField } from '../../ui/TextField';
import styles from './Sighting.module.css';

interface Props {
  inCustody: boolean;
  phone: string;
  email: string;
  currentLocation?: CurrentLocation;
  onChange: (changes: {
    phone?: string;
    email?: string;
    currentLocation?: CurrentLocation;
  }) => void;
  /** Shown once they try to go on. */
  problem: ContactProblem;
  missingLocation: boolean;
  /** Says what is lost by leaving nothing, while publishing. */
  explain?: boolean;
  /** Without it only "where is it now" is asked. */
  contact?: boolean;
}

export function ContactFields(props: Props) {
  const { inCustody, phone, email, currentLocation, onChange, problem, missingLocation } = props;
  const { explain = false, contact = true } = props;
  const t = useTranslations('sighting');
  const locale = useLocale() as Locale;
  const locations = CATALOG_TEXTS[locale].currentLocations;

  return (
    <>
      {inCustody && (
        <div>
          <ChipGroup
            label={t('current')}
            showLabel
            value={currentLocation}
            onChange={(next) => onChange({ currentLocation: next })}
            options={CURRENT_LOCATIONS.map((value) => ({ value, label: locations[value] }))}
          />
          <p role="alert" className={styles.error}>
            {missingLocation && t('currentMissing')}
          </p>
        </div>
      )}
      {contact && (
        <>
          <TextField
            type="tel"
            label={t(inCustody ? 'phoneRequired' : 'phone')}
            value={phone}
            autoComplete="tel"
            inputMode="tel"
            enterKeyHint="next"
            error={
              problem === 'phone'
                ? t('phoneInvalid')
                : problem === 'required'
                  ? t('contactRequired')
                  : undefined
            }
            onChange={(event) => onChange({ phone: event.target.value })}
          />
          {/* Whoever has the animal can only be asked first, or take a yes back, by email. */}
          {inCustody && !email.trim() && (
            <p className={styles.invite}>{WARNING_TEXTS[locale].LEAVE_AN_EMAIL_TOO}</p>
          )}
          <TextField
            type="email"
            label={t('email')}
            value={email}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="send"
            hint={t('privacy')}
            privateHint
            error={problem === 'email' ? t('emailInvalid') : undefined}
            onChange={(event) => onChange({ email: event.target.value })}
          />
        </>
      )}
      {explain && !inCustody && !phone.trim() && !email.trim() && (
        <div className={styles.without}>
          <p>{t('without')}</p>
          <ul>
            <li>
              <Check weight="bold" aria-hidden="true" />
              {t('withoutOk')}
            </li>
            <li className={styles.lost}>
              <X weight="bold" aria-hidden="true" />
              {t('withoutAsk')}
            </li>
            <li className={styles.lost}>
              <X weight="bold" aria-hidden="true" />
              {t('withoutEdit')}
            </li>
          </ul>
        </div>
      )}
      {explain && !inCustody && phone.trim() && !email.trim() && (
        <p className={styles.hint}>{t('onlyPhone')}</p>
      )}
    </>
  );
}
