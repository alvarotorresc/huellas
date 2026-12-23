'use client';

import { Megaphone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { phoneOf } from '../../drafts/payload';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { PlaceFields, placeProblem } from '../places/PlaceFields';
import type { PlaceProblem, PlaceValue } from '../places/PlaceFields';
import styles from './Lost.module.css';
import type { StepProps } from './step';
import type { Sending } from './useLossSend';

const CHOICES = ['now', 'hour', 'other'] as const;
const PROBLEMS = {
  place: 'placeMissing',
  time: 'timeMissing',
  date: 'dateMissing',
  future: 'dateFuture',
} as const;

interface Props extends Omit<StepProps, 'onNext'> {
  name: string;
  sending: Sending | null;
  onPublish: () => void;
}

export function StepPlace({ draft, update, onBack, name, sending, onPublish }: Props) {
  const t = useTranslations('loss');
  const [problem, setProblem] = useState<PlaceProblem | 'phone'>();
  const { showPhone, phone } = draft;
  const badPhone = showPhone && !phoneOf(phone);

  const change = (changes: PlaceValue) => {
    setProblem(undefined);
    update(changes);
  };

  const publish = () => {
    const found = placeProblem(draft) ?? (badPhone ? 'phone' : null);
    if (found) setProblem(found);
    else onPublish();
  };

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={draft.animalId ? undefined : { step: 4, total: 4 }} />
        <Question title={t('where', { name })} />
        {!draft.animalId && <StepDachshund step={4} />}
      </Block>
      <PlaceFields
        value={draft}
        onChange={change}
        choices={CHOICES}
        mapLabel={t('mapLabel')}
        whenLabel={t('when', { name })}
        choiceLabels={{ other: t('earlier') }}
        note={t('zoneNote')}
      >
        <Switch
          label={t('callMe')}
          detail={t('callMeDetail')}
          checked={showPhone}
          onChange={(next) => update({ showPhone: next })}
        />
        {showPhone && (
          <TextField
            type="tel"
            label={t('phone')}
            value={phone}
            autoComplete="tel"
            error={problem === 'phone' ? t('phoneInvalid') : undefined}
            onChange={(event) => {
              setProblem(undefined);
              update({ phone: event.target.value });
            }}
          />
        )}
      </PlaceFields>
      <div className={styles.bottom}>
        <p role="alert" className={styles.error}>
          {problem && problem !== 'phone' && t(PROBLEMS[problem])}
        </p>
        <Button
          loading={sending !== null}
          loadingLabel={sending ? t(`sending.${sending}`) : undefined}
          icon={<Megaphone weight="bold" aria-hidden="true" />}
          onClick={publish}
        >
          {t('publish')}
        </Button>
      </div>
    </>
  );
}
