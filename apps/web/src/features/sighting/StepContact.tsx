'use client';

import { PaperPlaneTilt, Stethoscope } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { contactProblem } from '../../drafts/payload';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { OfflineBanner } from '../../ui/States';
import { useOnline } from '../shell/useMedia';
import { ContactFields } from './ContactFields';
import styles from './Sighting.module.css';
import { StepForm } from './StepForm';

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onSend: () => void;
  sending: boolean;
}

export function StepContact({ draft, update, onBack, onSend, sending }: Props) {
  const t = useTranslations('sighting');
  const online = useOnline();
  const [tried, setTried] = useState(false);
  const inCustody = draft.inCustody ?? false;
  const problem = contactProblem(draft);
  const missingLocation = inCustody && !draft.currentLocation;

  return (
    <StepForm
      title={t(inCustody ? 'step4Custody' : 'step4')}
      onBack={onBack}
      onNext={() => {
        setTried(true);
        if (!problem && !missingLocation) onSend();
      }}
      action={
        <Button
          type="submit"
          loading={sending}
          loadingLabel={t('sending')}
          icon={<PaperPlaneTilt weight="bold" aria-hidden="true" />}
        >
          {t('send')}
        </Button>
      }
    >
      <div className={styles.body}>
        <ContactFields
          explain
          inCustody={inCustody}
          phone={draft.phone}
          email={draft.email}
          currentLocation={draft.currentLocation}
          onChange={update}
          problem={tried ? problem : null}
          missingLocation={tried && missingLocation}
        />
        {inCustody && (
          <Notice icon={Stethoscope} tone="blue">
            <p>
              <strong>{t('chipTitle')}.</strong> {t('chipBody')}
            </p>
          </Notice>
        )}
        {!online && <OfflineBanner draft />}
      </div>
    </StepForm>
  );
}
