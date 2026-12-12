import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function VocabularyStep({ progress, next, skip, close }: StepBodyProps) {
  return (
    <WizardFrame
      testID="step-vocabulary"
      progress={progress}
      eyebrow="Vocabulary"
      heading={'Teach it your words'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    />
  );
}
