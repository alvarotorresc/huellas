'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Block, Question } from '../../ui/Block';
import { FlowFrame } from '../shell/FlowFrame';

function Opening() {
  const t = useTranslations('loss');

  return (
    <FlowFrame>
      <Block>
        <Question title={t('opening')} />
      </Block>
    </FlowFrame>
  );
}

// The flow starts from what was kept on the device, so it has no server rendering.
export const LostPage = dynamic(() => import('./LossFlow').then((module) => module.LossFlow), {
  ssr: false,
  loading: Opening,
});
