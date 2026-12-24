'use client';

// The shelters that invited this address. Joining one opens its panel.
import type { MemberInvitation } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { acceptInvitation } from '../../api/panel';
import { Button } from '../../ui/Button';
import { useErrorText } from '../shell/useErrorText';
import styles from './Panel.module.css';

export function Invitations({
  invited,
  onJoined,
}: {
  invited: MemberInvitation[];
  onJoined: (shelterId: string) => void;
}) {
  const t = useTranslations('verify');
  const errorText = useErrorText();
  const [problem, setProblem] = useState<string>();
  const [joining, setJoining] = useState<string>();

  const join = async ({ id, shelterId }: MemberInvitation) => {
    setJoining(id);
    setProblem(undefined);
    try {
      await acceptInvitation(id);
      onJoined(shelterId);
    } catch (error) {
      setProblem(errorText(error));
    }
    setJoining(undefined);
  };

  return (
    <>
      {invited.map((invitation) => (
        <div key={invitation.id} className={styles.invitation}>
          <p>{t('invitedBy', { name: invitation.shelterName })}</p>
          <Button loading={joining === invitation.id} onClick={() => void join(invitation)}>
            {t('join', { name: invitation.shelterName })}
          </Button>
        </div>
      ))}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </>
  );
}
