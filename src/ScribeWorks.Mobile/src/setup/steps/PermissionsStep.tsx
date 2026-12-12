import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function PermissionsStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-permissions"
      progress={progress}
      eyebrow="Permissions"
      heading={'Let ScribeWorks record and finish the work'}
      intro={"Android asks you about each one. Here's what each is for first."}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
