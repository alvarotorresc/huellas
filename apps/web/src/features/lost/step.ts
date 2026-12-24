import type { LossDraft } from '../../drafts/loss-draft';

export interface StepProps {
  draft: LossDraft;
  update: (changes: Partial<LossDraft>) => void;
  onBack: () => void;
  onNext: () => void;
}
