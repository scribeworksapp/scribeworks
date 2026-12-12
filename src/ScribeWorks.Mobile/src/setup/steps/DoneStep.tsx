import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function DoneStep({ progress, next, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-done"
      progress={progress}
      heading={"You're set up"}
      intro={
        "Try it: record 30 seconds of yourself talking and watch it go from audio to a cleaned-up transcript. It's saved like any recording, and you can delete it."
      }
      primary={{ label: 'Finish', onPress: next }}
      secondary={{ label: 'Later', onPress: close }}
      onClose={close}
    />
  );
}
