'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Block, Question } from '../../ui/Block';
import { FlowFrame } from '../shell/FlowFrame';

function Opening() {
  const t = useTranslations('sighting');

  return (
    <FlowFrame>
      <Block>
        <Question title={t('step1')} />
      </Block>
    </FlowFrame>
  );
}

// The flow starts from what was kept on the device, so it has no server rendering.
export const SightingPage = dynamic(
  () => import('./SightingFlow').then((module) => module.SightingFlow),
  { ssr: false, loading: Opening },
);
