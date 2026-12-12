import { useEffect, useMemo, useState } from 'react';
import { useServices } from '../../services/ServicesProvider';
import type { StepContext, WizardPrimary } from '../../settings/types';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// The optional Quick start step (P8 frame): the Recording group's start section, with Skip and Done.
export function QuickStartStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const [primary, setPrimary] = useState<WizardPrimary | null>(null);
  const step = useMemo<StepContext>(() => ({ mode, next, setPrimary }), [mode, next]);
  // The platform comes from the lock-start readiness, as the setup pages do, so a scenario can show either phone.
  const { lockStart } = useServices();
  const [platform, setPlatform] = useState<'android' | 'ios' | null>(null);
  useEffect(() => {
    let live = true;
    void lockStart.readiness().then((r) => live && setPlatform(r.platform));
    return () => {
      live = false;
    };
  }, [lockStart]);
  const intro =
    platform === null
      ? undefined
      : platform === 'ios'
        ? 'Add the Lock Screen control or use the Action button to start a recording from a locked iPhone.'
        : 'Add the Quick Settings tile to start a recording from a locked phone.';
  return (
    <WizardFrame
      testID="step-quick-start"
      progress={progress}
      eyebrow="Quick start"
      heading="Record without unlocking?"
      intro={intro}
      primary={primary ?? { label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="recording-start" step={step} />
    </WizardFrame>
  );
}
