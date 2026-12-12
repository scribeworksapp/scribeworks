import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function UploadStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-upload"
      progress={progress}
      eyebrow="Upload and privacy"
      heading={'What leaves this phone'}
      intro="Clean-up and summaries run on your server, using the AI provider your admin picked. That may be a cloud service. Nothing is sent to ScribeWorks."
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
