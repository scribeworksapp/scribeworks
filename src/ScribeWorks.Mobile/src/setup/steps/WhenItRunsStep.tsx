import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function WhenItRunsStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-when-it-runs"
      progress={progress}
      eyebrow="When it runs"
      heading={'When should transcribing happen?'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
