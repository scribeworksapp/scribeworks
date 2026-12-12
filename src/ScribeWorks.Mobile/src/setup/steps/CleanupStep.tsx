import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function CleanupStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-cleanup"
      progress={progress}
      eyebrow="Clean-up"
      heading={'Tidy transcripts after upload?'}
      intro={"Runs on your server with your admin's AI model. The words as spoken are always kept."}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
