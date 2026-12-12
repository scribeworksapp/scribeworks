import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function LanguagesStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-languages"
      progress={progress}
      eyebrow="Languages"
      heading={'Which languages do you speak in recordings?'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
