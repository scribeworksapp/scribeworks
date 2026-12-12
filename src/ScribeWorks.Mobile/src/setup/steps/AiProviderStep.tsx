import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function AiProviderStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-ai-provider"
      progress={progress}
      eyebrow="Your server · admins"
      heading={'Where should clean-up and summaries run?'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
