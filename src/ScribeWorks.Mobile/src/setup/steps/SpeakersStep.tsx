import { useMemo } from 'react';
import type { StepContext } from '../../settings/types';
import { StepSection } from '../StepSection';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// The optional "Speakers and your voice" step: the Speakers & voice section, drawn as in Settings (K4).
export function SpeakersStep({ mode, progress, next, skip, close }: StepBodyProps) {
  // This section sets no primary button of its own, so the step's Done stays.
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );
  return (
    <WizardFrame
      testID="step-speakers"
      progress={progress}
      eyebrow="Speakers"
      heading="Put your name on your lines?"
      intro="Finding speakers marks who said what in a recording. A voice profile is optional: it labels you as You."
      primary={{ label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="speakers" step={step} />
    </WizardFrame>
  );
}
