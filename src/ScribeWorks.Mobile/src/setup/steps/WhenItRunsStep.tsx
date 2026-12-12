import { useMemo } from 'react';
import type { StepContext } from '../../settings/types';
import { StepSection } from '../StepSection';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// P8: the optional When it runs step. The card never lists it (K3); it opens from Run setup again only.
export function WhenItRunsStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const step = useMemo<StepContext>(() => ({ mode, next, setPrimary: () => {} }), [mode, next]);
  return (
    <WizardFrame
      testID="step-when-it-runs"
      progress={progress}
      eyebrow="When it runs"
      intro="Transcribing uses battery. Waiting for a charger saves it."
      heading="When should transcribing run?"
      primary={{ label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="when-it-runs" step={step} />
    </WizardFrame>
  );
}
