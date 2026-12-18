import { useMemo } from 'react';
import { useCloudSpeech, WhatLeavesPanel } from '../../screens/settings/WhatLeavesPanel';
import type { StepContext } from '../../settings/types';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// P5: what leaves the phone, then the Upload & storage rows. The section doesn't take over the button, so Next stays ours.
export function UploadStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const cloud = useCloudSpeech();
  const step = useMemo<StepContext>(() => ({ mode, next, setPrimary: () => {} }), [mode, next]);
  return (
    <WizardFrame
      testID="step-upload"
      progress={progress}
      eyebrow="Upload and privacy"
      heading="What leaves this phone"
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <WhatLeavesPanel cloud={cloud} />
      <StepSection id="upload-storage" step={step} />
    </WizardFrame>
  );
}
