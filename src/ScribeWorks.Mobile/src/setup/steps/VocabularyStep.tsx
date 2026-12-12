import { useMemo, useState } from 'react';
import type { StepContext, WizardPrimary } from '../../settings/types';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// The optional Vocabulary step (P8 frame): the Languages & transcription group's vocabulary section, with Skip and Done.
export function VocabularyStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const [primary, setPrimary] = useState<WizardPrimary | null>(null);
  const step = useMemo<StepContext>(() => ({ mode, next, setPrimary }), [mode, next]);
  return (
    <WizardFrame
      testID="step-vocabulary"
      progress={progress}
      eyebrow="Vocabulary"
      heading="Names and terms to get right"
      intro="Add the names and terms you use, and the server's clean-up spells them the way you do."
      primary={primary ?? { label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="vocabulary" step={step} />
    </WizardFrame>
  );
}
