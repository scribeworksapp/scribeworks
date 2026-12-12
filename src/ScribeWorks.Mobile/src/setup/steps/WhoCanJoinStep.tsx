import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function WhoCanJoinStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-who-can-join"
      progress={progress}
      eyebrow="Your server · admins"
      heading={'Who can join your server?'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
