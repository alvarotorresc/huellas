'use client';

import { PaperPlaneTilt } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { contactProblem } from '../../drafts/payload';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { OfflineBanner } from '../../ui/States';
import { useOnline } from '../shell/useMedia';
import { ContactFields } from './ContactFields';
import styles from './Sighting.module.css';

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
    <form
      className={styles.step}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!problem && !missingLocation) onSend();
      }}
    >
      <Block>
        <TopBar onBack={onBack} step={{ step: 4, total: 4 }} />
        <Question title={t(inCustody ? 'step4Custody' : 'step4')} />
        <StepDachshund step={4} />
      </Block>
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
      </div>
      {!online && <OfflineBanner draft />}
      <div className={styles.bottom}>
        <Button
          type="submit"
          loading={sending}
          loadingLabel={t('sending')}
          icon={<PaperPlaneTilt weight="bold" aria-hidden="true" />}
        >
          {t('send')}
        </Button>
      </div>
    </form>
  );
}
