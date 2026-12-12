import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function QuickStartStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-quick-start"
      progress={progress}
      eyebrow="Quick start"
      heading={'Start recording faster'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
