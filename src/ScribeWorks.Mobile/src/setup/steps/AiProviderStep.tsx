import { useState } from 'react';
import type { WizardPrimary } from '../../settings/types';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// P10: the AI on your server section, with the frame's button taken over by its "Check key".
export function AiProviderStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const [primary, setPrimary] = useState<WizardPrimary | null>(null);
  return (
    <WizardFrame
      testID="step-ai-provider"
      progress={progress}
      eyebrow="Your server · admins"
      heading={'Where should clean-up and summaries run?'}
      primary={primary ?? { label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="ai-server" step={{ mode, next, setPrimary }} />
    </WizardFrame>
  );
}
